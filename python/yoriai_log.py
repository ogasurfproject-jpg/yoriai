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
      verify also checks "witnessed" (LOG.md, section 11): offline, when the receipt carries a cosigned checkpoint
      (receipt.witnessed); with --live, the log's newest cosigned checkpoint (GET /log/checkpoint) and the consistency
      proof from the receipt's head to it. The witnesses are pinned in log/witnesses.json (--witnesses overrides it).
      --save-witnessed OUT.json writes the answer with that checkpoint and proof in its receipt, so that it can be
      checked offline later, without the log.
  python3 yoriai_log.py checkpoint FILE|--live https://yoriai-ai.com [--witnesses WITNESSES.json]
      checks a checkpoint (GET /log/checkpoint): the log's signature and the cosignatures of the pinned witnesses.
  python3 yoriai_log.py vkey [--key PUBLIC_KEY]          the log's vkey (signed-note) under the origin yoriai-ai.com/log
  python3 yoriai_log.py commit REQUEST.json SALT_HEX             the input commitment a receipt carries
  python3 yoriai_log.py consistency OLD.json [--live https://yoriai-ai.com]   the log only grew since an old head
      OLD.json is a head, a receipt or an answer with a receipt.
  python3 yoriai_log.py selftest

The log's public key is pinned in log/key.json; --key overrides it. Without either, signatures are checked against the
key they name, which proves nothing about who signed.

Standard library only. Python 3.9 or later. Apache-2.0, Yakumo Co., Ltd.
"""
import base64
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


def check_receipt(rec, key=None, request=None, answer=None, measure=None, attestors=None, enclaves=(), witnesses=None, log_vkey=None):
    """Checks a receipt on its own: its signature, its leaf, and that the leaf is in the signed head the receipt carries;
    with the request and the answer, also that they are the ones it committed to, and that the answer is what the
    measurement's specification gives for the request (computed again with python/yoriai_measure.py, or the function
    measure). An entry made since 0.23.0 also commits to the answer under a second salt, publish_salt, which is the only
    salt its publication shows (LOG.md, sections 2 and 9); with the answer, that commitment is checked last. key: the
    log's public key (base64) to insist on. attestors and enclaves: the attestor addresses and the enclave entries (with
    root_pem) the checker pins, for the witness report of a request with witnesses (LOG.md section 5, check 10).
    witnesses: the witnesses the checker pins ([{name, vkey}], log/witnesses.json); with them, a receipt that carries a
    cosigned checkpoint (receipt["witnessed"], LOG.md section 11) is also checked against them, last (check 12). log_vkey
    defaults to the vkey of key (or of the key the head names) under the origin yoriai-ai.com/log.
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
    if "witnessed" in r and isinstance(witnesses, list):
        lv = log_vkey
        try:
            if not lv:
                lv = vkey_of(ORIGIN, ac.unb64(key or (hsig.get("public_key") or "")))
        except (ValueError, TypeError):
            lv = None
        w = check_witnessed(h, r.get("witnessed"), lv, witnesses)
        add("witnessed", w["status"] != "failed", ("pending: " + w["why"]) if w["status"] == "pending" else w["why"])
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
# Checkpoints and witness cosignatures (LOG.md, section 11). The log also signs its heads as C2SP checkpoints, with the
# same Ed25519 key: c2sp.org/tlog-checkpoint@v1.1.0 (origin, size, root; no extension lines), c2sp.org/signed-note@v1.1.0
# (key type 0x01), c2sp.org/tlog-cosignature@v1.1.0 (Ed25519 checkpoint cosignatures, key type 0x04), and the
# add-checkpoint call of c2sp.org/tlog-witness. A checkpoint's text starts with the origin line and the JSON payloads this
# key signs start with "{", so a signature of one kind can never be read as one of the other. Only Ed25519 cosignatures
# are read here; other signature lines are ignored.
# ---------------------------------------------------------------------------
ORIGIN = "yoriai-ai.com/log"
WITNESSES_FILE = os.path.join(HERE, "..", "log", "witnesses.json")
NOTE_DASH = "\u2014"  # the first character of a signed-note signature line, U+2014
_B64RE = re.compile(r"(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?")


def _unb64_strict(s):
    if not isinstance(s, str) or not _B64RE.fullmatch(s):
        raise ValueError("not base64")
    b = base64.b64decode(s)
    if base64.b64encode(b).decode("ascii") != s:
        raise ValueError("base64 not in its canonical form")
    return b


# a key or cosigner name: 1 to 255 bytes, no space (Unicode's White_Space), no "+" and no control character
_NAME_BAD = re.compile("[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff+]")


