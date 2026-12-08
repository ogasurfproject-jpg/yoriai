"""YORIAI measurement log (yoriai-log-v1): receipts that anyone can check, in an append-only log.

A measurement asked with "receipt": true becomes one entry of a public log. The entry holds no input and no output,
only salted SHA-256 commitments to them, the method, the version and the time. The service signs a receipt that says
which entry it is, and signs heads of the whole log (a Merkle tree, as in Certificate Transparency, RFC 9162), so it
cannot later change, drop or backdate an entry without the change showing in a proof.

  python3 yoriai_log.py verify ANSWER.json [--request REQUEST.json] [--key PUBLIC_KEY] [--live https://yoriai-ai.com]
                                [--save-anchor PROOF.ots]
      ANSWER.json is the whole answer of a measurement asked with "receipt": true (or the receipt alone, with
      --answer ANSWER.json); REQUEST.json is what was sent. Offline it checks the signatures, that the entry is in the
      signed head the receipt carries, the commitments, and that the answer is what the specification gives for the
      request (python/yoriai_measure.py). --live also checks that the log today still holds that head, the head's anchor
      in Bitcoin (asking the calendars and two block explorers, never YORIAI), and the Bitcoin block the entry says it
      was made after.
  python3 yoriai_log.py published INDEX [--live https://yoriai-ai.com] [--key PUBLIC_KEY] [--save-anchor PROOF.ots]
      INDEX is the position of a published answer in the log (LOG.md, section 9), or a file that holds
      GET /log/published/<index>. It checks that the entry is in a signed head of the log, that the published answer
      and the salt shown with it (publish_salt, for an entry made since 0.23.0) are the ones the entry committed to,
      that the log today still holds it, its anchor in Bitcoin and the block it was made after. The request is not
      published, so the answer cannot be computed again from it.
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
import time
import urllib.error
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
    for key in ("options", "abstain_labels", "seed", "gold", "witnesses"):
        if args.get(key) is not None:
            out[key] = args[key]
    if args.get("reference") is not None:
        out["reference"] = {q: {lb: int(c) for lb, c in row.items()} for q, row in args["reference"].items()}
    return out


def commitment(salt_hex, obj):
    return hashlib.sha256(bytes.fromhex(salt_hex) + canonical(obj)).hexdigest()


def output_for_commitment(out):
    return {k: v for k, v in out.items() if k not in ("tool", "receipt")}


def measured(out):
    """What measure() itself gives: the answer without the service's report on witness records (WITNESS.md, section 10)."""
    return {k: v for k, v in output_for_commitment(out).items() if k != "witness"}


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
# OpenTimestamps proofs (the .ots format of opentimestamps.org), standard library only.
# A receipt's head is anchored in Bitcoin: its digest goes to public calendars, which put it in a Bitcoin
# transaction within hours. The proof is the chain of operations from the digest to a block's merkle root.
# ---------------------------------------------------------------------------
OTS_MAGIC = b"\x00OpenTimestamps\x00\x00Proof\x00\xbf\x89\xe2\xe8\x84\xe8\x92\x94"
OTS_PENDING = bytes.fromhex("83dfe30d2ef90c8e")
OTS_BITCOIN = bytes.fromhex("0588960d73d71901")
OTS_UNARY = {0x08: "sha256"}
OTS_BINARY = {0xF0: "append", 0xF1: "prepend"}
OTS_CALENDAR_HOSTS = (".calendar.opentimestamps.org", ".calendar.eternitywall.com", ".calendar.catallaxy.com",
                      "a.pool.opentimestamps.org", "b.pool.opentimestamps.org", "a.pool.eternitywall.com", "ots.btc.catallaxy.com")


class OtsError(ValueError):
    pass


