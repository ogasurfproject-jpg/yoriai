"""YORIAI measurement log (yoriai-log-v1): receipts that anyone can check, in an append-only log.

A measurement asked with "receipt": true becomes one entry of a public log. The entry holds no input and no output,
only salted SHA-256 commitments to them, the method, the version and the time. The service signs a receipt that says
which entry it is, and signs heads of the whole log (a Merkle tree, as in Certificate Transparency, RFC 9162), so it
cannot later change, drop or backdate an entry without the change showing in a proof.

  python3 yoriai_log.py verify ANSWER.json [--request REQUEST.json] [--key PUBLIC_KEY] [--live https://yoriai-ai.com]
      ANSWER.json is the whole answer of a measurement asked with "receipt": true (or the receipt alone, with
      --answer ANSWER.json); REQUEST.json is what was sent. The receipt carries its own proof that its entry is in a signed
      head, so this works offline; --live also proves that the log today still holds that head, unchanged.
  python3 yoriai_log.py commit REQUEST.json SALT_HEX             the input commitment a receipt carries
  python3 yoriai_log.py consistency OLD.json [--live https://yoriai-ai.com]   the log only grew since an old head
      OLD.json is a head, a receipt or an answer with a receipt.
  python3 yoriai_log.py selftest

The log's public key is pinned in log/key.json; --key overrides it. Without either, signatures are checked against the
key they name, which proves nothing about who signed.

Standard library only. Python 3.9 or later. Apache-2.0, Yakumo Co., Ltd.
"""
import hashlib
import json
import os
import re
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import afterai_core as ac  # noqa: E402

LOG = "yoriai-log-v1"
KEY_FILE = os.path.join(HERE, "..", "log", "key.json")


# ---------------------------------------------------------------------------
# Canonical bytes: JSON with keys sorted by code point, no spaces, UTF-8; strings, whole numbers, booleans, null.
# A number is a JSON number, as JavaScript reads it: 3.0 is 3, and a number with a fraction cannot be canonical.
# ---------------------------------------------------------------------------
SAFE = 2 ** 53 - 1


def _norm(obj, path="$"):
    if obj is None or isinstance(obj, bool):
        return obj
    if isinstance(obj, str):
        if any(0xD800 <= ord(ch) <= 0xDFFF for ch in obj):
            raise ValueError("lone surrogate at " + path)
        return obj
    if isinstance(obj, int):
        if abs(obj) > SAFE:
            raise ValueError("numbers must be whole at " + path)
        return obj
    if isinstance(obj, float):
        if obj != obj or abs(obj) == float("inf") or not obj.is_integer() or abs(obj) > SAFE:
            raise ValueError("numbers must be whole at " + path)
        return int(obj)
    if isinstance(obj, list):
        return [_norm(v, "%s[%d]" % (path, i)) for i, v in enumerate(obj)]
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if not isinstance(k, str):
                raise ValueError("keys must be strings at " + path)
            _norm(k, path + ".<key>")
            out[k] = _norm(v, path + "." + k)
        return out
    raise ValueError("unsupported value at " + path)