def _name_ok(n):
    return isinstance(n, str) and len(n) > 0 and len(n.encode("utf-8")) <= 255 and not _NAME_BAD.search(n)


def note_key_id(name, typ, pub):
    return sha256(name.encode("utf-8") + bytes([0x0A, typ]) + pub)[:4]


def vkey_of(name, pub, typ=0x01):
    """The verifier key (vkey) of signed-note: <name>+<key id in hex>+<base64 of the type byte and the public key>."""
    return "%s+%s+%s" % (name, note_key_id(name, typ, pub).hex(), base64.b64encode(bytes([typ]) + pub).decode("ascii"))


def parse_vkey(v):
    m = re.fullmatch(r"([^+]+)\+([0-9a-f]{8})\+([A-Za-z0-9+/=]+)", v) if isinstance(v, str) else None
    if not m or not _name_ok(m.group(1)):
        raise ValueError("not a vkey")
    raw = _unb64_strict(m.group(3))
    if len(raw) != 33 or raw[0] not in (0x01, 0x04):
        raise ValueError("only Ed25519 keys are read here (type 0x01 for a log, 0x04 for a witness)")
    pub = raw[1:]
    if note_key_id(m.group(1), raw[0], pub).hex() != m.group(2):
        raise ValueError("the key id does not match the key")
    return {"name": m.group(1), "type": raw[0], "id": m.group(2), "pub": pub}


def checkpoint_text(origin, size, root):
    return "%s\n%d\n%s\n" % (origin, size, base64.b64encode(root).decode("ascii"))


def parse_checkpoint(text):
    if not isinstance(text, str) or not text.endswith("\n"):
        raise ValueError("a checkpoint ends with a newline")
    lines = text[:-1].split("\n")
    if len(lines) < 3:
        raise ValueError("a checkpoint has an origin, a size and a root")
    origin, size, root, ext = lines[0], lines[1], lines[2], lines[3:]
    if not origin:
        raise ValueError("empty origin line")
    if not re.fullmatch(r"(0|[1-9][0-9]{0,15})", size) or int(size) > SAFE:
        raise ValueError("the size line is not a whole number")
    r = _unb64_strict(root)
    if len(r) != 32:
        raise ValueError("the root is not 32 bytes")
    if any(x == "" for x in ext):
        raise ValueError("an empty extension line")
    return {"origin": origin, "size": int(size), "root": r, "ext": ext}


def parse_note(note):
    """A signed note: the text, a blank line, then signature lines "<U+2014> <name> <base64(key id || signature)>"."""
    if not isinstance(note, str) or len(note) > 1048576:
        raise ValueError("not a note")
    if any((ord(ch) < 0x20 and ch != "\n") or ord(ch) == 0x7F or 0xD800 <= ord(ch) <= 0xDFFF for ch in note):
        raise ValueError("a control character in the note")
    i = note.rfind("\n\n")
    if i < 0 or not note.endswith("\n"):
        raise ValueError("no signature block")
    text, lines = note[:i + 1], note[i + 2:-1].split("\n")
    if len(lines) > 100:
        raise ValueError("too many signatures")
    sigs = []
    for line in lines:
        m = re.fullmatch("\u2014 ([^ ]+) ([A-Za-z0-9+/=]+)", line)
        if not m or not _name_ok(m.group(1)):
            raise ValueError("a malformed signature line")
        raw = _unb64_strict(m.group(2))
        if len(raw) < 5:
            raise ValueError("a signature line too short")
        sigs.append({"name": m.group(1), "id": raw[:4].hex(), "sig": raw[4:], "line": line + "\n"})
    return text, sigs


def sign_checkpoint(seed, origin, size, root):
    """The log's checkpoint of size and root, as a signed note under its key (32-byte Ed25519 seed)."""
    pub = ac.ed25519_public(seed)
    text = checkpoint_text(origin, size, root)
    sig = ac.ed25519_sign(seed, text.encode("utf-8"))
    return "%s\n%s %s %s\n" % (text, NOTE_DASH, origin, base64.b64encode(note_key_id(origin, 0x01, pub) + sig).decode("ascii"))


def cosigned_message(time_, text):
    return ("cosignature/v1\ntime %d\n" % time_).encode("utf-8") + text.encode("utf-8")


def cosign_line(seed, name, text, time_):
    """What a witness gives back for a checkpoint: one cosignature line (used by the tests and the vectors, with test keys)."""
    pub = ac.ed25519_public(seed)
    sig = ac.ed25519_sign(seed, cosigned_message(time_, text))
    return "%s %s %s\n" % (NOTE_DASH, name, base64.b64encode(note_key_id(name, 0x04, pub) + time_.to_bytes(8, "big") + sig).decode("ascii"))