class _Reader:
    def __init__(self, data):
        self.data, self.pos = data, 0

    def byte(self):
        if self.pos >= len(self.data):
            raise OtsError("the proof ends too early")
        b = self.data[self.pos]
        self.pos += 1
        return b

    def bytes(self, n):
        if self.pos + n > len(self.data):
            raise OtsError("the proof ends too early")
        b = self.data[self.pos:self.pos + n]
        self.pos += n
        return b

    def varuint(self):
        value, shift = 0, 0
        while True:
            b = self.byte()
            value |= (b & 0x7F) << shift
            if not b & 0x80:
                return value
            shift += 7
            if shift > 63:
                raise OtsError("number too long")

    def varbytes(self, limit=8192):
        n = self.varuint()
        if n > limit:
            raise OtsError("field too long")
        return self.bytes(n)


def _w_varuint(n):
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def _w_varbytes(b):
    return _w_varuint(len(b)) + b


def ots_apply(op, arg, msg):
    if op == 0x08:
        return sha256(msg)
    if op == 0xF0:
        return msg + arg
    if op == 0xF1:
        return arg + msg
    raise OtsError("unsupported operation 0x%02x" % op)


def ots_new(msg):
    """A node: the message, its attestations (tag, payload) and its operations {(op, arg): node}."""
    return {"msg": msg, "att": [], "ops": {}}


def _read_attestation(r):
    tag = r.bytes(8)
    payload = r.varbytes()
    if tag == OTS_PENDING:
        uri = _Reader(payload).varbytes(1000)
        if not all(0x20 < c < 0x7F for c in uri):
            raise OtsError("calendar address is not plain ASCII")
    elif tag == OTS_BITCOIN:
        _Reader(payload).varuint()
    return (tag, payload)


def ots_read(r, msg, depth=0):
    if depth > 256:
        raise OtsError("proof nested too deep")
    node = ots_new(msg)

    def one(tag):
        if tag == 0x00:
            node["att"].append(_read_attestation(r))
            return
        if tag in OTS_UNARY:
            key = (tag, b"")
        elif tag in OTS_BINARY:
            arg = r.varbytes(4096)
            key = (tag, arg)
        else:
            raise OtsError("unsupported operation 0x%02x" % tag)
        child = ots_read(r, ots_apply(key[0], key[1], msg), depth + 1)
        if key in node["ops"]:
            ots_merge(node["ops"][key], child)
        else:
            node["ops"][key] = child
    tag = r.byte()
    while tag == 0xFF:
        one(r.byte())
        tag = r.byte()
    one(tag)
    return node


def ots_merge(a, b):
    """Adds what node b knows to node a (both for the same message)."""
    if a["msg"] != b["msg"]:
        raise OtsError("cannot merge proofs of different messages")
    for att in b["att"]:
        if att not in a["att"]:
            a["att"].append(att)
    for key, child in b["ops"].items():
        if key in a["ops"]:
            ots_merge(a["ops"][key], child)
        else:
            a["ops"][key] = child
    return a


def _w_attestation(att):
    return b"\x00" + att[0] + _w_varbytes(att[1])


def ots_write(node):
    """The bytes of a node, attestations and operations in a fixed order (by tag, then payload or argument)."""
    atts = sorted(node["att"])
    ops = sorted(node["ops"].items(), key=lambda kv: kv[0])
    if not atts and not ops:
        raise OtsError("a node with nothing in it")
    out = bytearray()
    for att in atts[:-1]:
        out += b"\xff" + _w_attestation(att)
    if not ops:
        out += _w_attestation(atts[-1])
        return bytes(out)
    if atts:
        out += b"\xff" + _w_attestation(atts[-1])
    for (op, arg), child in ops[:-1]:
        out += b"\xff" + bytes([op]) + (_w_varbytes(arg) if op in OTS_BINARY else b"") + ots_write(child)
    (op, arg), child = ops[-1]
    out += bytes([op]) + (_w_varbytes(arg) if op in OTS_BINARY else b"") + ots_write(child)
    return bytes(out)


