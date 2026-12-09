"""YORIAI (寄合) core: elections with any set of options, not only yes/no.

Builds on afterai_core (signatures, canonical bytes, Merkle root, effective voters).
A vote on an item with k options is coded as a centred one-hot vector (1 - 1/k on the chosen
option, -1/k on the others). Abstaining options code as all zeros. For two options this is the
same geometry as +1/-1, so effective voters keep the meaning used in the AFTER AI experiments.
Standard library only. Python 3.9 or later.
"""
import hashlib
import json
import math

import afterai_core as ac

fmt = ac.fmt
MEASURE_V2 = "yoriai-measure-v2"


# ---------------------------------------------------------------------------
# yoriai-measure-v2: the same numbers in every language and every Python version.
# Sums run strictly left to right (Python 3.12 changed sum() for floats), and the shuffle baseline
# uses SHA-256 in counter mode instead of Python's Mersenne Twister, so a JavaScript or Rust
# implementation can reproduce every digit. Records sealed before v2 say nothing and are checked with v1.
# ---------------------------------------------------------------------------
def _lsum(xs):
    t = 0.0
    for x in xs:
        t = t + x
    return t


def effective_voters_v2(vectors):
    vs = [v for v in vectors if any(x != 0 for x in v)]
    n = len(vs)
    if n == 0:
        return 0.0
    norms = [math.sqrt(_lsum([x * x for x in v])) for v in vs]
    tot = 0.0
    for i in range(n):
        for j in range(n):
            dot = _lsum([a * b for a, b in zip(vs[i], vs[j])])
            c = dot / (norms[i] * norms[j])
            tot = tot + c * c
    return (n * n) / tot


class CtrRng:
    """uint32 words from SHA-256(seed || 8-byte big-endian counter), read four bytes at a time, big-endian."""

    def __init__(self, seed_text):
        self.seed = seed_text.encode("utf-8")
        self.ctr = 0
        self.buf = b""
        self.pos = 0

    def u32(self):
        if self.pos >= len(self.buf):
            self.buf = hashlib.sha256(self.seed + self.ctr.to_bytes(8, "big")).digest()
            self.ctr += 1
            self.pos = 0
        w = int.from_bytes(self.buf[self.pos:self.pos + 4], "big")
        self.pos += 4
        return w

    def below(self, n):
        k = max(1, (n - 1).bit_length())
        while True:
            r = self.u32() >> (32 - k)
            if r < n:
                return r


def _shuffle_v2(rng, v):
    v = list(v)
    for i in range(len(v) - 1, 0, -1):
        j = rng.below(i + 1)
        v[i], v[j] = v[j], v[i]
    return v


def option_ids(defn):
    return [o["id"] for o in defn["options"]]


def abstain_ids(defn):
    return [o["id"] for o in defn["options"] if o.get("abstain")]


def item_ids(defn):
    return [i["id"] for i in defn["items"]]


def _alias_map(defn):
    m = {}
    for o in defn["options"]:
        for a in [o["id"], o.get("label", "")] + list(o.get("aliases", [])):
            if a:
                m[a.strip().lower()] = o["id"]
                m[a.strip()] = o["id"]
    return m


def parse_choice_text(text, defn, reason_chars=200):
    """Returns (parsed, error). parsed = {votes, reasons, note}. Every item must get a known option."""
    if not isinstance(text, str):
        return None, "no text"
    s = text.strip()
    start, end = s.find("{"), s.rfind("}")
    if start < 0 or end <= start:
        return None, "no JSON object in the reply"
    try:
        obj = json.loads(s[start:end + 1])
    except Exception:
        return None, "the reply is not valid JSON"
    if not isinstance(obj, dict) or not isinstance(obj.get("votes"), dict):
        return None, "no votes object"
    amap = _alias_map(defn)
    votes = {}
    for i in item_ids(defn):
        v = obj["votes"].get(i)
        if not isinstance(v, str):
            return None, "missing vote for " + i
        o = amap.get(v.strip().lower(), amap.get(v.strip()))
        if o is None:
            return None, "unknown option for " + i
        votes[i] = o
    raw_r = obj.get("reasons") if isinstance(obj.get("reasons"), dict) else {}
    reasons = {}
    for i in item_ids(defn):
        r = raw_r.get(i)
        reasons[i] = r.strip()[:reason_chars] if isinstance(r, str) else ""
    note = obj.get("note")
    return {"votes": votes, "reasons": reasons, "note": note.strip()[:300] if isinstance(note, str) else ""}, None


def vote_vector(votes, defn):
    opts = option_ids(defn)
    abst = set(abstain_ids(defn))
    real = [o for o in opts if o not in abst]
    k = len(real)
    vec = []
    for i in item_ids(defn):
        v = votes[i]
        if v in abst or k < 2 or v not in real:
            vec.extend([0.0] * k)
        else:
            vec.extend([(1.0 - 1.0 / k) if o == v else (-1.0 / k) for o in real])
    return vec