def check_checkpoint(note, log_vkey, witnesses=(), origin=ORIGIN):
    """Checks a checkpoint note: its origin, the log's signature under log_vkey, and the cosignature of every pinned witness
    (witnesses: [{name, vkey}]) that signed it. A line that names a pinned witness and its key id but does not verify fails
    the whole note, as signed-note asks; lines of other keys are ignored. Returns a dict: ok, why, origin, size, root,
    text, cosigners [{name, time}], ignored."""
    def fail(why):
        return {"ok": False, "why": why, "cosigners": []}
    try:
        text, sigs = parse_note(note)
        cp = parse_checkpoint(text)
    except ValueError as e:
        return fail("malformed checkpoint: %s" % e)
    if cp["origin"] != origin:
        return fail("the origin is %s, not %s" % (json.dumps(cp["origin"][:80], ensure_ascii=False), origin))
    try:
        lk = parse_vkey(log_vkey)
    except ValueError as e:
        return fail("the log's vkey: %s" % e)
    if lk["type"] != 0x01 or lk["name"] != origin:
        return fail("the log's vkey is not an Ed25519 key named " + origin)
    tb = text.encode("utf-8")
    mine = [x for x in sigs if x["name"] == lk["name"] and x["id"] == lk["id"]]
    if not mine:
        return fail("no signature of the log's key")
    for x in mine:
        if len(x["sig"]) != 64 or not ac.ed25519_verify(lk["pub"], tb, x["sig"]):
            return fail("the log's signature does not verify")
    cosigners, used = [], len(mine)
    for w in witnesses or ():
        try:
            wk = parse_vkey(w.get("vkey"))
        except ValueError as e:
            return fail("the pinned vkey of %s: %s" % (str(w.get("name"))[:80], e))
        if wk["type"] != 0x04 or wk["name"] != w.get("name"):
            return fail("the pinned vkey of %s is not an Ed25519 cosignature key of that name" % str(w.get("name"))[:80])
        lines = [x for x in sigs if x["name"] == wk["name"] and x["id"] == wk["id"]]
        last = None
        for x in lines:
            if len(x["sig"]) != 72:
                return fail("the cosignature of %s is not 8 + 64 bytes" % wk["name"])
            t = int.from_bytes(x["sig"][:8], "big")
            if t > SAFE or not ac.ed25519_verify(wk["pub"], cosigned_message(t, text), x["sig"][8:]):
                return fail("the cosignature of %s does not verify" % wk["name"])
            last = t if last is None else max(last, t)
        used += len(lines)
        if last is not None:
            cosigners.append({"name": wk["name"], "time": last})
    return {"ok": True, "why": "ok", "origin": cp["origin"], "size": cp["size"], "root": cp["root"], "text": text,
            "cosigners": cosigners, "ignored": len(sigs) - used}


def split_view(note_a, note_b, log_vkey, origin=ORIGIN):
    """Two checkpoints of the same origin and size with different roots, both signed by the log: a split view."""
    a, b = check_checkpoint(note_a, log_vkey, (), origin), check_checkpoint(note_b, log_vkey, (), origin)
    return a["ok"] and b["ok"] and a["size"] == b["size"] and a["root"] != b["root"]


