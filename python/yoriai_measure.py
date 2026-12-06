"""YORIAI measure (yoriai-measure-v2): how many independent judgements does a panel of voters really hold?

  python3 yoriai_measure.py votes.json           votes.json = {"votes": {voter: {question: choice}}, "options"?: [...], "abstain_labels"?: [...], "seed"?: "...", "gold"?: {question: correct choice}}
  echo '{"votes": {...}}' | python3 yoriai_measure.py -

The same function answers POST https://yoriai-ai.com/measure and the MCP tool measure_effective_voters.
Standard library only. Python 3.9 or later. Apache-2.0, Yakumo Co., Ltd.
"""
import json
import math
import os
import sys
from fractions import Fraction

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import afterai_core as ac  # noqa: E402
import yoriai_core as yc  # noqa: E402

VERSION = "0.16.0"
ABSTAIN_WORDS = {"", "abstain", "unknown", "判断できない", "棄権", "わからない", "分からない", "n/a", "none"}
# Trimming (section 1): every character that Python's str.strip() or JavaScript's String.prototype.trim() removes,
# so that both languages trim the same ones.
TRIM_CHARS = ("\t\n\x0b\x0c\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
              "\u2028\u2029\u202f\u205f\u3000\ufeff")


def norm(s):
    """The text the abstain test compares (section 1): trimmed, then lower-cased."""
    return str(s).strip(TRIM_CHARS).lower()


def input_error(args, seed=True):
    """The checks of section 1 on seed, options and abstain_labels, made after the checks on votes."""
    if seed and args.get("seed") is not None and not isinstance(args.get("seed"), str):
        return "seed must be a string"
    for key in ("options", "abstain_labels"):
        x = args.get(key)
        if x is not None and not (isinstance(x, list) and all(isinstance(o, str) for o in x)):
            return "%s must be a list of strings" % key
    return None


def abstain_set(args):
    """abstain_labels, trimmed and lower-cased, when it holds at least one entry; else the default words."""
    return set(norm(w) for w in (args.get("abstain_labels") or [])) or ABSTAIN_WORDS


def seed_material(votes):
    """Portable default seed: sorted lines voter TAB question TAB choice (same in every language)."""
    rows = sorted((vid, q, "" if c is None else c) for vid, v in votes.items() for q, c in v.items())
    return "\n".join("%s\t%s\t%s" % r for r in rows)


