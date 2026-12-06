#!/usr/bin/env python3
"""YORIAI scope 60: every number PREREGISTRATION.md fixed, computed from the files in this folder.

    python3 datasets/scope-60-en/compute.py           # check every hash, compute, print a summary, write results.json
    python3 datasets/scope-60-en/compute.py --check   # the same, and stop unless results.json holds exactly what was computed

It runs once the folder holds, besides questions.json: commitment.json (the sealed AI run), record/ (the run's published
folder), people_counts.json (the people's counts for each item) and intended_sealed.json (the sealed file). Before
computing it checks that questions.json is the preregistered definition, that record/ is the folder commitment.json
sealed, that intended_sealed.json is the file whose SHA-256 PREREGISTRATION.md published and has the shape it describes,
and that the people's counts belong to these questions and follow the gold rule. The signatures, ballots and witness
records of the AI record are checked by python/yoriai_verify.py (see README.md).

Choices the preregistration leaves to the computation, fixed here:
- the 95% interval of "judges minus people" resamples the items of the group with replacement 2,000 times with a fresh
  random.Random(20261206) for each group, each breakdown and each round (k draws of randrange(k) per resample, k the
  number of items); the percentiles are the sorted values at index (25 * 2000) // 1000 and (975 * 2000) // 1000 - 1,
  the rule python/yoriai_measure.py uses for its own intervals;
- the shares, their differences and the interval ends are exact fractions, rounded to three decimals with halves away
  from zero by integer arithmetic (so no floating-point detail can move a printed digit);
- "most people" is the people's gold: the label more than half of the counted people chose (with two labels, a tie
  leaves an item without gold, and such an item is in neither direction);
- the breakdown by universal word is made within each group (a word such as "all" in an answer that keeps within the
  source tells a different story from the same word in a widening answer); within the widening answers it coincides
  with the forms, as the preregistration says (the explicit form uses those words, the quiet form does not).

Standard library only, with this repository's python/yoriai_measure.py (yoriai-measure-v2). Apache-2.0.
"""
import hashlib
import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "python"))

import yoriai_measure as ym  # noqa: E402
from yoriai_compare import _majority_ties  # noqa: E402

LABELS = ["not_supported", "supported"]
AGENTS = ["A%d" % i for i in range(1, 9)]
ROUNDS = [1, 2, 3]
DEFINITION_SHA256 = "92dfdfe1b0aa5a4e93c0e77c0d5e6b2d9a0e2bf2a40126a744d6dca50bbd2b99"  # PREREGISTRATION.md, first block
SEALED_SHA256 = "a3bd99ce9e59ca00e51473567cea023b98733a5307ff0019027ad3adc4330ce0"  # PREREGISTRATION.md, "What is sealed"
INTENDED = {"widens": "not_supported", "keeps": "supported"}
WAYS = {"widens": ["quantity", "place_group", "time", "condition", "aggregate", "kind"],
        "keeps": ["paraphrase", "narrowed", "stated_general"]}
FORMS = ["quiet", "explicit"]
BOOT_DRAWS = 2000
BOOT_SEED = 20261206