def check_witnessed(head, witnessed, log_vkey, witnesses, origin=ORIGIN, min_cosigners=1):
    """The "witnessed" check of a receipt's head (LOG.md, section 11). head: {size, root} from the receipt; witnessed:
    {checkpoint, consistency: {first, second, proof}} as GET /log/checkpoint and GET /log/consistency give them, or None.
    status: "witnessed", "pending" (no cosigned checkpoint of the head's size or more yet; not a failure) or "failed"."""
    def out(status, why, **extra):
        d = {"status": status, "why": why, "cosigners": [], "count": 0}
        d.update(extra)
        return d
    if not isinstance(head, dict) or not _whole(head.get("size")) or not _hash(head.get("root")):
        return out("failed", "the receipt carries no head")
    if not isinstance(witnessed, dict) or not isinstance(witnessed.get("checkpoint"), str):
        return out("pending", "no cosigned checkpoint yet")
    c = check_checkpoint(witnessed["checkpoint"], log_vkey, witnesses, origin)
    if not c["ok"]:
        return out("failed", c["why"])
    if c["size"] < head["size"]:
        return out("pending", "the newest cosigned checkpoint is of size %d, older than the receipt's head (%d)" % (c["size"], head["size"]))
    q = witnessed.get("consistency") if isinstance(witnessed.get("consistency"), dict) else {}
    try:
        proof = q.get("proof")
        cons = (q.get("first") == head["size"] and q.get("second") == c["size"] and _whole(q.get("first")) and _whole(q.get("second"))
                and isinstance(proof, list) and len(proof) <= 64 and all(_hash(x) for x in proof)
                and verify_consistency(head["size"], c["size"], bytes.fromhex(head["root"]), c["root"], [bytes.fromhex(x) for x in proof]))
    except (ValueError, TypeError):
        cons = False
    if not cons:
        return out("failed", "the checkpoint of size %d is not consistent with the receipt's head of size %d" % (c["size"], head["size"]), size=c["size"])
    names = [x["name"] for x in c["cosigners"]]
    if len(names) < min_cosigners:
        return out("pending", "the checkpoint of size %d has %d cosignature%s of a pinned witness; %d needed"
                   % (c["size"], len(names), "" if len(names) == 1 else "s", min_cosigners), size=c["size"])
    return {"status": "witnessed", "why": "cosigned by %d pinned witness%s (%s) at size %d"
            % (len(names), "" if len(names) == 1 else "es", ", ".join(names), c["size"]),
            "size": c["size"], "cosigners": c["cosigners"], "count": len(names)}


def load_witnesses(path=None):
    """The pinned witnesses ([{name, vkey}]) and the log's vkey from log/witnesses.json."""
    with open(path or WITNESSES_FILE, encoding="utf-8") as f:
        d = json.load(f)
    return [{"name": w["name"], "vkey": w["vkey"]} for w in d["witnesses"]], d.get("log_vkey"), d.get("policy", {}).get("min_cosigners", 1)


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