def measure(args):
    votes = args.get("votes")
    if not isinstance(votes, dict) or len(votes) < 2:
        return {"error": "votes needs two or more voters"}
    for vid, v in votes.items():
        if not isinstance(v, dict):
            return {"error": "each voter needs an object of question -> choice"}
        for q, c in v.items():
            if not (c is None or isinstance(c, str)):
                return {"error": "choices must be strings or null"}
            if any(ch in x for x in (vid, q, c or "") for ch in "\t\n"):
                return {"error": "ids and choices may not contain tabs or line breaks"}
    err = input_error(args)
    if err:
        return {"error": err}
    abst = abstain_set(args)
    qids = sorted(set(q for v in votes.values() if isinstance(v, dict) for q in v))
    if len(qids) < 2:
        return {"error": "effective voters needs two or more questions; with one question only the tally is meaningful"}
    labels = sorted(set(str(c) for v in votes.values() for c in v.values() if c is not None and norm(c) not in abst))
    extra = [str(o) for o in (args.get("options") or []) if norm(o) not in abst]
    unknown = [lb for lb in labels if extra and lb not in extra]
    if unknown:
        return {"error": "votes use choices that are not in options: " + ", ".join(unknown[:5])}
    labels = sorted(set(labels) | set(extra))
    if len(labels) < 1:
        return {"error": "every vote is an abstention"}
    lid = {lb: "c%d" % k for k, lb in enumerate(labels)}
    qmap = {q: "q%d" % k for k, q in enumerate(qids)}
    defn = {"options": [{"id": lid[lb], "label": lb} for lb in labels] + [{"id": "abstain", "label": "abstain", "abstain": True}],
            "items": [{"id": qmap[q], "text": q} for q in qids]}
    if len(labels) == 1:
        defn["options"].insert(0, {"id": "c_other", "label": "(other)"})
    voters = sorted(votes)
    vl = []
    for vid in voters:
        row = {}
        for q in qids:
            c = (votes[vid] or {}).get(q)
            row[qmap[q]] = "abstain" if c is None or norm(c) in abst else lid[str(c)]
        vl.append(row)
    seed = args.get("seed") or ("yoriai-mcp|" + ac.sha256_hex(seed_material(votes).encode("utf-8")))
    st = yc.panel_stats(vl, defn, seed, yc.MEASURE_V2)
    tl = yc.tally(vl, defn)
    back = {v: k for k, v in lid.items()}
    back["abstain"] = "abstain"
    back["split"] = "split"
    tally = {q: {"counts": {back[o]: c for o, c in tl[qmap[q]]["counts"].items() if c and o in back},
                 "outcome": back.get(tl[qmap[q]]["outcome"], tl[qmap[q]]["outcome"])} for q in qids}
    ev = float(st["effective_voters"])
    base = st["shuffle_baseline"]
    item = yc.item_baseline(vl, defn, seed)
    reading = ("No independent judgement: every voter abstained everywhere." if ev == 0 else
               "%s of %d voters' worth of independent judgement. If each voter kept its own mix of answers but answered "
               "without regard to the question, the number would be about %s (95%% range %s to %s). If each question kept "
               "its own answers but they were dealt out among the voters at random, it would be about %s (95%% range %s to %s); %s." % (
                   st["effective_voters"], len(voters), base["mean"], base["p2_5"], base["p97_5"], item["mean"], item["p2_5"], item["p97_5"],
                   "the voters fall into groups that agree with each other more than the questions alone explain" if ev < float(item["p2_5"]) else
                   "that is what the questions alone explain, so this does not show that the voters depend on each other"
                   if ev <= float(item["p97_5"]) else "the voters are more spread out than the questions alone explain"))
    out = {"voters": len(voters), "questions": len(qids), "effective_voters": st["effective_voters"],
            "mean_pairwise_agreement": st["mean_pairwise_agreement"], "shuffle_baseline": base, "item_baseline": item,
            "effective_voters_answered": ac.fmt(yc.effective_voters_answered(vl, defn)),
            "abstain_rate": ac.fmt(yc.abstain_rate(vl, defn)), "reading": reading,
            "tally": tally, "seed": seed, "measure_method": yc.MEASURE_V2, "method": "participation ratio N^2 / sum(S_ij^2) of the cosine similarity of centred one-hot vote vectors; abstentions are zero vectors",
            "tool": "YORIAI %s (株式会社八工門)" % VERSION}
    if args.get("gold") is not None:
        kinds = {q: tl[qmap[q]]["outcome"] if tl[qmap[q]]["outcome"] in ("abstain", "split") else "label" for q in qids}
        g = gold_block(votes, voters, qids, args.get("gold"), abst, tally, kinds)
        if "error" in g:
            return g
        out["gold"] = g
        out["joint_errors"] = joint_block(votes, voters, qids, args.get("gold"), abst, g)
    if args.get("reference") is not None:
        r = reference_block(args, votes, voters, qids, labels, lid, qmap, defn, vl, abst, seed)
        if "error" in r:
            return r
        out["reference"] = r
    return out


# Section 6c: the voters against a reference group, usually people, who answered the same questions.
PEOPLE_DRAWS = 500
DIFFICULTY_DRAWS = 2000
REFERENCE_MAX_COUNT = 1000000
REFERENCE_METHOD = ("people: virtual persons each draw every answer independently from the reference counts of the question; "
                    "effective voters of the first m persons of each draw, for m from 2 to the persons drawn; people_equivalent "
                    "is the m at which their mean reaches the voters' effective voters on the same questions, linear between whole "
                    "m. beyond_difficulty (with gold): the questions are put in strata by the share of the reference that "
                    "disagrees with gold (tenths), each voter's errors are shuffled within each stratum, and the error statistics "
                    "of the voters are compared with those draws; what the draws reach is what the difficulty for people "
                    "explains. human_support (with gold): for each wrong answer of a voter, the share of the reference that gave "
                    "that same answer")


def _whole_count(c):
    if isinstance(c, bool) or not isinstance(c, (int, float)):
        return None
    if isinstance(c, float) and not c.is_integer():
        return None
    c = int(c)
    return c if 0 <= c <= REFERENCE_MAX_COUNT else None