def effective_voters(votes_list, defn, method=None):
    vecs = [vote_vector(v, defn) for v in votes_list]
    return effective_voters_v2(vecs) if method == MEASURE_V2 else ac.effective_voters(vecs)


def mean_agreement(votes_list, defn, method=None):
    abst = set(abstain_ids(defn))
    ids = item_ids(defn)
    rates = []
    for a in range(len(votes_list)):
        for b in range(a + 1, len(votes_list)):
            both = [(votes_list[a][i], votes_list[b][i]) for i in ids
                    if votes_list[a][i] not in abst and votes_list[b][i] not in abst]
            if both:
                rates.append(sum(1 for x, y in both if x == y) / len(both))
    if not rates:
        return 0.0
    return (_lsum(rates) if method == MEASURE_V2 else sum(rates)) / len(rates)


def shuffle_baseline(votes_list, defn, seed_text, draws=ac.BASELINE_DRAWS, method=None):
    """Each voter keeps how often it chose each option; which item got which choice is shuffled."""
    ids = item_ids(defn)
    v2 = method == MEASURE_V2
    rng = CtrRng(seed_text) if v2 else ac._rng(seed_text)
    vals = []
    for _ in range(draws):
        shuffled = []
        for v in votes_list:
            seq = _shuffle_v2(rng, [v[i] for i in ids]) if v2 else ac._shuffle(rng, [v[i] for i in ids])
            shuffled.append(dict(zip(ids, seq)))
        vals.append(effective_voters(shuffled, defn, method))
    vals.sort()
    return {"mean": fmt((_lsum(vals) if v2 else sum(vals)) / draws), "p2_5": fmt(vals[int(0.025 * draws)]),
            "p97_5": fmt(vals[int(0.975 * draws) - 1]), "draws": draws}


def item_baseline(votes_list, defn, seed_text, draws=ac.BASELINE_DRAWS):
    """yoriai-item-baseline-v1: each question keeps its own answers, which are dealt out among the voters at random
    (Fisher-Yates per question, questions in order, voters in order, one CtrRng seeded with seed + "|item").
    Questions that everyone answers alike stay alike, so this is what the questions alone explain."""
    ids = item_ids(defn)
    rng = CtrRng(seed_text + "|item")
    vals = []
    for _ in range(draws):
        rows = [dict(v) for v in votes_list]
        for i in ids:
            col = _shuffle_v2(rng, [r[i] for r in rows])
            for r, c in zip(rows, col):
                r[i] = c
        vals.append(effective_voters(rows, defn, MEASURE_V2))
    vals.sort()
    return {"mean": fmt(_lsum(vals) / draws), "p2_5": fmt(vals[int(0.025 * draws)]), "p97_5": fmt(vals[int(0.975 * draws) - 1]), "draws": draws}


def effective_voters_answered(votes_list, defn):
    """Effective voters with each pair compared only on the questions both answered (abstentions do not count as a
    difference). Pairs with no question in common count as unrelated (0)."""
    opts = option_ids(defn)
    abst = set(abstain_ids(defn))
    real = [o for o in opts if o not in abst]
    k = len(real)
    ids = item_ids(defn)

    def block(v):
        if v in abst or k < 2 or v not in real:
            return None
        return [(1.0 - 1.0 / k) if o == v else (-1.0 / k) for o in real]

    rows = [[block(v[i]) for i in ids] for v in votes_list]
    rows = [r for r in rows if any(b is not None for b in r)]
    n = len(rows)
    if n == 0:
        return 0.0
    tot = 0.0
    for a in range(n):
        for b in range(n):
            dot = 0.0
            na = 0.0
            nb = 0.0
            for x, y in zip(rows[a], rows[b]):
                if x is None or y is None:
                    continue
                for u in range(k):
                    dot = dot + x[u] * y[u]
                    na = na + x[u] * x[u]
                    nb = nb + y[u] * y[u]
            c = dot / (math.sqrt(na) * math.sqrt(nb)) if na > 0 and nb > 0 else 0.0
            tot = tot + c * c
    return (n * n) / tot


def abstain_rate(votes_list, defn):
    abst = set(abstain_ids(defn))
    ids = item_ids(defn)
    if not votes_list or not ids:
        return 0.0
    return sum(1 for v in votes_list for i in ids if v[i] in abst) / (len(votes_list) * len(ids))


def panel_stats(votes_list, defn, seed_text, method=None):
    return {
        "voters": len(votes_list),
        "effective_voters": fmt(effective_voters(votes_list, defn, method)),
        "mean_pairwise_agreement": fmt(mean_agreement(votes_list, defn, method)),
        "shuffle_baseline": shuffle_baseline(votes_list, defn, seed_text, method=method),
    }