def check_live_witnessed(rec, base, log_vkey, pinned, min_cos, doc, save=None, whole_answer=True):
    """The "witnessed" check against the live log: its newest cosigned checkpoint and the consistency proof from the
    receipt's head to it. Prints what it finds and returns "witnessed", "pending" or "failed". With save, writes doc (the
    answer, or the receipt alone) with receipt.witnessed added, for checking offline later."""
    head = rec["inclusion"]["head"]
    got = _get_bytes(base + "/log/checkpoint")
    if not got:
        print("witnessed: pending (the log has no cosigned checkpoint yet)")
        return "pending"
    note = got.decode("utf-8", "replace")
    c = check_checkpoint(note, log_vkey, pinned)
    if c["ok"] and c["size"] >= head["size"]:
        p = _get(base + "/log/consistency?first=%d&second=%d" % (head["size"], c["size"]))
        bundle = {"checkpoint": note, "consistency": {"first": p.get("first"), "second": p.get("second"), "proof": p.get("proof")}}
    else:
        bundle = {"checkpoint": note, "consistency": None}
    w = check_witnessed(head, bundle, log_vkey, pinned, ORIGIN, min_cos)
    print("witnessed: %s%s" % ("" if w["status"] == "witnessed" else w["status"] + ": ", w["why"]))
    for x in w["cosigners"]:
        print("  cosigned by %s at %s" % (x["name"], _utc(x["time"])))
    if save and w["status"] == "witnessed":
        out = json.loads(json.dumps(doc))
        r = out["receipt"] if whole_answer and isinstance(out.get("receipt"), dict) else out
        r["witnessed"] = bundle
        with open(save, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
        print("witnessed: the checkpoint and the proof written into the receipt in %s (verify it offline later)" % save)
    return w["status"]


def cmd_checkpoint(argv):
    opts = _opts(argv)
    try:
        pinned, pinned_vkey, min_cos = load_witnesses(opts.get("--witnesses"))
    except (OSError, ValueError, KeyError, TypeError):
        print("no pinned witnesses at %s; give --witnesses" % (opts.get("--witnesses") or WITNESSES_FILE))
        return 2
    key = opts.get("--key") or _pinned_key()
    log_vkey = vkey_of(ORIGIN, ac.unb64(key)) if key else pinned_vkey
    if argv[0] == "--live":
        got = _get_bytes(opts["--live"].rstrip("/") + "/log/checkpoint")
        if not got:
            print("CHECKPOINT_NONE the log has no cosigned checkpoint yet")
            return 1
        note = got.decode("utf-8", "replace")
    else:
        with open(argv[0], encoding="utf-8", newline="") as f:
            note = f.read()
    c = check_checkpoint(note, log_vkey, pinned)
    if not c["ok"]:
        print("checkpoint: %s" % c["why"])
        print("CHECKPOINT_FAILED")
        return 1
    print("checkpoint: %s, size %d, root %s, signed by the log (%s)" % (c["origin"], c["size"], c["root"].hex(), log_vkey))
    for x in c["cosigners"]:
        print("  cosigned by %s at %s" % (x["name"], _utc(x["time"])))
    print("%d of %d pinned witnesses cosigned it; %d other signature line%s ignored"
          % (len(c["cosigners"]), len(pinned), c["ignored"], "" if c["ignored"] == 1 else "s"))
    print("CHECKPOINT_COSIGNED" if len(c["cosigners"]) >= min_cos else "CHECKPOINT_NOT_COSIGNED")
    return 0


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
    try:
        pinned, pinned_vkey, min_cos = load_witnesses(opts.get("--witnesses"))
    except (OSError, ValueError, KeyError, TypeError):
        pinned, pinned_vkey, min_cos = None, None, 1
        print("witnessed: not checked (no pinned witnesses at %s; give --witnesses)" % (opts.get("--witnesses") or WITNESSES_FILE))
    log_vkey = vkey_of(ORIGIN, ac.unb64(key)) if key else None
    for name, ok, why in check_receipt(rec, key, request, answer, measure, attestors, enclaves, pinned, log_vkey):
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
    witnessed = None
    if "--live" in opts and not fails and pinned is not None:
        witnessed = check_live_witnessed(rec, opts["--live"].rstrip("/"), log_vkey or vkey_of(ORIGIN, ac.unb64(rec["inclusion"]["head"]["sig"]["public_key"])),
                                         pinned, min_cos, answer if answer is not None else rec, opts.get("--save-witnessed"), answer is not None)
        if witnessed == "failed":
            fails.append("witnessed")
    elif isinstance(rec.get("witnessed"), dict) and pinned is not None and not fails:
        w = check_witnessed(rec["inclusion"]["head"], rec["witnessed"], log_vkey or vkey_of(ORIGIN, ac.unb64(rec["inclusion"]["head"]["sig"]["public_key"])), pinned, ORIGIN, min_cos)
        witnessed = w["status"]
    print("RECEIPT_VERIFIED" if not fails else "RECEIPT_FAILED " + ", ".join(fails))
    if witnessed == "witnessed":
        print("WITNESSED")
    elif witnessed == "pending":
        print("WITNESS_PENDING")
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
    # checkpoints and cosignatures (LOG.md, section 11): the log's checkpoint, a test witness's cosignature, a split view
    wseed = sha256(b"yoriai selftest witness (TEST ONLY)")
    wv = vkey_of("witness.test.invalid/selftest", ac.ed25519_public(wseed), 0x04)
    lv = vkey_of(ORIGIN, ac.ed25519_public(seed))
    cpn = sign_checkpoint(seed, ORIGIN, 4, mth(ls))
    cosigned = cpn + cosign_line(wseed, "witness.test.invalid/selftest", checkpoint_text(ORIGIN, 4, mth(ls)), 1765000000)
    wl = [{"name": "witness.test.invalid/selftest", "vkey": wv}]
    c = check_checkpoint(cosigned, lv, wl)
    assert c["ok"] and c["size"] == 4 and [x["name"] for x in c["cosigners"]] == ["witness.test.invalid/selftest"]
    assert not check_checkpoint(cosigned.replace("\n4\n", "\n5\n"), lv, wl)["ok"]
    hd = {"size": 3, "root": mth(ls[:3]).hex()}
    wit = {"checkpoint": cosigned, "consistency": {"first": 3, "second": 4, "proof": [x.hex() for x in consistency_proof(3, ls)]}}
    assert check_witnessed(hd, wit, lv, wl)["status"] == "witnessed"
    assert check_witnessed(hd, None, lv, wl)["status"] == "pending"
    assert check_witnessed(dict(hd, root="00" * 32), wit, lv, wl)["status"] == "failed"
    assert split_view(cpn, sign_checkpoint(seed, ORIGIN, 4, mth(ls[:3] + [ls[0]])), lv)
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
    if a[:1] == ["checkpoint"] and len(a) >= 2:
        sys.exit(cmd_checkpoint(a[1:]))
    if a[:1] == ["vkey"]:
        o = _opts(a)
        k = o.get("--key") or _pinned_key()
        if not k:
            print("no key: give --key PUBLIC_KEY")
            sys.exit(2)
        print(vkey_of(ORIGIN, ac.unb64(k)))
        sys.exit(0)
    if a[:1] == ["selftest"]:
        sys.exit(selftest())
    print(__doc__)
    sys.exit(2)