def _pct(sorted_vals, n):
    return sorted_vals[(25 * n) // 1000], sorted_vals[(975 * n) // 1000 - 1]


def _error_stats(E, k):
    """The error phi of 6a, all_wrong of 6b and the Kish number, for error rows E (one per voter, None = missing)."""
    phis = []
    for a in range(k):
        for b in range(a + 1, k):
            n11 = n10 = n01 = n00 = 0
            for x, y in zip(E[a], E[b]):
                if x is None or y is None:
                    continue
                if x and y:
                    n11 += 1
                elif x:
                    n10 += 1
                elif y:
                    n01 += 1
                else:
                    n00 += 1
            den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00)
            if den == 0:
                continue
            phis.append((n11 * n00 - n10 * n01) / math.sqrt(den))
    mphi = yc._lsum(phis) / len(phis) if phis else None
    wrong = 0
    for t in range(len(E[0]) if E else 0):
        col = [row[t] for row in E if row[t] is not None]
        if len(col) >= 2 and all(x == 1 for x in col):
            wrong += 1
    kish = k / (1 + (k - 1) * mphi) if mphi is not None and 1 + (k - 1) * mphi > 0 else None
    return mphi, wrong, kish


def _ranks(keys):
    """1-based ranks with ties averaged; keys are exact fractions (numerator, denominator), denominators above 0."""
    n = len(keys)
    order = sorted(range(n), key=lambda t: Fraction(keys[t][0], keys[t][1]))
    r = [0.0] * n
    a = 0
    while a < n:
        b = a
        while b + 1 < n and keys[order[b + 1]][0] * keys[order[a]][1] == keys[order[a]][0] * keys[order[b + 1]][1]:
            b += 1
        for t in range(a, b + 1):
            r[order[t]] = (a + b) / 2 + 1
        a = b + 1
    return r


def _rank_correlation(xs, ys):
    n = len(xs)
    if n < 2:
        return None
    rx, ry = _ranks(xs), _ranks(ys)
    mx, my = yc._lsum(rx) / n, yc._lsum(ry) / n
    cov = yc._lsum([(a - mx) * (b - my) for a, b in zip(rx, ry)])
    vx = yc._lsum([(a - mx) * (a - mx) for a in rx])
    vy = yc._lsum([(b - my) * (b - my) for b in ry])
    if vx == 0 or vy == 0:
        return None
    return cov / math.sqrt(vx * vy)


