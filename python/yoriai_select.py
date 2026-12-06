"""YORIAI select (yoriai-select-v1): which judges to keep?

  python3 yoriai_select.py votes.json      votes.json = {"votes": {voter: {question: choice}}, "gold": {question: correct choice},
                                                         "options"?: [...], "abstain_labels"?: [...]}
  echo '{"votes": {...}, "gold": {...}}' | python3 yoriai_select.py -

For every panel size it lists the sub-panel whose majority is right most often, what removing each voter changes,
and whether a sub-panel chosen on half of the questions keeps its accuracy on the other half. SELECT.md fixes every
digit. The same function answers POST https://yoriai-ai.com/select and the MCP tool select_panel.
Standard library only. Python 3.9 or later. Apache-2.0, Yakumo Co., Ltd.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import afterai_core as ac  # noqa: E402
import yoriai_core as yc  # noqa: E402
import yoriai_measure as ym  # noqa: E402

SELECT_V1 = "yoriai-select-v1"
SELECT_VERSION = "0.17.0"  # the YORIAI release that added select; the measurement itself is still yoriai_measure.VERSION
MAX_VOTERS = 12
POP = [bin(i).count("1") for i in range(1 << MAX_VOTERS)]
METHOD = ("every non-empty sub-panel of the voters is scored on the questions with known answers: questions its majority "
          "gets right (the tally of yoriai-measure-v2 section 6 over its votes alone), questions every one of its voters "
          "gets wrong, and the Kish number of its correlated errors; panels of one size are ordered by right answers, then "
          "fewer all-wrong questions, then a higher Kish number, then their voters' names. held_out chooses on the questions "
          "at even positions and counts on the others, and the other way round")


def _parse(args):
    """The checks of yoriai-measure-v2 sections 1 and 6a, in the same order and with the same texts, plus select's own."""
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
    err = ym.input_error(args, seed=False)  # seed is not used here, so it is not checked
    if err:
        return {"error": err}
    if len(votes) > MAX_VOTERS:
        return {"error": "select works with up to %d voters" % MAX_VOTERS}
    abst = ym.abstain_set(args)
    qids = sorted(set(q for v in votes.values() for q in v))
    if len(qids) < 2:
        return {"error": "effective voters needs two or more questions; with one question only the tally is meaningful"}
    labels = sorted(set(str(c) for v in votes.values() for c in v.values() if c is not None and ym.norm(c) not in abst))
    extra = [str(o) for o in (args.get("options") or []) if ym.norm(o) not in abst]
    unknown = [lb for lb in labels if extra and lb not in extra]
    if unknown:
        return {"error": "votes use choices that are not in options: " + ", ".join(unknown[:5])}
    labels = sorted(set(labels) | set(extra))
    if len(labels) < 1:
        return {"error": "every vote is an abstention"}
    gold = args.get("gold")
    if gold is None:
        return {"error": "select needs gold: the correct choice for some of the questions"}
    if not isinstance(gold, dict):
        return {"error": "gold must be an object of question -> correct choice"}
    for g in gold.values():
        if not (g is None or isinstance(g, str)):
            return {"error": "gold choices must be strings or null"}
    qset = set(qids)
    unknown = sorted(q for q in gold if q not in qset)
    if unknown:
        return {"error": "gold names questions that have no votes: " + ", ".join(unknown[:5])}
    G = [q for q in qids if isinstance(gold.get(q), str) and ym.norm(gold[q]) not in abst]
    if not G:
        return {"error": "gold has no usable answer"}
    return {"votes": votes, "abst": abst, "qids": qids, "labels": labels, "gold": gold, "G": G}


def _phi(n11, n10, n01, n00):
    den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00)
    return None if den == 0 else (n11 * n00 - n10 * n01) / math.sqrt(den)