def ots_parse_file(data):
    r = _Reader(data)
    if r.bytes(len(OTS_MAGIC)) != OTS_MAGIC:
        raise OtsError("not an OpenTimestamps proof")
    if r.varuint() != 1:
        raise OtsError("unknown proof version")
    if r.byte() != 0x08:
        raise OtsError("the proof is not for a SHA-256 digest")
    digest = r.bytes(32)
    node = ots_read(r, digest)
    if r.pos != len(data):
        raise OtsError("bytes after the end of the proof")
    return digest, node


def ots_file(digest, node):
    return OTS_MAGIC + _w_varuint(1) + b"\x08" + digest + ots_write(node)


def ots_walk(node):
    """Every attestation with the message it attests: ("pending", uri, msg) or ("bitcoin", height, msg)."""
    out = []
    for tag, payload in sorted(node["att"]):
        if tag == OTS_PENDING:
            out.append(("pending", _Reader(payload).varbytes(1000).decode("ascii"), node["msg"]))
        elif tag == OTS_BITCOIN:
            out.append(("bitcoin", _Reader(payload).varuint(), node["msg"]))
    for key, child in sorted(node["ops"].items(), key=lambda kv: kv[0]):
        out.extend(ots_walk(child))
    return out


def ots_calendar_ok(uri):
    if not uri.startswith("https://"):
        return False
    host = uri[len("https://"):].split("/")[0]
    return any(host == h or host.endswith(h) for h in OTS_CALENDAR_HOSTS)


def ots_find(node, msg):
    """The node whose message is msg (the first one met), or None."""
    if node["msg"] == msg:
        return node
    for key, child in sorted(node["ops"].items(), key=lambda kv: kv[0]):
        hit = ots_find(child, msg)
        if hit is not None:
            return hit
    return None


def ots_calendar_answer(data, digest):
    """A calendar's answer to POST /digest, read and checked: it must lead from the digest to a pending attestation."""
    r = _Reader(data)
    node = ots_read(r, digest)
    if r.pos != len(data):
        raise OtsError("bytes after the end of the answer")
    if not any(k == "pending" and ots_calendar_ok(u) for k, u, m in ots_walk(node)):
        raise OtsError("no calendar attestation in the answer")
    return node


def ots_upgrade(node, get_bytes):
    """Asks the calendar of each pending attestation for the rest of its path to Bitcoin and merges what comes back.
    get_bytes(url) returns the body, or None when there is nothing (yet). Returns the calendars that answered."""
    answered = []
    for kind, uri, msg in ots_walk(node):
        if kind != "pending" or not ots_calendar_ok(uri):
            continue
        data = get_bytes(uri.rstrip("/") + "/timestamp/" + msg.hex())
        if not data:
            continue
        r = _Reader(data)
        sub = ots_read(r, msg)
        if r.pos != len(data):
            raise OtsError("bytes after the end of a calendar's answer")
        ots_merge(ots_find(node, msg), sub)
        answered.append(uri)
    return answered


EXPLORERS = ("https://mempool.space/api", "https://blockstream.info/api")


def bitcoin_block(height, get_bytes):
    """The block at a height as the explorers report it: (hash, merkle_root, time, explorers that answered),
    or None when none answered. Raises OtsError when two explorers disagree."""
    seen = []
    for base in EXPLORERS:
        h = get_bytes("%s/block-height/%d" % (base, height))
        if not h:
            continue
        h = h.decode("ascii", "replace").strip()
        if not re.fullmatch("[0-9a-f]{64}", h):
            continue
        b = get_bytes("%s/block/%s" % (base, h))
        try:
            b = json.loads(b.decode("utf-8")) if b else None
        except ValueError:
            b = None
        if not b or b.get("id") != h:
            continue
        seen.append((h, b.get("merkle_root"), b.get("timestamp"), base.split("/")[2]))
    if not seen:
        return None
    if len(set(x[:3] for x in seen)) > 1:
        raise OtsError("the explorers disagree about block %d" % height)
    return seen[0][0], seen[0][1], seen[0][2], [x[3] for x in seen]


