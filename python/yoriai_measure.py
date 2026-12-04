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

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import afterai_core as ac  # noqa: E402
import yoriai_core as yc  # noqa: E402

VERSION = "0.12.0"
ABSTAIN_WORDS = {"", "abstain", "unknown", "判断できない", "棄権", "わからない", "分からない", "n/a", "none"}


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
    abst = set(w.lower() for w in (args.get("abstain_labels") or [])) or ABSTAIN_WORDS
    qids = sorted(set(q for v in votes.values() if isinstance(v, dict) for q in v))
    if len(qids) < 2:
        return {"error": "effective voters needs two or more questions; with one question only the tally is meaningful"}
    labels = sorted(set(str(c) for v in votes.values() for c in v.values() if c is not None and str(c).strip().lower() not in abst))
    extra = [str(o) for o in (args.get("options") or []) if str(o).strip().lower() not in abst]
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
            row[qmap[q]] = "abstain" if c is None or str(c).strip().lower() in abst else lid[str(c)]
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
        g = gold_block(votes, voters, qids, args.get("gold"), abst, tally)
        if "error" in g:
            return g
        out["gold"] = g
        out["joint_errors"] = joint_block(votes, voters, qids, args.get("gold"), abst, g)
    return out


JOINT_METHOD = ("questions: questions in gold that two or more voters answered; all_wrong: those on which every voter who answered "
                "is wrong. pairs_possible: voter pairs that answered at least one question in gold in common; pairs_used: those whose "
                "error phi is defined, as in gold. A pair drops out of the phi when one of the two is right on every shared question "
                "or wrong on every one, so when pairs_used is below pairs_possible, or kish_above_voters is true, the error "
                "correlation rests on few cases: read all_wrong and the accuracies first")


def joint_block(votes, voters, qids, gold, abst, g):
    """Section 6b: how often the voters are wrong together, which the error correlation cannot show when a voter is right,
    or wrong, on every question it shares with another. The errors are exactly those of gold_block."""
    G = [q for q in qids if isinstance(gold.get(q), str) and gold[q].strip().lower() not in abst]

    def err(vid, q):
        c = (votes[vid] or {}).get(q)
        if c is None or str(c).strip().lower() in abst:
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


def gold_block(votes, voters, qids, gold, abst, tally):
    """With known correct answers: per-voter accuracy, majority accuracy, and the Kish effective number of voters
    from the phi correlation of their error vectors. The label-free numbers above are not changed by gold."""
    if not isinstance(gold, dict):
        return {"error": "gold must be an object of question -> correct choice"}
    for q, g in gold.items():
        if not (g is None or isinstance(g, str)):
            return {"error": "gold choices must be strings or null"}
    qset = set(qids)
    unknown = sorted(q for q in gold if q not in qset)
    if unknown:
        return {"error": "gold names questions that have no votes: " + ", ".join(unknown[:5])}
    G = [q for q in qids if isinstance(gold.get(q), str) and gold[q].strip().lower() not in abst]
    if not G:
        return {"error": "gold has no usable answer"}

    def err(vid, q):
        c = (votes[vid] or {}).get(q)
        if c is None or str(c).strip().lower() in abst:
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
    maj_ok = sum(1 for q in G if tally[q]["outcome"] == gold[q])
    return {"questions": len(G), "accuracy": acc, "best_single_accuracy": ac.fmt(max(accvals)) if accvals else None,
            "majority_accuracy": ac.fmt(maj_ok / len(G)), "split_questions": sum(1 for q in G if tally[q]["outcome"] == "split"),
            "mean_error_phi": ac.fmt(mphi) if mphi is not None else None, "pairs_used": len(phis),
            "kish_effective_voters": ac.fmt(kish) if kish is not None else None,
            "method": "Kish effective number k / (1 + (k - 1) * mean phi) of the pairwise phi correlations of binary error vectors against the gold answers; abstentions are left out"}


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "-"
    data = json.load(sys.stdin if src == "-" else open(src, encoding="utf-8"))
    out = measure(data)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    sys.exit(1 if "error" in out else 0)
