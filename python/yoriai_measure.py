"""YORIAI measure (yoriai-measure-v2): how many independent judgements does a panel of voters really hold?

  python3 yoriai_measure.py votes.json           votes.json = {"votes": {voter: {question: choice}}, "options"?: [...], "abstain_labels"?: [...], "seed"?: "..."}
  echo '{"votes": {...}}' | python3 yoriai_measure.py -

The same function answers POST https://yoriai-ai.com/measure and the MCP tool measure_effective_voters.
Standard library only. Python 3.9 or later. Apache-2.0, Yakumo Co., Ltd.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import afterai_core as ac  # noqa: E402
import yoriai_core as yc  # noqa: E402

VERSION = "0.7.1"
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
    reading = ("No independent judgement: every voter abstained everywhere." if ev == 0 else
               "%s of %d voters are independent. The shuffle baseline is %s (95%% range %s to %s); %s." % (
                   st["effective_voters"], len(voters), base["mean"], base["p2_5"], base["p97_5"],
                   "the voters move together far more than chance" if ev < float(base["p2_5"]) else
                   "within what unrelated voters would show" if ev <= float(base["p97_5"]) else "more spread than chance"))
    return {"voters": len(voters), "questions": len(qids), "effective_voters": st["effective_voters"],
            "mean_pairwise_agreement": st["mean_pairwise_agreement"], "shuffle_baseline": base, "reading": reading,
            "tally": tally, "seed": seed, "measure_method": yc.MEASURE_V2, "method": "participation ratio N^2 / sum(S_ij^2) of the cosine similarity of centred one-hot vote vectors; abstentions are zero vectors",
            "tool": "YORIAI %s (株式会社八工門)" % VERSION}


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "-"
    data = json.load(sys.stdin if src == "-" else open(src, encoding="utf-8"))
    out = measure(data)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    sys.exit(1 if "error" in out else 0)