def ots_bitcoin(node, get_bytes):
    """The Bitcoin attestations of a proof that check against the block's merkle root: [(height, time, explorers)],
    lowest first. Raises OtsError when an attestation names a merkle root the block does not have."""
    out = []
    for kind, height, msg in ots_walk(node):
        if kind != "bitcoin":
            continue
        blk = bitcoin_block(height, get_bytes)
        if blk is None:
            continue
        if blk[1] != msg[::-1].hex():
            raise OtsError("block %d has another merkle root than the proof leads to" % height)
        out.append((height, blk[2], blk[3]))
    return sorted(set((h, t, tuple(e)) for h, t, e in out))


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


def _reference_measure():
    try:
        import yoriai_measure
        return yoriai_measure.measure
    except ImportError:
        return None


def _reference_witness():
    try:
        import yoriai_witness
        return yoriai_witness
    except ImportError:
        return None


def check_receipt(rec, key=None, request=None, answer=None, measure=None, attestors=None, enclaves=()):
    """Checks a receipt on its own: its signature, its leaf, and that the leaf is in the signed head the receipt carries;
    with the request and the answer, also that they are the ones it committed to, and that the answer is what the
    measurement's specification gives for the request (computed again with python/yoriai_measure.py, or the function
    measure). An entry made since 0.23.0 also commits to the answer under a second salt, publish_salt, which is the only
    salt its publication shows (LOG.md, sections 2 and 9); with the answer, that commitment is checked last. key: the
    log's public key (base64) to insist on. attestors and enclaves: the attestor addresses and the enclave entries (with
    root_pem) the checker pins, for the witness report of a request with witnesses (LOG.md section 5, check 10).
    Returns (name, ok, why) for each check, in the order of js/log.js checkReceipt."""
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
        and all(_hash(x) for x in path) and isinstance(r.get("salt"), str) and re.fullmatch("[0-9a-f]{32}", r["salt"]) is not None
        and _publish_salt_ok(body, r))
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
    if isinstance(r.get("anchor"), dict):
        try:
            a = r["anchor"]
            d, n = ots_parse_file(ac.unb64(a["ots"]))
            add("anchor", d.hex() == a.get("digest") == anchor_digest(h).hex()
                and any(k == "pending" or k == "bitcoin" for k, w, m in ots_walk(n)))
        except (OtsError, ValueError, TypeError, KeyError, AttributeError):
            add("anchor", False)
    if request is not None and answer is not None:
        measure = measure or _reference_measure()
        if measure is not None:
            try:
                again = canonical(measured(measure(request)))
                add("answer recomputed", again == canonical(measured(answer)))
            except (ValueError, TypeError, KeyError, AttributeError):
                add("answer recomputed", False)
        yw = _reference_witness()
        if isinstance(request.get("witnesses"), dict) and attestors is not None and yw is not None:
            try:
                same = canonical(yw.witness_report(request["witnesses"], request.get("votes"), attestors, enclaves=enclaves or ())) == canonical(answer.get("witness"))
            except (ValueError, TypeError, KeyError, AttributeError):
                same = False
            add("witness recomputed", same)
    if answer is not None and "publish_commitment" in body:
        try:
            pc = commitment(r.get("publish_salt"), output_for_commitment(answer)) == body.get("publish_commitment")
        except (ValueError, TypeError, KeyError, AttributeError):
            pc = False
        add("publish commitment", pc)
    return out


def _salt(x):
    return isinstance(x, str) and re.fullmatch("[0-9a-f]{32}", x) is not None


def _publish_salt_ok(entry, doc):
    """An entry with publish_commitment comes with its publish_salt; an entry without one, with none."""
    if "publish_commitment" in entry:
        return _hash(entry.get("publish_commitment")) and _salt(doc.get("publish_salt"))
    return "publish_salt" not in doc