def reference_block(args, votes, voters, qids, labels, lid, qmap, defn, vl, abst, seed):
    ref = args.get("reference")
    if not isinstance(ref, dict):
        return {"error": "reference must be an object of question -> {label: count}"}
    qset = set(qids)
    unknown = sorted(q for q in ref if q not in qset)
    if unknown:
        return {"error": "reference names questions that have no votes: " + ", ".join(unknown[:5])}
    R = [q for q in qids if q in ref]
    for q in R:
        if not isinstance(ref[q], dict):
            return {"error": "each reference entry must be an object of label -> count"}
    order = (["(other)"] if len(labels) == 1 else []) + list(labels)
    allowed = set(order)
    bad = sorted(set(lb for q in R for lb in ref[q] if lb not in allowed))
    if bad:
        return {"error": "reference uses labels that are neither votes nor options: " + ", ".join(bad[:5])}
    refc, tot = {}, {}
    for q in R:
        refc[q] = {}
        for lb in sorted(ref[q]):
            c = _whole_count(ref[q][lb])
            if c is None:
                return {"error": "reference counts must be whole numbers from 0 to %d" % REFERENCE_MAX_COUNT}
            refc[q][lb] = c
        tot[q] = sum(refc[q].values())
        if tot[q] == 0:
            return {"error": "every question in reference needs at least one count: " + q}
    if len(R) < 2:
        return {"error": "reference needs two or more questions"}
    idof = {lb: ("c_other" if lb == "(other)" else lid[lb]) for lb in order}
    defn_r = {"options": defn["options"], "items": [{"id": qmap[q], "text": q} for q in R]}
    ev_ai = yc.effective_voters([{qmap[q]: row[qmap[q]] for q in R} for row in vl], defn_r, yc.MEASURE_V2)

    k = len(voters)
    persons = max(k, min(30, max(10, 2 * k)))
    rng = yc.CtrRng(seed + "|people")
    per_m = [[] for _ in range(persons + 1)]
    for _ in range(PEOPLE_DRAWS):
        vecs = []
        for _p in range(persons):
            row = {}
            for q in R:
                r = rng.below(tot[q])
                cum = 0
                for lb in order:
                    cum += refc[q].get(lb, 0)
                    if r < cum:
                        row[qmap[q]] = idof[lb]
                        break
            vecs.append(yc.vote_vector(row, defn_r))
        norms = [math.sqrt(yc._lsum([x * x for x in v])) for v in vecs]
        C = [[0.0] * persons for _ in range(persons)]
        for i in range(persons):
            for j in range(i, persons):
                c = yc._lsum([a * b for a, b in zip(vecs[i], vecs[j])]) / (norms[i] * norms[j])
                C[i][j] = c
                C[j][i] = c
        for m in range(2, persons + 1):
            s = 0.0
            for i in range(m):
                for j in range(m):
                    s = s + C[i][j] * C[i][j]
            per_m[m].append((m * m) / s)
    means = {1: 1.0}
    for m in range(2, persons + 1):
        per_m[m].sort()
        means[m] = yc._lsum(per_m[m]) / PEOPLE_DRAWS
    lo, hi = _pct(per_m[k], PEOPLE_DRAWS)
    eq, above = None, False
    if ev_ai > 0:
        if ev_ai <= 1.0:
            eq = 1.0
        else:
            for m in range(2, persons + 1):
                if means[m] >= ev_ai:
                    eq = (m - 1) + (ev_ai - means[m - 1]) / (means[m] - means[m - 1])
                    break
            above = eq is None
    if ev_ai == 0:
        reading = "Every voter abstained on the questions with a reference."
    elif above:
        reading = "The %d voters hold more independent judgement (%s) than %d persons drawn from the reference (%s)." % (
            k, ac.fmt(ev_ai), persons, ac.fmt(means[persons]))
    else:
        reading = ("The %d voters hold as much independent judgement as about %s persons drawn from the reference. %d such "
                   "persons would hold %s (95%% range %s to %s); the voters hold %s on the same questions." % (
                       k, ac.fmt(eq), k, ac.fmt(means[k]), ac.fmt(lo), ac.fmt(hi), ac.fmt(ev_ai)))
    out = {"questions": len(R), "people_per_question": {"min": min(tot.values()), "max": max(tot.values())},
           "effective_voters": ac.fmt(ev_ai),
           "people": {"persons": persons, "draws": PEOPLE_DRAWS,
                      "same_size": {"persons": k, "mean": ac.fmt(means[k]), "p2_5": ac.fmt(lo), "p97_5": ac.fmt(hi)},
                      "curve": [{"persons": m, "mean": ac.fmt(means[m])} for m in range(2, persons + 1)],
                      "people_equivalent": ac.fmt(eq) if eq is not None else None, "above_all_persons": above,
                      "reading": reading},
           "method": REFERENCE_METHOD}

    gold = args.get("gold")
    if gold is None:
        return out
    GR = [q for q in R if isinstance(gold.get(q), str) and norm(gold[q]) not in abst]

    def answer(vid, q):
        c = (votes[vid] or {}).get(q)
        if c is None or norm(c) in abst:
            return None
        return str(c)

    A = [[answer(v, q) for q in GR] for v in voters]
    E = [[None if a is None else (0 if a == gold[q] else 1) for a, q in zip(row, GR)] for row in A]

    shares, bands = [], [0, 0, 0]
    for vrow, erow in zip(A, E):
        for t, q in enumerate(GR):
            if erow[t] == 1:
                c = refc[q].get(vrow[t], 0)
                shares.append(c / tot[q])
                bands[0 if 10 * c < tot[q] else 1 if 10 * c < 3 * tot[q] else 2] += 1
    lock = lock_alien = 0
    for t, q in enumerate(GR):
        col = [(A[v][t], E[v][t]) for v in range(k) if E[v][t] is not None]
        if len(col) >= 2 and all(e == 1 for _, e in col) and len(set(a for a, _ in col)) == 1:
            lock += 1
            if 10 * refc[q].get(col[0][0], 0) < tot[q]:
                lock_alien += 1
    out["human_support"] = {"errors": len(shares), "mean_share": ac.fmt(yc._lsum(shares) / len(shares)) if shares else None,
                            "share_under_0_1": bands[0], "share_0_1_to_0_3": bands[1], "share_0_3_or_more": bands[2],
                            "lockstep_questions": lock, "lockstep_share_under_0_1": lock_alien}
    if len(GR) < 2:
        out["beyond_difficulty"] = None
        return out

    stratum = [min(9, (10 * (tot[q] - refc[q].get(gold[q], 0))) // tot[q]) for q in GR]
    strata = sorted(set(stratum))
    pos = [[[t for t in range(len(GR)) if stratum[t] == s and E[v][t] is not None] for s in strata] for v in range(k)]
    obs_phi, obs_wrong, obs_kish = _error_stats(E, k)
    rng = yc.CtrRng(seed + "|difficulty")
    phis, wrongs, kishes = [], [], []
    for _ in range(DIFFICULTY_DRAWS):
        F = []
        for v in range(k):
            row = list(E[v])
            for p in pos[v]:
                vals = yc._shuffle_v2(rng, [E[v][t] for t in p])
                for t, x in zip(p, vals):
                    row[t] = x
            F.append(row)
        mphi, wrong, kish = _error_stats(F, k)
        if mphi is not None:
            phis.append(mphi)
        wrongs.append(wrong)
        if kish is not None:
            kishes.append(kish)
    phis.sort()
    wrongs.sort()
    kishes.sort()

    def dist(vals, obs, upper, as_int=False):
        """upper: a larger value means the voters are wrong together more (phi, all_wrong); else a smaller one does (Kish)."""
        n = len(vals)
        shown = obs if as_int else (ac.fmt(obs) if obs is not None else None)
        if n == 0:
            return {"observed": shown, "mean": None, "p2_5": None, "p97_5": None, "as_extreme": None, "draws_with_value": 0}
        lo, hi = _pct(vals, n)
        ext = None
        if obs is not None:
            ext = sum(1 for x in vals if x >= obs) if upper else sum(1 for x in vals if x <= obs)
        return {"observed": shown, "mean": ac.fmt(yc._lsum(vals) / n), "p2_5": lo if as_int else ac.fmt(lo),
                "p97_5": hi if as_int else ac.fmt(hi), "as_extreme": ext, "draws_with_value": n}

    xs, ys = [], []
    for t, q in enumerate(GR):
        col = [E[v][t] for v in range(k) if E[v][t] is not None]
        if col:
            xs.append((tot[q] - refc[q].get(gold[q], 0), tot[q]))
            ys.append((sum(col), len(col)))
    rho = _rank_correlation(xs, ys)
    out["beyond_difficulty"] = {
        "questions": len(GR), "draws": DIFFICULTY_DRAWS,
        "strata": [{"from": ac.fmt(s / 10), "to": ac.fmt((s + 1) / 10), "questions": stratum.count(s)} for s in strata],
        "mean_error_phi": dist(phis, obs_phi, True), "all_wrong": dist(wrongs, obs_wrong, True, as_int=True),
        "kish_effective_voters": dist(kishes, obs_kish, False),
        "rank_correlation": ac.fmt(rho) if rho is not None else None}
    return out


JOINT_METHOD = ("questions: questions in gold that two or more voters answered; all_wrong: those on which every voter who answered "
                "is wrong. pairs_possible: voter pairs that answered at least one question in gold in common; pairs_used: those whose "
                "error phi is defined, as in gold. A pair drops out of the phi when one of the two is right on every shared question "
                "or wrong on every one, so when pairs_used is below pairs_possible, or kish_above_voters is true, the error "
                "correlation rests on few cases: read all_wrong and the accuracies first")


def joint_block(votes, voters, qids, gold, abst, g):
    """Section 6b: how often the voters are wrong together, which the error correlation cannot show when a voter is right,
    or wrong, on every question it shares with another. The errors are exactly those of gold_block."""
    G = [q for q in qids if isinstance(gold.get(q), str) and norm(gold[q]) not in abst]

    def err(vid, q):
        c = (votes[vid] or {}).get(q)
        if c is None or norm(c) in abst:
            return None
        return 0 if str(c) == gold[q] else 1

    E = [[err(v, q) for q in G] for v in voters]
    two = wrong = 0
    for t in range(len(G)):
        col = [row[t] for row in E if row[t] is not None]
        if len(col) >= 2:
            two += 1
            if all(x == 1 for x in col):
                wrong += 1
    pairs = 0
    for a in range(len(voters)):
        for b in range(a + 1, len(voters)):
            if any(x is not None and y is not None for x, y in zip(E[a], E[b])):
                pairs += 1
    ks = g.get("kish_effective_voters")
    return {"questions": two, "all_wrong": wrong, "all_wrong_share": ac.fmt(wrong / two) if two else None,
            "pairs_possible": pairs, "pairs_used": g["pairs_used"], "kish_above_voters": ks is not None and float(ks) > len(voters),
            "method": JOINT_METHOD}


def gold_block(votes, voters, qids, gold, abst, tally, kinds=None):
    """With known correct answers: per-voter accuracy, majority accuracy, and the Kish effective number of voters
    from the phi correlation of their error vectors. The label-free numbers above are not changed by gold. kinds tells,
    per question, whether the tally named a winning label ("label"), a "split" or "abstain"; a real label spelled split or
    abstain makes the outcome text alone ambiguous. Without kinds, the outcome text decides (callers whose labels are fixed)."""
    if not isinstance(gold, dict):
        return {"error": "gold must be an object of question -> correct choice"}
    for q, g in gold.items():
        if not (g is None or isinstance(g, str)):
            return {"error": "gold choices must be strings or null"}
    qset = set(qids)
    unknown = sorted(q for q in gold if q not in qset)
    if unknown:
        return {"error": "gold names questions that have no votes: " + ", ".join(unknown[:5])}
    G = [q for q in qids if isinstance(gold.get(q), str) and norm(gold[q]) not in abst]
    if not G:
        return {"error": "gold has no usable answer"}

    def err(vid, q):
        c = (votes[vid] or {}).get(q)
        if c is None or norm(c) in abst:
            return None
        return 0 if str(c) == gold[q] else 1

    E = [[err(v, q) for q in G] for v in voters]
    acc, accvals = {}, []
    for v, row in zip(voters, E):
        ans = [x for x in row if x is not None]
        if ans:
            a = sum(1 for x in ans if x == 0) / len(ans)
            acc[v] = ac.fmt(a)
            accvals.append(a)
        else:
            acc[v] = None
    phis = []
    for a in range(len(voters)):
        for b in range(a + 1, len(voters)):
            n11 = n10 = n01 = n00 = 0
            for x, y in zip(E[a], E[b]):
                if x is None or y is None:
                    continue
                if x and y:
                    n11 += 1
                elif x:
                    n10 += 1
                elif y:
                    n01 += 1
                else:
                    n00 += 1
            den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00)
            if den == 0:
                continue
            phis.append((n11 * n00 - n10 * n01) / math.sqrt(den))
    k = len(voters)
    mphi = yc._lsum(phis) / len(phis) if phis else None
    kish = None
    if mphi is not None and 1 + (k - 1) * mphi > 0:
        kish = k / (1 + (k - 1) * mphi)
    def kind(q):
        if kinds is not None:
            return kinds[q]
        o = tally[q]["outcome"]
        return o if o in ("abstain", "split") else "label"
    maj_ok = sum(1 for q in G if kind(q) == "label" and tally[q]["outcome"] == gold[q])
    return {"questions": len(G), "accuracy": acc, "best_single_accuracy": ac.fmt(max(accvals)) if accvals else None,
            "majority_accuracy": ac.fmt(maj_ok / len(G)), "split_questions": sum(1 for q in G if kind(q) == "split"),
            "mean_error_phi": ac.fmt(mphi) if mphi is not None else None, "pairs_used": len(phis),
            "kish_effective_voters": ac.fmt(kish) if kish is not None else None,
            "method": "Kish effective number k / (1 + (k - 1) * mean phi) of the pairwise phi correlations of binary error vectors against the gold answers; abstentions are left out"}


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "-"
    data = json.load(sys.stdin if src == "-" else open(src, encoding="utf-8"))
    out = measure(data)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    sys.exit(1 if "error" in out else 0)
