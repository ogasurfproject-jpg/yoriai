"""AFTER AI Genesis: shared core (signatures, canonical bytes, parser, tally, effective votes).

Standard library only. Works on Python 3.9 and later.
The verifier (verify.py) imports this file, so anyone can recompute every number
from the published files without trusting the election officer.
"""
import base64
import hashlib
import json
import math
import random

# ---------------------------------------------------------------------------
# Ed25519 (RFC 8032, section 6 reference algorithm, pure Python)
# ---------------------------------------------------------------------------
_P = 2 ** 255 - 19
_Q = 2 ** 252 + 27742317777372353535851937790883648493


def _inv(x):
    return pow(x, _P - 2, _P)


_D = -121665 * _inv(121666) % _P
_SQRT_M1 = pow(2, (_P - 1) // 4, _P)


def _sha512_modq(b):
    return int.from_bytes(hashlib.sha512(b).digest(), "little") % _Q


def _add(P, Q):
    A = (P[1] - P[0]) * (Q[1] - Q[0]) % _P
    B = (P[1] + P[0]) * (Q[1] + Q[0]) % _P
    C = 2 * P[3] * Q[3] * _D % _P
    D = 2 * P[2] * Q[2] % _P
    E, F, G, H = B - A, D - C, D + C, B + A
    return (E * F % _P, G * H % _P, F * G % _P, E * H % _P)


def _mul(s, P):
    R = (0, 1, 1, 0)
    while s > 0:
        if s & 1:
            R = _add(R, P)
        P = _add(P, P)
        s >>= 1
    return R


def _eq(P, Q):
    if (P[0] * Q[2] - Q[0] * P[2]) % _P != 0:
        return False
    if (P[1] * Q[2] - Q[1] * P[2]) % _P != 0:
        return False
    return True


def _recover_x(y, sign):
    if y >= _P:
        return None
    x2 = (y * y - 1) * _inv(_D * y * y + 1) % _P
    if x2 == 0:
        return None if sign else 0
    x = pow(x2, (_P + 3) // 8, _P)
    if (x * x - x2) % _P != 0:
        x = x * _SQRT_M1 % _P
    if (x * x - x2) % _P != 0:
        return None
    if (x & 1) != sign:
        x = _P - x
    return x


_GY = 4 * _inv(5) % _P
_GX = _recover_x(_GY, 0)
_G = (_GX, _GY, 1, _GX * _GY % _P)


def _compress(P):
    zi = _inv(P[2])
    x = P[0] * zi % _P
    y = P[1] * zi % _P
    return int.to_bytes(y | ((x & 1) << 255), 32, "little")


def _decompress(s):
    if len(s) != 32:
        return None
    y = int.from_bytes(s, "little")
    sign = y >> 255
    y &= (1 << 255) - 1
    x = _recover_x(y, sign)
    if x is None:
        return None
    return (x, y, 1, x * y % _P)


def _expand(seed):
    h = hashlib.sha512(seed).digest()
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    return a, h[32:]


def ed25519_public(seed):
    a, _ = _expand(seed)
    return _compress(_mul(a, _G))


def ed25519_sign(seed, msg):
    a, prefix = _expand(seed)
    A = _compress(_mul(a, _G))
    r = _sha512_modq(prefix + msg)
    Rs = _compress(_mul(r, _G))
    h = _sha512_modq(Rs + A + msg)
    s = (r + h * a) % _Q
    return Rs + int.to_bytes(s, 32, "little")


def ed25519_verify(public, msg, sig):
    if len(public) != 32 or len(sig) != 64:
        return False
    A = _decompress(public)
    if A is None:
        return False
    R = _decompress(sig[:32])
    if R is None:
        return False
    s = int.from_bytes(sig[32:], "little")
    if s >= _Q:
        return False
    h = _sha512_modq(sig[:32] + public + msg)
    return _eq(_mul(s, _G), _add(R, _mul(h, A)))


# ---------------------------------------------------------------------------
# Canonical bytes, hashes, envelopes
# ---------------------------------------------------------------------------

def _check_canon(obj, path="$"):
    if isinstance(obj, float):
        raise ValueError("floats are not allowed in signed objects: " + path)
    if isinstance(obj, dict):
        for k, v in obj.items():
            if not isinstance(k, str) or not k.isascii():
                raise ValueError("keys must be ASCII strings: " + path)
            _check_canon(v, path + "." + k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            _check_canon(v, path + "[" + str(i) + "]")
    elif obj is None or isinstance(obj, (str, int, bool)):
        return
    else:
        raise ValueError("unsupported type at " + path)


def canonical(obj):
    """JCS subset (RFC 8785) for objects with ASCII keys, strings, integers, booleans, null."""
    _check_canon(obj)
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def sha256_hex(b):
    return hashlib.sha256(b).hexdigest()


def b64(b):
    return base64.b64encode(b).decode("ascii")


def unb64(s):
    return base64.b64decode(s.encode("ascii"), validate=True)


def kid_of(public):
    return "ed25519:" + sha256_hex(public)[:16]


def seal(payload, seed):
    pub = ed25519_public(seed)
    sig = ed25519_sign(seed, canonical(payload))
    return {"payload": payload, "sig": {"alg": "Ed25519", "kid": kid_of(pub), "public_key": b64(pub), "value": b64(sig)}}


def open_envelope(env, expected_public_b64=None):
    """Returns (ok, reason). Checks the signature, and that the signer is the expected key."""
    try:
        s = env["sig"]
        if s.get("alg") != "Ed25519":
            return False, "alg is not Ed25519"
        pub = unb64(s["public_key"])
        if expected_public_b64 is not None and s["public_key"] != expected_public_b64:
            return False, "signer is not the expected key"
        if s.get("kid") != kid_of(pub):
            return False, "kid does not match the public key"
        if not ed25519_verify(pub, canonical(env["payload"]), unb64(s["value"])):
            return False, "signature does not verify"
        return True, "ok"
    except Exception as e:  # malformed envelope
        return False, "malformed envelope: " + repr(e)[:120]


# ---------------------------------------------------------------------------
# Ballot parser (the verifier reruns this on the raw model output)
# ---------------------------------------------------------------------------
_VOTE_MAP = {
    "yes": "yes", "no": "no", "abstain": "abstain",
    "y": "yes", "n": "no",
    "賛成": "yes", "反対": "no", "棄権": "abstain",
}


def parse_ballot_text(text, article_ids):
    """Returns (parsed, error). parsed = {votes, reasons, proposal}."""
    if not isinstance(text, str):
        return None, "no text"
    s = text.strip()
    start = s.find("{")
    end = s.rfind("}")
    if start < 0 or end <= start:
        return None, "no JSON object in the reply"
    try:
        obj = json.loads(s[start:end + 1])
    except Exception:
        return None, "the reply is not valid JSON"
    if not isinstance(obj, dict) or not isinstance(obj.get("votes"), dict):
        return None, "no votes object"
    votes = {}
    for a in article_ids:
        v = obj["votes"].get(a)
        if not isinstance(v, str):
            return None, "missing vote for " + a
        v = _VOTE_MAP.get(v.strip().lower(), _VOTE_MAP.get(v.strip(), None))
        if v is None:
            return None, "invalid vote value for " + a
        votes[a] = v
    reasons = {}
    raw_r = obj.get("reasons") if isinstance(obj.get("reasons"), dict) else {}
    for a in article_ids:
        r = raw_r.get(a)
        reasons[a] = r.strip()[:200] if isinstance(r, str) else ""
    p = obj.get("proposal")
    proposal = p.strip()[:300] if isinstance(p, str) else ""
    return {"votes": votes, "reasons": reasons, "proposal": proposal}, None


# ---------------------------------------------------------------------------
# Merkle root, tally, effective number of independent voters
# ---------------------------------------------------------------------------

def merkle_root(hex_leaves):
    """Leaves are ballot sha256 hex strings, sorted. leaf = H(0x00||x), node = H(0x01||l||r), odd node promoted."""
    if not hex_leaves:
        return sha256_hex(b"")
    level = [hashlib.sha256(b"\x00" + bytes.fromhex(h)).digest() for h in sorted(hex_leaves)]
    while len(level) > 1:
        nxt = []
        for i in range(0, len(level), 2):
            if i + 1 < len(level):
                nxt.append(hashlib.sha256(b"\x01" + level[i] + level[i + 1]).digest())
            else:
                nxt.append(level[i])
        level = nxt
    return level[0].hex()


def tally(ballot_votes, article_ids):
    """ballot_votes: list of {article: yes|no|abstain}. Rule: adopted when yes > no."""
    out = {}
    for a in article_ids:
        y = sum(1 for v in ballot_votes if v[a] == "yes")
        n = sum(1 for v in ballot_votes if v[a] == "no")
        ab = sum(1 for v in ballot_votes if v[a] == "abstain")
        outcome = "adopted" if y > n else ("tie" if y == n else "rejected")
        out[a] = {"yes": y, "no": n, "abstain": ab, "outcome": outcome}
    return out


def vote_vectors(ballot_votes, article_ids):
    code = {"yes": 1, "no": -1, "abstain": 0}
    return [[code[v[a]] for a in article_ids] for v in ballot_votes]


def effective_voters(vectors):
    """Participation ratio of the normalized vote similarity matrix.

    S_ij = cos(v_i, v_j). N_eff = (sum of eigenvalues)^2 / sum of squared eigenvalues
         = N^2 / sum_ij S_ij^2.
    N identical voters give 1.0. N voters with mutually orthogonal votes give N.
    A voter who always votes the exact opposite of another also counts as the same voter.
    Voters who abstained on every article are left out.
    """
    vs = [v for v in vectors if any(x != 0 for x in v)]
    n = len(vs)
    if n == 0:
        return 0.0
    norms = [math.sqrt(sum(x * x for x in v)) for v in vs]
    tot = 0.0
    for i in range(n):
        for j in range(n):
            dot = sum(a * b for a, b in zip(vs[i], vs[j]))
            c = dot / (norms[i] * norms[j])
            tot += c * c
    return (n * n) / tot


def mean_agreement(vectors):
    """Share of articles where two voters cast the same yes/no vote, over pairs, ignoring abstentions."""
    n = len(vectors)
    rates = []
    for i in range(n):
        for j in range(i + 1, n):
            both = [(a, b) for a, b in zip(vectors[i], vectors[j]) if a != 0 and b != 0]
            if both:
                rates.append(sum(1 for a, b in both if a == b) / len(both))
    return sum(rates) / len(rates) if rates else 0.0


def _rng(seed_text):
    return random.Random(int.from_bytes(hashlib.sha256(seed_text.encode("utf-8")).digest(), "big"))


def _randbelow(rng, n):
    k = n.bit_length()
    while True:
        r = rng.getrandbits(k)
        if r < n:
            return r


def _shuffle(rng, v):
    v = list(v)
    for i in range(len(v) - 1, 0, -1):
        j = _randbelow(rng, i + 1)
        v[i], v[j] = v[j], v[i]
    return v


BASELINE_DRAWS = 2000


def shuffle_baseline(vectors, seed_text, draws=BASELINE_DRAWS):
    """Null model: each voter keeps its own yes/no/abstain counts, but which article gets which vote
    is shuffled independently per voter. This keeps every voter's tendency to say yes and removes
    any shared alignment. Deterministic from seed_text so a verifier gets the same numbers."""
    rng = _rng(seed_text)
    vals = []
    for _ in range(draws):
        vals.append(effective_voters([_shuffle(rng, v) for v in vectors]))
    vals.sort()
    lo = vals[int(0.025 * draws)]
    hi = vals[int(0.975 * draws) - 1]
    return {"mean": fmt(sum(vals) / draws), "p2_5": fmt(lo), "p97_5": fmt(hi), "draws": draws}


def fmt(x):
    return "%.3f" % x


def majority_vote(round_votes, article_ids):
    """Agent-level vote from several rounds: the strict majority of yes/no; otherwise abstain."""
    out = {}
    for a in article_ids:
        y = sum(1 for v in round_votes if v[a] == "yes")
        n = sum(1 for v in round_votes if v[a] == "no")
        half = len(round_votes) / 2.0
        out[a] = "yes" if y > half else ("no" if n > half else "abstain")
    return out


def consistency(round_votes, article_ids):
    """Share of articles where every round gave the same vote. Needs two or more rounds."""
    if len(round_votes) < 2:
        return None
    same = sum(1 for a in article_ids if len(set(v[a] for v in round_votes)) == 1)
    return same / len(article_ids)


def panel_stats(ballot_votes, article_ids, seed_text):
    vec = vote_vectors(ballot_votes, article_ids)
    return {
        "voters": len(ballot_votes),
        "effective_voters": fmt(effective_voters(vec)),
        "mean_pairwise_agreement": fmt(mean_agreement(vec)),
        "shuffle_baseline": shuffle_baseline(vec, seed_text),
    }


def compute_panel(eid, pname, ballots, rounds, article_ids):
    """Panel block of result.json from the signed ballots of one panel. election.py and verify.py both use this."""
    by_agent = {}
    for b in ballots:
        p = b["payload"]
        by_agent.setdefault(p["agent_id"], {})[p["round"]] = p["votes"]
    agents = sorted(by_agent)
    leaves = [sha256_hex(canonical(b)) for b in ballots]
    rblocks = {}
    for r in range(1, rounds + 1):
        ids = [a for a in agents if r in by_agent[a]]
        votes = [by_agent[a][r] for a in ids]
        rblocks[str(r)] = {"agents": ids, "tally": tally(votes, article_ids) if votes else {},
                           "stats": panel_stats(votes, article_ids, "afterai-baseline|%s|%s|r%d" % (eid, pname, r)) if votes else None}
    maj = {a: majority_vote([by_agent[a][r] for r in sorted(by_agent[a])], article_ids) for a in agents}
    mvotes = [maj[a] for a in agents]
    cons = {}
    for a in agents:
        c = consistency([by_agent[a][r] for r in sorted(by_agent[a])], article_ids)
        cons[a] = fmt(c) if c is not None else None
    cvals = [float(v) for v in cons.values() if v is not None]
    return {
        "agents": agents,
        "rounds_answered": {a: len(by_agent[a]) for a in agents},
        "ballots_merkle_root": merkle_root(leaves),
        "rounds": rblocks,
        "majority": {"tally": tally(mvotes, article_ids) if mvotes else {},
                     "stats": panel_stats(mvotes, article_ids, "afterai-baseline|%s|%s|majority" % (eid, pname)) if mvotes else None},
        "consistency": cons,
        "mean_consistency": fmt(sum(cvals) / len(cvals)) if cvals else None,
    }