def check_publication(pub, proof, key=None):
    """Checks a published answer (LOG.md, section 9) against the log: pub is GET /log/published/<index>, proof is
    GET /log/proof/<index>. It shows that the entry is the one at that index in a signed head, and that the answer and
    the salt shown are the ones the entry committed to: publish_salt and publish_commitment for an entry made since
    0.23.0 (its salt is never shown), salt and output_commitment for an older one. key: the log's public key (base64)
    to insist on. Returns (name, ok, why) for each check, in the order of js/log.js checkPublication."""
    out = []

    def add(name, ok, why=None):
        out.append((name, bool(ok), why or ("ok" if ok else "differs")))
    p = pub if isinstance(pub, dict) else {}
    e = p.get("entry") if isinstance(p.get("entry"), dict) else {}
    q = proof if isinstance(proof, dict) else {}
    h = q.get("head") if isinstance(q.get("head"), dict) else {}
    path = q.get("path")
    add("format", p.get("log") == LOG and e.get("log") == LOG and q.get("log") == LOG and h.get("log") == LOG
        and _whole(p.get("index")) and p["index"] >= 0 and _whole(q.get("index")) and q["index"] == p["index"]
        and _whole(q.get("size")) and _whole(h.get("size")) and q["size"] == h["size"] and p["index"] < q["size"]
        and _hash(p.get("leaf_hash")) and _hash(h.get("root")) and isinstance(path, list) and all(_hash(x) for x in path)
        and (_publish_salt_ok(e, p) and "salt" not in p if "publish_commitment" in e else _salt(p.get("salt")) and "publish_salt" not in p)
        and isinstance(p.get("answer"), dict))
    try:
        lh = leaf_hash(p["entry"]).hex() if isinstance(p.get("entry"), dict) else None
    except ValueError:
        lh = None
    add("leaf hash", lh is not None and lh == p.get("leaf_hash"))
    hsig = h.get("sig") if isinstance(h.get("sig"), dict) else {}
    add("head signature", *check_sig({k: h.get(k) for k in ("log", "size", "root", "issued_at")}, hsig, key))
    try:
        in_ok = (_hash(p.get("leaf_hash")) and _hash(h.get("root")) and isinstance(path, list) and all(_hash(x) for x in path)
                 and _whole(p.get("index")) and p["index"] >= 0 and _whole(q.get("size"))
                 and verify_inclusion(p["index"], q["size"], bytes.fromhex(p["leaf_hash"]), [bytes.fromhex(x) for x in path],
                                      bytes.fromhex(h["root"])))
    except (ValueError, TypeError):
        in_ok = False
    add("inclusion", in_ok)
    new = "publish_commitment" in e
    try:
        oc = isinstance(p.get("answer"), dict) and (
            commitment(p.get("publish_salt"), output_for_commitment(p["answer"])) == e.get("publish_commitment") if new
            else commitment(p.get("salt"), output_for_commitment(p["answer"])) == e.get("output_commitment"))
    except (ValueError, TypeError, KeyError, AttributeError):
        oc = False
    add("publish commitment" if new else "output commitment", oc)
    return out


def anchor_digest(head):
    """What a head's anchor in Bitcoin commits to: SHA-256 of the canonical bytes of the head's payload."""
    return sha256(canonical(head_payload(head)))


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