def canonical(obj):
    return json.dumps(_norm(obj), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def sha256(b):
    return hashlib.sha256(b).digest()


def normalized_input(args):
    """What a receipt commits to: the arguments the measurement reads, as sent; reference counts as whole numbers."""
    out = {"votes": args["votes"]}
    for key in ("options", "abstain_labels", "seed", "gold"):
        if args.get(key) is not None:
            out[key] = args[key]
    if args.get("reference") is not None:
        out["reference"] = {q: {lb: int(c) for lb, c in row.items()} for q, row in args["reference"].items()}
    return out


def commitment(salt_hex, obj):
    return hashlib.sha256(bytes.fromhex(salt_hex) + canonical(obj)).hexdigest()


def output_for_commitment(out):
    return {k: v for k, v in out.items() if k not in ("tool", "receipt")}


def leaf_hash(body):
    return sha256(b"\x00" + canonical(body))


# ---------------------------------------------------------------------------
# Merkle tree (RFC 9162, section 2.1)
# ---------------------------------------------------------------------------
def _split(n):
    k = 1
    while k * 2 < n:
        k *= 2
    return k


def mth(leaves):
    n = len(leaves)
    if n == 0:
        return sha256(b"")
    if n == 1:
        return leaves[0]
    k = _split(n)
    return sha256(b"\x01" + mth(leaves[:k]) + mth(leaves[k:]))


def inclusion_path(m, leaves):
    n = len(leaves)
    if n <= 1:
        return []
    k = _split(n)
    if m < k:
        return inclusion_path(m, leaves[:k]) + [mth(leaves[k:])]
    return inclusion_path(m - k, leaves[k:]) + [mth(leaves[:k])]


def consistency_proof(m, leaves):
    def sub(m, d, b):
        n = len(d)
        if m == n:
            return [] if b else [mth(d)]
        k = _split(n)
        if m <= k:
            return sub(m, d[:k], b) + [mth(d[k:])]
        return sub(m - k, d[k:], False) + [mth(d[:k])]
    if m == 0 or m == len(leaves):
        return []
    return sub(m, leaves, True)


def verify_inclusion(index, size, leaf, path, root):
    """RFC 9162, section 2.1.3.2."""
    if index >= size:
        return False
    fn, sn = index, size - 1
    r = leaf
    for p in path:
        if sn == 0:
            return False
        if fn & 1 or fn == sn:
            r = sha256(b"\x01" + p + r)
            if not fn & 1:
                while True:
                    fn >>= 1
                    sn >>= 1
                    if fn & 1 or fn == 0:
                        break
        else:
            r = sha256(b"\x01" + r + p)
        fn >>= 1
        sn >>= 1
    return sn == 0 and r == root


def verify_consistency(first, second, first_root, second_root, proof):
    """RFC 9162, section 2.1.4.2."""
    if first == second:
        return not proof and first_root == second_root
    if first == 0:
        return not proof
    if first > second or not proof:
        return False
    path = list(proof)
    if first & (first - 1) == 0:
        path = [first_root] + path
    fn, sn = first - 1, second - 1
    while fn & 1:
        fn >>= 1
        sn >>= 1
    fr = sr = path[0]
    for c in path[1:]:
        if sn == 0:
            return False
        if fn & 1 or fn == sn:
            fr = sha256(b"\x01" + c + fr)
            sr = sha256(b"\x01" + c + sr)
            if not fn & 1:
                while True:
                    fn >>= 1
                    sn >>= 1
                    if fn & 1 or fn == 0:
                        break
        else:
            sr = sha256(b"\x01" + sr + c)
        fn >>= 1
        sn >>= 1
    return fr == first_root and sr == second_root and sn == 0


# ---------------------------------------------------------------------------
# The same tree over stored nodes, as the service keeps it. get(level, idx) returns the hash of the complete subtree over
# leaves idx * 2**level .. (idx + 1) * 2**level - 1, which never changes once its last leaf is in. A head or a proof then
# reads O(log n) stored nodes instead of every leaf. The conformance vectors check these against the functions above.
# ---------------------------------------------------------------------------
def range_hash(a, b, get):
    n = b - a
    if n & (n - 1) == 0 and a % n == 0:
        return get(n.bit_length() - 1, a // n)
    k = _split(n)
    return sha256(b"\x01" + range_hash(a, a + k, get) + range_hash(a + k, b, get))


def root_at(size, get):
    return sha256(b"") if size == 0 else range_hash(0, size, get)


def inclusion_path_at(m, size, get):
    def walk(a, b):
        if b - a <= 1:
            return []
        k = _split(b - a)
        if m < a + k:
            return walk(a, a + k) + [range_hash(a + k, b, get)]
        return walk(a + k, b) + [range_hash(a, a + k, get)]
    return walk(0, size)


def consistency_proof_at(first, size, get):
    def sub(m, a, b, flag):
        if m == b - a:
            return [] if flag else [range_hash(a, b, get)]
        k = _split(b - a)
        if m <= k:
            return sub(m, a, a + k, flag) + [range_hash(a + k, b, get)]
        return sub(m - k, a + k, b, False) + [range_hash(a, a + k, get)]
    return [] if first == 0 or first == size else sub(first, 0, size, True)


def appended_nodes(pos, leaf, get):
    """The nodes that appending leaf number pos completes, as (level, idx, hash), the leaf itself first."""
    out = [(0, pos, leaf)]
    h, idx, level = leaf, pos, 0
    while idx % 2 == 1:
        h = sha256(b"\x01" + get(level, idx - 1) + h)
        idx, level = (idx - 1) // 2, level + 1
        out.append((level, idx, h))
    return out


# ---------------------------------------------------------------------------
# Signatures: Ed25519 over the canonical bytes, as in the council records (spec section 9).
# ---------------------------------------------------------------------------
def sign(seed, payload):
    pub = ac.ed25519_public(seed)
    return {"alg": "Ed25519", "kid": ac.kid_of(pub), "public_key": ac.b64(pub),
            "value": ac.b64(ac.ed25519_sign(seed, canonical(payload)))}


def check_sig(payload, sig, public_b64=None):
    try:
        if sig.get("alg") != "Ed25519":
            return False, "alg is not Ed25519"
        pub = ac.unb64(sig["public_key"])
        if public_b64 is not None and sig["public_key"] != public_b64:
            return False, "signed by a key that is not the log's key"
        if sig.get("kid") != ac.kid_of(pub):
            return False, "kid does not match the public key"
        if not ac.ed25519_verify(pub, canonical(payload), ac.unb64(sig["value"])):
            return False, "signature does not verify"
        return True, "ok"
    except Exception as e:  # malformed
        return False, "malformed signature: " + repr(e)[:100]


def receipt_payload(r):
    return {"log": r["log"], "index": r["index"], "body": r["body"], "leaf_hash": r["leaf_hash"]}


def head_payload(h):
    return {"log": h["log"], "size": h["size"], "root": h["root"], "issued_at": h["issued_at"]}


def _whole(x):
    return isinstance(x, int) and not isinstance(x, bool) and abs(x) <= SAFE


def _hash(x):
    return isinstance(x, str) and re.fullmatch("[0-9a-f]{64}", x) is not None


def check_receipt(rec, key=None, request=None, answer=None):
    """Checks a receipt on its own: its signature, its leaf, and that the leaf is in the signed head the receipt carries;
    with the request and the answer, also that they are the ones it committed to. key: the log's public key (base64) to
    insist on. Returns (name, ok, why) for each check, in the order of js/log.js checkReceipt."""
    out = []

    def add(name, ok, why=None):
        out.append((name, bool(ok), why or ("ok" if ok else "differs")))
    r = rec if isinstance(rec, dict) else {}
    body = r.get("body") if isinstance(r.get("body"), dict) else {}
    inc = r.get("inclusion") if isinstance(r.get("inclusion"), dict) else {}
    h = inc.get("head") if isinstance(inc.get("head"), dict) else {}
    path = inc.get("path")
    add("format", r.get("log") == LOG and body.get("log") == LOG and h.get("log") == LOG and _whole(r.get("index"))
        and r["index"] >= 0 and _whole(inc.get("size")) and _whole(h.get("size")) and inc["size"] == h["size"]
        and r["index"] < inc["size"] and _hash(r.get("leaf_hash")) and _hash(h.get("root")) and isinstance(path, list)
        and all(_hash(x) for x in path) and isinstance(r.get("salt"), str) and re.fullmatch("[0-9a-f]{32}", r["salt"]) is not None)
    sig = r.get("sig") if isinstance(r.get("sig"), dict) else {}
    add("receipt signature", *check_sig({k: r.get(k) for k in ("log", "index", "body", "leaf_hash")}, sig, key))
    try:
        lh = leaf_hash(r.get("body")).hex()
    except ValueError:
        lh = None
    add("leaf hash", lh is not None and lh == r.get("leaf_hash"))
    hsig = h.get("sig") if isinstance(h.get("sig"), dict) else {}
    add("head signature", *check_sig({k: h.get(k) for k in ("log", "size", "root", "issued_at")}, hsig, key))
    try:
        in_ok = (_hash(r.get("leaf_hash")) and _hash(h.get("root")) and isinstance(path, list) and all(_hash(x) for x in path)
                 and _whole(r.get("index")) and r["index"] >= 0 and _whole(inc.get("size"))
                 and verify_inclusion(r["index"], inc["size"], bytes.fromhex(r["leaf_hash"]), [bytes.fromhex(x) for x in path],
                                      bytes.fromhex(h["root"])))
    except (ValueError, TypeError):
        in_ok = False
    add("inclusion", in_ok)

    def committed(make, want):
        try:
            return commitment(r.get("salt"), make()) == want
        except (ValueError, TypeError, KeyError, AttributeError):
            return False
    if request is not None:
        add("input commitment", committed(lambda: normalized_input(request), body.get("input_commitment")))
    if answer is not None:
        add("output commitment", committed(lambda: output_for_commitment(answer), body.get("output_commitment")))
    return out


# ---------------------------------------------------------------------------
# Command line
# ---------------------------------------------------------------------------
def _pinned_key():
    try:
        with open(KEY_FILE, encoding="utf-8") as f:
            return json.load(f)["public_key"]
    except (OSError, ValueError, KeyError):
        return None


def _get(url):
    req = urllib.request.Request(url, headers={"user-agent": "yoriai-log-verify", "accept": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def _load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _opts(argv):
    opts = dict(zip(argv[1::2], argv[2::2]))
    for old, new in (("--input", "--request"), ("--output", "--answer")):
        if old in opts:
            opts.setdefault(new, opts.pop(old))
    return opts


def _receipt_of(doc):
    """A receipt from a file that holds an answer with a receipt, or the receipt alone."""
    if isinstance(doc, dict) and isinstance(doc.get("receipt"), dict):
        return doc["receipt"], doc
    return doc, None


def cmd_verify(argv):
    rec, answer = _receipt_of(_load(argv[0]))
    opts = _opts(argv)
    key = opts.get("--key") or _pinned_key()
    request = _load(opts["--request"]) if "--request" in opts else None
    if "--answer" in opts:
        answer = _load(opts["--answer"])
    fails = []
    for name, ok, why in check_receipt(rec, key, request, answer):
        note = "" if key or "signature" not in name else " (no pinned key: this only shows the receipt is signed by the key it names)"
        print("%s: %s%s" % (name, why, note))
        if not ok:
            fails.append(name)
    if request is None:
        print("input commitment: not checked (give --request REQUEST.json)")
    if answer is None:
        print("output commitment: not checked (give the whole answer, or --answer ANSWER.json)")
    if "--live" in opts and not fails:
        base = opts["--live"].rstrip("/")
        old = rec["inclusion"]["head"]
        p = _get("%s/log/consistency?first=%d" % (base, old["size"]))
        new = p["head"]
        ok, why = check_sig(head_payload(new), new.get("sig", {}), key or old["sig"]["public_key"])
        print("live head signature (size %d): %s" % (new["size"], why))
        if not ok:
            fails.append("live head signature")
        ok = verify_consistency(old["size"], new["size"], bytes.fromhex(old["root"]), bytes.fromhex(new["root"]),
                                [bytes.fromhex(x) for x in p["proof"]])
        print("the log of size %d only grew into the live log of size %d, so entry %d is still in it: %s"
              % (old["size"], new["size"], rec["index"], "yes" if ok else "no"))
        if not ok:
            fails.append("consistency with the live log")
    print("RECEIPT_VERIFIED" if not fails else "RECEIPT_FAILED " + ", ".join(fails))
    return 0 if not fails else 1


def cmd_consistency(argv):
    doc = _load(argv[0])
    rec, _ = _receipt_of(doc)
    old = rec["inclusion"]["head"] if isinstance(rec.get("inclusion"), dict) else rec.get("head", rec)
    opts = _opts(argv)
    base = opts.get("--live", "https://yoriai-ai.com").rstrip("/")
    key = opts.get("--key") or _pinned_key()
    p = _get("%s/log/consistency?first=%d" % (base, old["size"]))
    new = p["head"]
    fails = []
    for name, h in (("old head", old), ("live head", new)):
        ok, why = check_sig(head_payload(h), h.get("sig", {}), key or old["sig"]["public_key"])
        print(name, "signature:", why)
        if not ok:
            fails.append(name)
    ok = verify_consistency(old["size"], new["size"], bytes.fromhex(old["root"]), bytes.fromhex(new["root"]),
                            [bytes.fromhex(x) for x in p["proof"]])
    print("the log of size %d only grew into the log of size %d:" % (old["size"], new["size"]), "yes" if ok else "no")
    if not ok:
        fails.append("consistency")
    print("CONSISTENCY_VERIFIED" if not fails else "CONSISTENCY_FAILED " + ", ".join(fails))
    return 0 if not fails else 1


def selftest():
    leaves = [leaf_hash({"log": LOG, "n": i}) for i in range(13)]
    for n in range(1, 14):
        root = mth(leaves[:n])
        for m in range(n):
            assert verify_inclusion(m, n, leaves[m], inclusion_path(m, leaves[:n]), root), ("inclusion", m, n)
            assert not verify_inclusion(m, n, leaves[(m + 1) % 13], inclusion_path(m, leaves[:n]), root) or n == 1 and m == 0
        for m in range(1, n + 1):
            assert verify_consistency(m, n, mth(leaves[:m]), root, consistency_proof(m, leaves[:n])), ("consistency", m, n)
            if m < n:
                assert not verify_consistency(m, n, mth(leaves[1:m + 1]), root, consistency_proof(m, leaves[:n]))
    nodes = {}
    for pos, leaf in enumerate(leaves):
        for level, idx, h in appended_nodes(pos, leaf, lambda lv, i: nodes[(lv, i)]):
            nodes[(level, idx)] = h
        size = pos + 1
        get = lambda lv, i: nodes[(lv, i)]  # noqa: E731
        assert root_at(size, get) == mth(leaves[:size])
        for m in range(size):
            assert inclusion_path_at(m, size, get) == inclusion_path(m, leaves[:size])
        for m in range(size + 1):
            assert consistency_proof_at(m, size, get) == consistency_proof(m, leaves[:size])
    seed = bytes(range(32))
    payload = {"log": LOG, "size": 3, "root": mth(leaves[:3]).hex(), "issued_at": "2026-12-04T00:00:00Z"}
    s = sign(seed, payload)
    assert check_sig(payload, s)[0] and not check_sig(dict(payload, size=4), s)[0]
    request = {"votes": {"a": {"q1": "yes"}, "b": {"q1": "no"}}, "receipt": True}
    answer = {"effective_voters": "2.000", "tool": "YORIAI"}
    salt = "00" * 16
    body = {"log": LOG, "issued_at": "2026-12-04T00:00:00Z", "input_commitment": commitment(salt, normalized_input(request)),
            "output_commitment": commitment(salt, output_for_commitment(answer)), "measure_method": "yoriai-measure-v2", "version": "0"}
    ls = leaves[:3] + [leaf_hash(body)]
    head = {"log": LOG, "size": 4, "root": mth(ls).hex(), "issued_at": "2026-12-04T00:00:00Z"}
    head["sig"] = sign(seed, head_payload(head))
    rec = {"log": LOG, "index": 3, "body": body, "leaf_hash": ls[3].hex(), "salt": salt,
           "inclusion": {"size": 4, "path": [x.hex() for x in inclusion_path(3, ls)], "head": head}}
    rec["sig"] = sign(seed, receipt_payload(rec))
    pub = ac.b64(ac.ed25519_public(seed))
    assert all(ok for _, ok, _ in check_receipt(rec, pub, request, answer))
    assert [n for n, ok, _ in check_receipt(rec, pub, dict(request, votes={"a": {"q1": "no"}}), dict(answer, effective_voters="1.000")) if not ok] == ["input commitment", "output commitment"]
    assert [n for n, ok, _ in check_receipt(dict(rec, index=2), pub) if not ok] == ["receipt signature", "inclusion"]
    assert canonical({"a": 3.0, "b": -0.0}) == b'{"a":3,"b":0}'
    print("LOG_SELFTEST_PASS")
    return 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["verify"] and len(a) >= 2:
        sys.exit(cmd_verify(a[1:]))
    if a[:1] == ["commit"] and len(a) == 3:
        print(commitment(a[2], normalized_input(_load(a[1]))))
        sys.exit(0)
    if a[:1] == ["consistency"] and len(a) >= 2:
        sys.exit(cmd_consistency(a[1:]))
    if a[:1] == ["selftest"]:
        sys.exit(selftest())
    print(__doc__)
    sys.exit(2)