def tally(votes_list, defn):
    """Counts per option. outcome = the option with the most votes among non-abstaining options,
    but the abstain option when more voters abstained than chose that option, and 'split' when
    two or more share the top or the abstainers equal the top. One vote never outranks three
    abstentions."""
    abst = set(abstain_ids(defn))
    out = {}
    for i in item_ids(defn):
        counts = {o: sum(1 for v in votes_list if v[i] == o) for o in option_ids(defn)}
        real = {o: c for o, c in counts.items() if o not in abst}
        top = max(real.values()) if real else 0
        leaders = [o for o, c in real.items() if c == top and c > 0]
        n_abst = sum(c for o, c in counts.items() if o in abst)
        if not leaders or (abst and n_abst > top):
            outcome = abstain_ids(defn)[0] if abstain_ids(defn) else "none"
        elif len(leaders) > 1 or (abst and n_abst == top):
            outcome = "split"
        else:
            outcome = leaders[0]
        out[i] = {"counts": counts, "outcome": outcome, "unanimous": len([o for o, c in counts.items() if c > 0]) == 1}
    return out


def majority_vote(round_votes, defn):
    """Per item: the option chosen in more than half of the rounds; otherwise the abstain option, or None (no majority)
    when the definition has no abstain option. A None vote counts as no answer in every measure."""
    abst = abstain_ids(defn)
    fallback = abst[0] if abst else None
    out = {}
    for i in item_ids(defn):
        half = len(round_votes) / 2.0
        pick = fallback
        for o in option_ids(defn):
            if sum(1 for v in round_votes if v[i] == o) > half:
                pick = o
        out[i] = pick
    return out


def compute_panel(eid, pname, ballots, rounds, defn, method=None):
    """Panel block of result.json from the signed ballots of one panel (yoriai.py and verify use this)."""
    by_agent = {}
    for b in ballots:
        p = b["payload"]
        by_agent.setdefault(p["agent_id"], {})[p["round"]] = p["votes"]
    agents = sorted(by_agent)
    leaves = [ac.sha256_hex(ac.canonical(b)) for b in ballots]
    rblocks = {}
    for r in range(1, rounds + 1):
        ids = [a for a in agents if r in by_agent[a]]
        votes = [by_agent[a][r] for a in ids]
        rblocks[str(r)] = {"agents": ids, "tally": tally(votes, defn) if votes else {},
                           "stats": panel_stats(votes, defn, "yoriai-baseline|%s|%s|r%d" % (eid, pname, r), method) if len(votes) >= 2 else None}
    maj = {a: majority_vote([by_agent[a][r] for r in sorted(by_agent[a])], defn) for a in agents}
    mvotes = [maj[a] for a in agents]
    cons = {}
    for a in agents:
        c = ac.consistency([by_agent[a][r] for r in sorted(by_agent[a])], item_ids(defn))
        cons[a] = fmt(c) if c is not None else None
    cvals = [float(v) for v in cons.values() if v is not None]
    return {
        "agents": agents,
        "rounds_answered": {a: len(by_agent[a]) for a in agents},
        "ballots_merkle_root": ac.merkle_root(leaves),
        "rounds": rblocks,
        "majority_votes": maj,
        "majority": {"tally": tally(mvotes, defn) if mvotes else {},
                     "stats": panel_stats(mvotes, defn, "yoriai-baseline|%s|%s|majority" % (eid, pname), method) if len(mvotes) >= 2 else None},
        "consistency": cons,
        "mean_consistency": fmt((_lsum(cvals) if method == MEASURE_V2 else sum(cvals)) / len(cvals)) if cvals else None,
    }


def check_definition(defn):
    """Returns a list of problems. An empty list means the definition can be opened."""
    p = []
    if defn.get("schema") != "yoriai-election-v1":
        p.append("schema must be yoriai-election-v1")
    ids = [o.get("id") for o in defn.get("options", [])]
    if len(ids) < 2 or len(set(ids)) != len(ids):
        p.append("options need two or more unique ids")
    if len([o for o in defn.get("options", []) if not o.get("abstain")]) < 2:
        p.append("at least two non-abstaining options")
    it = [i.get("id") for i in defn.get("items", [])]
    if not it or len(set(it)) != len(it):
        p.append("items need unique ids")
    if defn.get("ask") not in (None, "batch", "each_item"):
        p.append("ask must be batch or each_item")
    if defn.get("critical"):
        banned = ("合格", "不合格", "採用", "不採用", "可", "否", "承認", "却下", "accept", "reject", "approve", "deny")
        for o in defn.get("options", []):
            if any(b == o.get("label") or b == o.get("id") for b in banned):
                p.append("critical elections ask whether evidence exists, not for a decision: option '%s' is a decision" % o.get("label"))
    try:
        ac.canonical(defn)
    except ValueError as e:
        p.append(str(e))
    return p