def _get_bytes(url):
    """The body of a GET, or None when the server has nothing (404) or cannot be reached. Waits once on HTTP 429."""
    for attempt in range(2):
        req = urllib.request.Request(url, headers={"user-agent": "yoriai-log-verify", "accept": "application/vnd.opentimestamps.v1, application/json, text/plain"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt == 0:
                time.sleep(3)
                continue
            return None
        except (urllib.error.URLError, OSError):
            return None
    return None


def _utc(t):
    return time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(t)) if isinstance(t, int) else "time unknown"


def check_anchor(rec, base, key, save=None):
    """Where the receipt's entry is anchored in Bitcoin. Prints what it finds and returns "anchored", "pending",
    "none" or "failed". The receipt's own anchor is used; a receipt without one uses the first anchored head at or
    after its own, with the proof that the log only grew from one to the other."""
    head = rec["inclusion"]["head"]
    pub = key or head["sig"]["public_key"]
    anchor = rec.get("anchor")
    if isinstance(anchor, dict):
        ahead, digest_hex, ots_b64 = head, anchor.get("digest"), anchor.get("ots")
    else:
        got = _get_bytes("%s/log/anchor?from=%d" % (base, head["size"]))
        if not got:
            print("time anchor: no head of size %d or more is anchored yet" % head["size"])
            return "none"
        a = json.loads(got.decode("utf-8"))
        ahead, digest_hex, ots_b64 = a.get("head", {}), a.get("digest"), a.get("ots")
        ok, why = check_sig(head_payload(ahead), ahead.get("sig", {}), pub)
        c = _get_bytes("%s/log/consistency?first=%d&second=%d" % (base, head["size"], ahead.get("size", 0)))
        proof = json.loads(c.decode("utf-8")).get("proof", []) if c else None
        grew = ok and proof is not None and verify_consistency(head["size"], ahead["size"], bytes.fromhex(head["root"]),
                                                               bytes.fromhex(ahead["root"]), [bytes.fromhex(x) for x in proof])
        print("anchored head (size %d): signature %s; the log of size %d only grew into it: %s"
              % (ahead.get("size", 0), why, head["size"], "yes" if grew else "no"))
        if not grew:
            return "failed"
    try:
        if digest_hex != anchor_digest(ahead).hex():
            print("time anchor: the anchor is for another head")
            return "failed"
        digest, node = ots_parse_file(ac.unb64(ots_b64))
        if digest.hex() != digest_hex:
            print("time anchor: the proof is for another digest")
            return "failed"
        ots_upgrade(node, _get_bytes)
        if save:
            with open(save, "wb") as f:
                f.write(ots_file(digest, node))
            print("time anchor: proof written to %s (ots verify -d %s %s)" % (save, digest_hex, save))
        found = ots_bitcoin(node, _get_bytes)
    except (OtsError, ValueError, TypeError) as e:
        print("time anchor: %s" % e)
        return "failed"
    if found:
        height, when, explorers = found[0]
        print("time anchor: in Bitcoin block %d (%s), so the log of size %d existed by then; %s agree"
              % (height, _utc(when), ahead["size"], " and ".join(explorers)))
        return "anchored:%d" % height
    calendars = sorted(set(u.split("/")[2] for k, u, m in ots_walk(node) if k == "pending"))
    print("time anchor: pending at %s; calendars put it in Bitcoin within hours, ask again later" % ", ".join(calendars))
    return "pending"


def check_after_block(body):
    """The Bitcoin block the entry says it was made after. Returns True, False, or None (nothing to check, or no
    explorer answered)."""
    ab = body.get("after_block")
    if not isinstance(ab, dict):
        print("after block: none in this entry")
        return None
    try:
        blk = bitcoin_block(ab["height"], _get_bytes)
    except (OtsError, KeyError, TypeError) as e:
        print("after block: %s" % e)
        return False
    if blk is None:
        print("after block: not checked (no explorer answered)")
        return None
    ok = blk[0] == ab.get("hash")
    print("after block: Bitcoin block %d (%s) %s, so the entry was made after it" % (ab["height"], _utc(blk[2]),
          "has that hash" if ok else "has ANOTHER hash"))
    return ok


def cmd_verify(argv):
    rec, answer = _receipt_of(_load(argv[0]))
    opts = _opts(argv)
    key = opts.get("--key") or _pinned_key()
    request = _load(opts["--request"]) if "--request" in opts else None
    if "--answer" in opts:
        answer = _load(opts["--answer"])
    fails = []
    measure = _reference_measure()
    attestors = None
    enclaves = []
    yw = _reference_witness()
    if isinstance(request, dict) and isinstance(request.get("witnesses"), dict) and yw is not None:
        path = opts.get("--attestors") or yw.ATTESTORS_FILE
        try:
            attestors = yw.load_attestors(path)
            enclaves = yw.load_enclaves(path)
        except (OSError, ValueError, KeyError, TypeError):
            attestors, enclaves = None, []
            print("witness recomputed: not checked (no attestors at %s; give --attestors)" % path)
    for name, ok, why in check_receipt(rec, key, request, answer, measure, attestors, enclaves):
        note = "" if key or "signature" not in name else " (no pinned key: this only shows the receipt is signed by the key it names)"
        if name == "answer recomputed" and ok:
            why = "the same as python/yoriai_measure.py gives for the request (yoriai-measure-v2)"
        if name == "witness recomputed":
            why = ("the service's report on the witness records is the one python/yoriai_witness.py gives with the attestors and enclaves pinned in %s" % os.path.relpath(path)) if ok \
                else "the service's report on the witness records differs from the one these attestors give"
        print("%s: %s%s" % (name, why, note))
        if not ok:
            fails.append(name)
    if request is None:
        print("input commitment: not checked (give --request REQUEST.json)")
    if answer is None:
        print("output commitment: not checked (give the whole answer, or --answer ANSWER.json)")
    if request is not None and answer is not None and measure is None:
        print("answer recomputed: not checked (yoriai_measure.py is not next to this file)")
    anchored = None
    if "--live" in opts and not fails:
        base = opts["--live"].rstrip("/")
        old = rec["inclusion"]["head"]
        p = _get(base + "/log/consistency?first=%d" % old["size"])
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
        anchored = check_anchor(rec, base, key, opts.get("--save-anchor"))
        if anchored == "failed":
            fails.append("time anchor")
        if check_after_block(rec["body"]) is False:
            fails.append("after block")
    print("RECEIPT_VERIFIED" if not fails else "RECEIPT_FAILED " + ", ".join(fails))
    if anchored and anchored.startswith("anchored:"):
        print("ANCHORED_IN_BITCOIN block " + anchored.split(":")[1])
    elif anchored == "pending":
        print("ANCHOR_PENDING")
    return 0 if not fails else 1


def cmd_published(argv):
    opts = _opts(argv)
    base = opts.get("--live", "https://yoriai-ai.com").rstrip("/")
    key = opts.get("--key") or _pinned_key()
    try:
        pub = _get("%s/log/published/%s" % (base, argv[0])) if re.fullmatch(r"\d{1,9}", argv[0]) else _load(argv[0])
    except urllib.error.HTTPError as e:
        print("the service answered %d: %s" % (e.code, e.read().decode("utf-8", "replace")[:200]))
        print("PUBLICATION_FAILED not published")
        return 1
    i = pub.get("index") if isinstance(pub, dict) else None
    if not _whole(i) or i < 0:
        print("format: the publication names no index")
        print("PUBLICATION_FAILED format")
        return 1
    try:
        proof = _get("%s/log/proof/%d?size=%d" % (base, i, i + 1))
    except urllib.error.HTTPError as e:
        print("the service answered %d to the inclusion proof: %s" % (e.code, e.read().decode("utf-8", "replace")[:200]))
        print("PUBLICATION_FAILED inclusion")
        return 1
    fails = []
    for name, ok, why in check_publication(pub, proof, key):
        note = "" if key or "signature" not in name else " (no pinned key: this only shows the head is signed by the key it names)"
        print("%s: %s%s" % (name, why, note))
        if not ok:
            fails.append(name)
    anchored = None
    if not fails:
        old = proof["head"]
        c = _get(base + "/log/consistency?first=%d" % old["size"])
        new = c["head"]
        ok, why = check_sig(head_payload(new), new.get("sig", {}), key or old["sig"]["public_key"])
        print("live head signature (size %d): %s" % (new["size"], why))
        if not ok:
            fails.append("live head signature")
        ok = verify_consistency(old["size"], new["size"], bytes.fromhex(old["root"]), bytes.fromhex(new["root"]),
                                [bytes.fromhex(x) for x in c["proof"]])
        print("the log of size %d only grew into the live log of size %d, so entry %d is still in it: %s"
              % (old["size"], new["size"], i, "yes" if ok else "no"))
        if not ok:
            fails.append("consistency with the live log")
        anchored = check_anchor({"index": i, "body": pub["entry"], "inclusion": {"head": old}}, base, key, opts.get("--save-anchor"))
        if anchored == "failed":
            fails.append("time anchor")
        if check_after_block(pub["entry"]) is False:
            fails.append("after block")
    print("answer recomputed: not checked (the request is not published; the receipt's holder can check it with verify)")
    print("PUBLICATION_VERIFIED" if not fails else "PUBLICATION_FAILED " + ", ".join(fails))
    if anchored and anchored.startswith("anchored:"):
        print("ANCHORED_IN_BITCOIN block " + anchored.split(":")[1])
    elif anchored == "pending":
        print("ANCHOR_PENDING")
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
    fixed = lambda req: dict(answer)  # noqa: E731  a measurement that always answers this answer
    assert all(ok for _, ok, _ in check_receipt(rec, pub, request, answer, fixed))
    assert [n for n, ok, _ in check_receipt(rec, pub, dict(request, votes={"a": {"q1": "no"}}), dict(answer, effective_voters="1.000"), fixed)
            if not ok] == ["input commitment", "output commitment", "answer recomputed"]
    assert [n for n, ok, _ in check_receipt(dict(rec, index=2), pub) if not ok] == ["receipt signature", "inclusion"]
    # a published answer: the entry at its index in a signed head, and the answer and salt the entry committed to
    publ = {"log": LOG, "index": 3, "published_at": "2026-12-05T00:00:00Z", "salt": salt, "answer": answer, "entry": body, "leaf_hash": ls[3].hex()}
    prf = {"log": LOG, "index": 3, "size": 4, "leaf_hash": ls[3].hex(), "path": rec["inclusion"]["path"], "head": head}
    assert all(ok for _, ok, _ in check_publication(publ, prf, pub))
    assert [n for n, ok, _ in check_publication(dict(publ, answer=dict(answer, effective_voters="1.000")), prf, pub) if not ok] == ["output commitment"]
    assert [n for n, ok, _ in check_publication(dict(publ, index=2), dict(prf, index=2), pub) if not ok] == ["inclusion"]
    assert [n for n, ok, _ in check_publication(dict(publ, entry=dict(body, version="1")), prf, pub) if not ok] == ["leaf hash"]
    # the .ots format: a proof read and written again gives the same bytes, and merging two answers keeps both
    d = sha256(b"yoriai")
    a = ots_new(d); a["ops"][(0xF0, b"x")] = ots_new(d + b"x"); a["ops"][(0xF0, b"x")]["att"].append((OTS_PENDING, _w_varbytes(b"https://alice.btc.calendar.opentimestamps.org")))
    b = ots_new(d); b["ops"][(0xF1, b"y")] = ots_new(b"y" + d); b["ops"][(0xF1, b"y")]["att"].append((OTS_BITCOIN, _w_varuint(5)))
    f = ots_file(d, ots_merge(a, b))
    d2, n2 = ots_parse_file(f)
    assert d2 == d and ots_file(d2, n2) == f and [k for k, w, m in ots_walk(n2)] == ["pending", "bitcoin"]
    assert ots_calendar_ok("https://alice.btc.calendar.opentimestamps.org") and not ots_calendar_ok("https://evil.example/calendar.opentimestamps.org")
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
    if a[:1] == ["published"] and len(a) >= 2:
        sys.exit(cmd_published(a[1:]))
    if a[:1] == ["selftest"]:
        sys.exit(selftest())
    print(__doc__)
    sys.exit(2)