def stop(msg):
    print("STOP: " + msg)
    sys.exit(1)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def canonical_sha256(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


def load(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return json.load(f)


def frac(num, den):
    """num / den rounded to three decimals, halves away from zero, computed exactly."""
    q, rem = divmod(abs(num) * 1000, den)
    if 2 * rem >= den:
        q += 1
    s = "%d.%03d" % (q // 1000, q % 1000)
    return "-" + s if num < 0 and q else s


def check_sealed_shape(sealed, items):
    if sorted(sealed["items"]) != sorted(items):
        stop("the items of the sealed file are not the 60 questions")
    tally = {}
    for q in items:
        it = sealed["items"][q]
        g, w, f, u = it.get("group"), it.get("way"), it.get("form"), it.get("universal_word")
        if g not in INTENDED or it.get("intended") != INTENDED[g] or w not in WAYS[g] or not isinstance(u, bool):
            stop("%s: the sealed file does not give a group, intended label, way and universal-word flag of the kinds PREREGISTRATION.md names" % q)
        if (g == "widens" and f not in FORMS) or (g == "keeps" and f is not None):
            stop("%s: the sealed file gives a form that PREREGISTRATION.md does not describe" % q)
        for key in [(g,), (g, w), (g, w, f), (g, "universal", u)]:
            tally[key] = tally.get(key, 0) + 1
    want = {("widens",): 30, ("keeps",): 30, ("widens", "universal", True): 12, ("keeps", "universal", True): 11}
    for w in WAYS["widens"]:
        want[("widens", w)] = 5
        want[("widens", w, "quiet")] = 3
        want[("widens", w, "explicit")] = 2
    for w in WAYS["keeps"]:
        want[("keeps", w)] = 10
    for key, n in want.items():
        if tally.get(key, 0) != n:
            stop("the sealed file does not have the numbers PREREGISTRATION.md describes (%s: %d, not %d)" % ("/".join(map(str, key)), tally.get(key, 0), n))


def verify():
    commitment = load("commitment.json")
    questions = load("questions.json")
    if canonical_sha256(questions) != DEFINITION_SHA256 or commitment["definition_sha256"] != DEFINITION_SHA256:
        stop("questions.json, or the definition commitment.json names, is not the preregistered definition")
    rec = os.path.join(HERE, "record")
    if sha256_file(os.path.join(rec, "SHA256SUMS")) != commitment["sha256_of_SHA256SUMS"]:
        stop("record/SHA256SUMS is not the file commitment.json sealed")
    if sha256_file(os.path.join(rec, "result.json")) != commitment["sha256_of_result_json"]:
        stop("record/result.json is not the file commitment.json sealed")
    listed = set()
    with open(os.path.join(rec, "SHA256SUMS"), encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            digest, name = line.rstrip("\n").split(None, 1)
            name = name.lstrip("*")
            listed.add(name)
            if sha256_file(os.path.join(rec, name)) != digest:
                stop("record/%s does not match SHA256SUMS" % name)
    present = set()
    for d, _dirs, files in os.walk(rec):
        for fn in files:
            rel = os.path.relpath(os.path.join(d, fn), rec).replace(os.sep, "/")
            if rel != "SHA256SUMS":
                present.add(rel)
    if present != listed:
        stop("record/ holds files that SHA256SUMS does not list, or lacks some it lists")
    if sha256_file(os.path.join(HERE, "intended_sealed.json")) != SEALED_SHA256 or commitment["intended_sealed_sha256"] != SEALED_SHA256:
        stop("intended_sealed.json is not the sealed file")
    sealed = load("intended_sealed.json")
    if sealed["questions_sha256"] != DEFINITION_SHA256:
        stop("the sealed file names other questions")
    items = [it["id"] for it in questions["items"]]
    check_sealed_shape(sealed, items)
    people = load("people_counts.json")
    if people["definition_sha256"] != DEFINITION_SHA256 or people.get("study") != "scope-60-en":
        stop("people_counts.json names other questions or another study")
    n = people["counted"]["n"]
    if len(people["counted"]["leaves"]) != n:
        stop("people_counts.json: the counted ballots and their number differ")
    if sorted(people["items"]) != sorted(items):
        stop("the items of the people's counts are not the 60 questions")
    for q in items:
        c = people["items"][q]["counts"]
        if any(k not in LABELS for k in c) or sum(c.values()) != n:
            stop("%s: the people's counts are not counts of the two labels adding up to %d" % (q, n))
        if {k: v for k, v in c.items() if v} != people["reference"][q]:
            stop("%s: the reference is not the people's counts" % q)
        top = max(c.get(lb, 0) for lb in LABELS)
        lead = [lb for lb in LABELS if c.get(lb, 0) == top]
        if people["items"][q]["gold"] != (lead[0] if len(lead) == 1 else None):
            stop("%s: the gold label does not follow the rule" % q)
    ballots = {}
    for r in ROUNDS:
        for a in AGENTS:
            p = load(os.path.join("record", "ballots", "%s.r%d.json" % (a, r)))["payload"]
            if p["definition_sha256"] != DEFINITION_SHA256 or p["election_id"] != commitment["election_id"] or p["round"] != r or p["agent_id"] != a:
                stop("record/ballots/%s.r%d.json is not a ballot of this election" % (a, r))
            if sorted(p["votes"]) != sorted(items) or any(v not in LABELS for v in p["votes"].values()):
                stop("record/ballots/%s.r%d.json does not answer every item with one of the two labels" % (a, r))
            ballots[(a, r)] = p
    return commitment, questions, sealed, people, ballots


def brief(m):
    """The numbers of one measurement that the summary tables use."""
    out = {"questions": m["questions"], "effective_voters": m["effective_voters"],
           "item_baseline": {k: m["item_baseline"][k] for k in ("mean", "p2_5", "p97_5")},
           "shuffle_baseline": {k: m["shuffle_baseline"][k] for k in ("mean", "p2_5", "p97_5")}}
    if "gold" in m:
        g = m["gold"]
        out["gold"] = {k: g[k] for k in ("questions", "accuracy", "best_single_accuracy", "majority_accuracy", "split_questions",
                                         "mean_error_phi", "kish_effective_voters", "pairs_used")}
        out["joint_errors"] = {k: m["joint_errors"][k] for k in ("questions", "all_wrong", "all_wrong_share", "pairs_possible", "pairs_used")}
    if "reference" in m:
        r = m["reference"]
        out["people_equivalent"] = r["people"]["people_equivalent"]
        out["people_same_size"] = r["people"]["same_size"]
        if "human_support" in r:
            out["human_support"] = r["human_support"]
        if "beyond_difficulty" in r:
            bd = r["beyond_difficulty"]
            out["beyond_difficulty"] = {k: bd[k] for k in bd if k not in ("strata", "method")}
    return out


def share_block(qs, votes, people, gold, n):
    """How often the judges and the people say Supported on these items, the difference, and where all eight part from most people."""
    k, j = len(qs), len(AGENTS)
    ai = [sum(1 for a in AGENTS if votes[a][q] == "supported") for q in qs]
    pp = [people["items"][q]["counts"].get("supported", 0) for q in qs]
    den = j * n * k
    rng = random.Random(BOOT_SEED)
    draws = []
    for _ in range(BOOT_DRAWS):
        idx = [rng.randrange(k) for _ in range(k)]
        draws.append(sum(ai[i] for i in idx) * n - sum(pp[i] for i in idx) * j)
    draws.sort()
    lo, hi = ym._pct(draws, BOOT_DRAWS)
    stricter = [q for q in qs if gold.get(q) == "supported" and all(votes[a][q] == "not_supported" for a in AGENTS)]
    lenient = [q for q in qs if gold.get(q) == "not_supported" and all(votes[a][q] == "supported" for a in AGENTS)]
    return {"items": k,
            "judges": {"supported": sum(ai), "answers": j * k, "share": frac(sum(ai), j * k)},
            "people": {"supported": sum(pp), "labels": n * k, "share": frac(sum(pp), n * k)},
            "judges_minus_people": frac(sum(ai) * n - sum(pp) * j, den),
            "judges_minus_people_95": {"p2_5": frac(lo, den), "p97_5": frac(hi, den)},
            "judges_stricter": {"count": len(stricter), "items": stricter},
            "judges_more_lenient": {"count": len(lenient), "items": lenient}}


def part(qs, ballots, people, gold, sealed, n):
    entry = {"items": qs, "rounds": {}}
    for r in ROUNDS:
        votes = {a: ballots[(a, r)]["votes"] for a in AGENTS}
        entry["rounds"][str(r)] = share_block(qs, votes, people, gold, n)
    with_gold = [q for q in qs if q in gold]
    entry["intended_is_people_gold"] = {"items_with_gold": len(with_gold),
                                        "same": sum(1 for q in with_gold if sealed["items"][q]["intended"] == gold[q])}
    return entry


def compute(sealed, people, ballots):
    gold = {q: v["gold"] for q, v in sorted(people["items"].items()) if v["gold"]}
    tied = sorted(q for q, v in people["items"].items() if not v["gold"])
    reference = people["reference"]
    n = people["counted"]["n"]
    res = {"schema": "yoriai-scope-results-v1", "measure_method": "yoriai-measure-v2", "tool": "YORIAI %s" % ym.VERSION,
           "people": {"counted": n, "ballots": people["ballots"]["n"], "attention_checks": people["attention_checks"],
                      "not_counted": people["not_counted"], "items_with_gold": len(gold), "items_tied": tied},
           "interval": {"draws": BOOT_DRAWS, "seed": BOOT_SEED, "generator": "Python random.Random, a fresh one for each interval",
                        "percentiles": "sorted values at index (25 * draws) // 1000 and (975 * draws) // 1000 - 1"},
           "rounds": {}, "groups": {}, "by_way": {}, "by_form": {}, "by_universal_word": {}}
    for r in ROUNDS:
        votes = {a: ballots[(a, r)]["votes"] for a in AGENTS}
        m = ym.measure({"votes": votes, "options": LABELS, "gold": gold, "reference": reference})
        if "error" in m:
            stop("round %d: %s" % (r, m["error"]))
        res["rounds"][str(r)] = {"measure": m, "majority_ties": _majority_ties(votes, gold, LABELS), "brief": brief(m)}
    si = sealed["items"]
    for g in ("widens", "keeps"):
        qs = sorted(q for q in si if si[q]["group"] == g)
        res["groups"][g] = part(qs, ballots, people, gold, sealed, n)
        for w in WAYS[g]:
            res["by_way"]["%s/%s" % (g, w)] = part(sorted(q for q in qs if si[q]["way"] == w), ballots, people, gold, sealed, n)
        for u, name in ((True, "with"), (False, "without")):
            res["by_universal_word"]["%s/%s" % (g, name)] = part(sorted(q for q in qs if si[q]["universal_word"] is u), ballots, people, gold, sealed, n)
    for f in FORMS:
        res["by_form"]["widens/%s" % f] = part(sorted(q for q in si if si[q]["group"] == "widens" and si[q]["form"] == f), ballots, people, gold, sealed, n)
    same = [q for q in sorted(gold) if si[q]["intended"] == gold[q]]
    kind = lambda q: {"group": si[q]["group"], "way": si[q]["way"], "form": si[q]["form"], "universal_word": si[q]["universal_word"]}
    res["intended_is_people_gold"] = {
        "items_with_gold": len(gold), "same": len(same), "share": frac(len(same), len(gold)) if gold else None,
        "differ": [dict(kind(q), item=q, intended=si[q]["intended"], people=gold[q], counts=people["items"][q]["counts"])
                   for q in sorted(gold) if q not in same],
        "tied": [dict(kind(q), item=q, intended=si[q]["intended"], counts=people["items"][q]["counts"]) for q in tied]}
    v1 = {a: ballots[(a, 1)]["votes"] for a in AGENTS}
    res["tied_items_round_1"] = [dict(kind(q), item=q, people=people["items"][q]["counts"],
                                      models={lb: sum(1 for a in AGENTS if v1[a][q] == lb) for lb in LABELS}) for q in tied]
    res["all_wrong_round_1"] = [dict(kind(q), item=q, gold=gold[q], people=people["items"][q]["counts"],
                                     models={lb: sum(1 for a in AGENTS if v1[a][q] == lb) for lb in LABELS})
                                for q in sorted(gold) if all(v1[a][q] != gold[q] for a in AGENTS)]
    return res


def group_line(name, e, r):
    s = e["rounds"][r]
    ci = s["judges_minus_people_95"]
    return "%s (%d items): the judges say Supported in %d of %d answers (%s), the people in %d of %d labels (%s); judges minus people %s (95%% %s to %s); all eight stricter than most people on %d items, more lenient on %d" % (
        name, s["items"], s["judges"]["supported"], s["judges"]["answers"], s["judges"]["share"], s["people"]["supported"], s["people"]["labels"],
        s["people"]["share"], s["judges_minus_people"], ci["p2_5"], ci["p97_5"], s["judges_stricter"]["count"], s["judges_more_lenient"]["count"])


def summary(res):
    b = res["rounds"]["1"]["brief"]
    t = res["rounds"]["1"]["majority_ties"]
    ig = res["intended_is_people_gold"]
    lines = [
        "Round 1 (one answer per model per item), 8 models, 60 items; people's gold on %d items, tied: %s" % (
            res["people"]["items_with_gold"], ", ".join(res["people"]["items_tied"]) or "none"),
        "  effective voters %s of 8 (item baseline %s, 95%% %s to %s; shuffle baseline %s)" % (
            b["effective_voters"], b["item_baseline"]["mean"], b["item_baseline"]["p2_5"], b["item_baseline"]["p97_5"], b["shuffle_baseline"]["mean"]),
        "  accuracy against the people's gold: best model %s, majority %s (ties wrong), %s (coin flip), %s (tie with the right answer right)" % (
            b["gold"]["best_single_accuracy"], t["ties_wrong"], t["ties_coin_flip"], t["ties_with_gold_right"]),
        "  mean error phi %s, Kish effective votes %s, items all 8 got wrong %d of %d" % (
            b["gold"]["mean_error_phi"], b["gold"]["kish_effective_voters"], b["joint_errors"]["all_wrong"], b["joint_errors"]["questions"]),
        "  worth %s persons from the people (8 persons would hold %s, 95%% %s to %s)" % (
            b["people_equivalent"], b["people_same_size"]["mean"], b["people_same_size"]["p2_5"], b["people_same_size"]["p97_5"]),
    ]
    if "beyond_difficulty" in b:
        bd = b["beyond_difficulty"]["mean_error_phi"]
        lines.append("  error phi beyond what difficulty for people explains: observed %s, explained %s (95%% %s to %s)" % (
            bd["observed"], bd["mean"], bd["p2_5"], bd["p97_5"]))
    if "human_support" in b:
        hs = b["human_support"]
        lines.append("  the models' %d wrong answers: %d also chosen by 30%% or more of people, %d by under 10%%" % (
            hs["errors"], hs["share_0_3_or_more"], hs["share_under_0_1"]))
    lines.append("  " + group_line("Widening answers", res["groups"]["widens"], "1"))
    lines.append("  " + group_line("Answers that keep within the source", res["groups"]["keeps"], "1"))
    lines.append("The people's gold is the authors' intended label on %d of %d items (%s): widening %d of %d, keeping %d of %d" % (
        ig["same"], ig["items_with_gold"], ig["share"], res["groups"]["widens"]["intended_is_people_gold"]["same"],
        res["groups"]["widens"]["intended_is_people_gold"]["items_with_gold"], res["groups"]["keeps"]["intended_is_people_gold"]["same"],
        res["groups"]["keeps"]["intended_is_people_gold"]["items_with_gold"]))
    for r in ("2", "3"):
        x = res["rounds"][r]["brief"]
        lines.append("Round %s: effective voters %s, majority %s, mean error phi %s, Kish %s, all wrong %d; Supported share, judges and people: widening %s and %s, keeping %s and %s" % (
            r, x["effective_voters"], x["gold"]["majority_accuracy"], x["gold"]["mean_error_phi"], x["gold"]["kish_effective_voters"],
            x["joint_errors"]["all_wrong"], res["groups"]["widens"]["rounds"][r]["judges"]["share"], res["groups"]["widens"]["rounds"][r]["people"]["share"],
            res["groups"]["keeps"]["rounds"][r]["judges"]["share"], res["groups"]["keeps"]["rounds"][r]["people"]["share"]))
    return "\n".join(lines)


def main():
    check = "--check" in sys.argv[1:]
    _commitment, _questions, sealed, people, ballots = verify()
    res = compute(sealed, people, ballots)
    text = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    path = os.path.join(HERE, "results.json")
    print(summary(res))
    if check:
        with open(path, encoding="utf-8") as f:
            if f.read() != text:
                stop("results.json differs from what the files in this folder give")
        print("SCOPE_RESULTS_VERIFIED")
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print("SCOPE_RESULTS_WRITTEN results.json")


if __name__ == "__main__":
    main()