def select(args):
    p = _parse(args)
    if "error" in p:
        return p
    votes, abst, qids, labels, gold, G = p["votes"], p["abst"], p["qids"], p["labels"], p["gold"], p["G"]
    voters = sorted(votes)
    n = len(voters)
    full = (1 << n) - 1

    def choice(vid, q):
        c = votes[vid].get(q)
        return None if c is None or ym.norm(c) in abst else str(c)

    # Per question of G: which voters chose each label, which abstained, and which were wrong.
    qinfo = []
    for q in G:
        bylabel, ab, wrong = {}, 0, 0
        for i, vid in enumerate(voters):
            c = choice(vid, q)
            if c is None:
                ab |= 1 << i
            else:
                bylabel[c] = bylabel.get(c, 0) | (1 << i)
                if c != gold[q]:
                    wrong |= 1 << i
        qinfo.append((sorted(bylabel.items()), ab, wrong, gold[q]))
    half = [t % 2 for t in range(len(G))]  # 0 = A (even positions), 1 = B

    # Pair counts per half: n11, n10, n01, n00 over the questions where neither voter abstained.
    cnt = {}
    for a in range(n):
        for b in range(a + 1, n):
            c = [[0, 0, 0, 0], [0, 0, 0, 0]]
            for t, (_, ab, wrong, _) in enumerate(qinfo):
                if (ab >> a) & 1 or (ab >> b) & 1:
                    continue
                x, y = (wrong >> a) & 1, (wrong >> b) & 1
                c[half[t]][0 if x and y else 1 if x else 2 if y else 3] += 1
            cnt[(a, b)] = c
    phi = {}
    for key, c in cnt.items():
        A, B = c
        phi[key] = (_phi(*A), _phi(*B), _phi(*(A[j] + B[j] for j in range(4))))

    def kish(mask, w):
        """mean error phi, pairs used and Kish number over half w (0 = A, 1 = B, 2 = all of G)."""
        idx = [i for i in range(n) if (mask >> i) & 1]
        phis = []
        for x in range(len(idx)):
            for y in range(x + 1, len(idx)):
                v = phi[(idx[x], idx[y])][w]
                if v is not None:
                    phis.append(v)
        k = len(idx)
        mphi = yc._lsum(phis) / len(phis) if phis else None
        ks = k / (1 + (k - 1) * mphi) if mphi is not None and 1 + (k - 1) * mphi > 0 else None
        return mphi, len(phis), ks

    # Every panel: right answers, splits and all-wrong questions, per half.
    stats = {}
    for mask in range(1, full + 1):
        right, split, allw = [0, 0], [0, 0], [0, 0]
        for t, (bylabel, ab, wrong, g) in enumerate(qinfo):
            top, leaders = 0, []
            for lb, m in bylabel:
                c = POP[m & mask]
                if c > top:
                    top, leaders = c, [lb]
                elif c == top and c > 0:
                    leaders.append(lb)
            na = POP[ab & mask]
            h = half[t]
            if not leaders or na > top:
                pass
            elif len(leaders) > 1 or na == top:
                split[h] += 1
            elif leaders[0] == g:
                right[h] += 1
            present = mask & ~ab
            if POP[present] >= 2 and present & ~wrong == 0:
                allw[h] += 1
        stats[mask] = (right, split, allw)

    def names(mask):
        return [voters[i] for i in range(n) if (mask >> i) & 1]

    def order_key(mask, w):
        right, _, allw = stats[mask]
        r = right[0] + right[1] if w == 2 else right[w]
        a = allw[0] + allw[1] if w == 2 else allw[w]
        ks = kish(mask, w)[2]
        return (-r, a, (0, -ks) if ks is not None else (1, 0.0), names(mask)), (r, a, ks)

    # Effective voters (yoriai-measure-v2 section 3) of any panel, on the real labels of the whole input.
    lid = {lb: "c%d" % k for k, lb in enumerate(labels)}
    real = ["c_other"] + [lid[lb] for lb in labels] if len(labels) == 1 else [lid[lb] for lb in labels]
    kk = len(real)
    vecs = []
    for vid in voters:
        vec = []
        for q in qids:
            c = choice(vid, q)
            if c is None or kk < 2:
                vec.extend([0.0] * kk)
            else:
                vec.extend([(1.0 - 1.0 / kk) if o == lid[c] else (-1.0 / kk) for o in real])
        vecs.append(vec)
    nz = [any(x != 0 for x in v) for v in vecs]
    norms = [math.sqrt(yc._lsum([x * x for x in v])) for v in vecs]
    cos = {}

    def ev(mask):
        idx = [i for i in range(n) if (mask >> i) & 1 and nz[i]]
        if not idx:
            return 0.0
        tot = 0.0
        for i in idx:
            for j in idx:
                if (i, j) not in cos:
                    cos[(i, j)] = yc._lsum([a * b for a, b in zip(vecs[i], vecs[j])]) / (norms[i] * norms[j])
                c = cos[(i, j)]
                tot = tot + c * c
        return (len(idx) * len(idx)) / tot

    def numbers(mask):
        right, split, allw = stats[mask]
        mphi, used, ks = kish(mask, 2)
        r = right[0] + right[1]
        return {"voters": names(mask), "right": r, "majority_accuracy": ac.fmt(r / len(G)), "split_questions": split[0] + split[1],
                "all_wrong": allw[0] + allw[1], "mean_error_phi": ac.fmt(mphi) if mphi is not None else None, "pairs_used": used,
                "kish_effective_voters": ac.fmt(ks) if ks is not None else None, "effective_voters": ac.fmt(ev(mask))}

    whole = numbers(full)
    without = []
    for i, vid in enumerate(voters):
        m = numbers(full & ~(1 << i))
        without.append(dict({"without": vid}, **m, right_change=m["right"] - whole["right"]))
    by_size = {k: [] for k in range(1, n + 1)}
    for mask in range(1, full + 1):
        by_size[POP[mask]].append(mask)
    best = []
    for k in range(1, n + 1):
        keyed = sorted((order_key(m, 2), m) for m in by_size[k])
        (_, top), m0 = keyed[0]
        tied = sum(1 for (_, s), _ in keyed if s == top)
        best.append(dict({"size": k}, **numbers(m0), tied=tied))
    held, smallest = None, None
    if len(G) >= 4:
        rows = []
        for k in range(1, n + 1):
            ca = min((order_key(m, 0)[0], m) for m in by_size[k])[1]
            cb = min((order_key(m, 1)[0], m) for m in by_size[k])[1]
            rb, ra = stats[ca][0][1], stats[cb][0][0]
            rows.append({"size": k, "chosen_on_a": names(ca), "right_on_b": rb, "chosen_on_b": names(cb), "right_on_a": ra,
                         "held_out_right": ra + rb, "held_out_accuracy": ac.fmt((ra + rb) / len(G))})
            if smallest is None and ra + rb >= whole["right"]:
                smallest = k
        held = {"a": (len(G) + 1) // 2, "b": len(G) // 2, "whole_right": whole["right"], "by_size": rows}
    one = best[0]
    reading = ("The whole panel of %d voters is right by majority on %d of %d questions with known answers; the best single "
               "voter (%s) is right on %d." % (n, whole["right"], len(G), ", ".join(one["voters"]), one["right"]))
    if held is not None:
        row = held["by_size"][smallest - 1]
        reading += (" Chosen on half of these questions and counted on the other half, the smallest panel that matches the whole "
                    "panel has %d voter%s (right on %d of %d)." % (smallest, "" if smallest == 1 else "s", row["held_out_right"], len(G)))
    reading += " Every number here is measured on the questions given; check a chosen panel on new questions before relying on it."
    return {"voters": n, "questions": len(qids), "gold_questions": len(G), "panels": full, "whole": whole, "without_one": without,
            "best_by_size": best, "held_out": held, "smallest_size_matching_whole": smallest, "reading": reading,
            "select_method": SELECT_V1, "method": METHOD, "tool": "YORIAI %s (株式会社八工門)" % SELECT_VERSION}


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "-"
    data = json.load(sys.stdin if src == "-" else open(src, encoding="utf-8"))
    out = select(data)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    sys.exit(1 if "error" in out else 0)
