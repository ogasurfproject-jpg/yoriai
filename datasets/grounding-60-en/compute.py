#!/usr/bin/env python3
"""YORIAI grounding 60: every number PREREGISTRATION.md fixed, computed from the files in this folder.

    python3 datasets/grounding-60-en/compute.py           # check every hash, compute, print a summary, write results.json
    python3 datasets/grounding-60-en/compute.py --check   # the same, and stop unless results.json holds exactly what was computed

Before computing it checks that the AI record (record/) is the one commitment.json sealed, that intended_sealed.json is
the file whose SHA-256 PREREGISTRATION.md published, and that the people's counts belong to these questions. The
signatures, ballots and witness records of the AI record are checked by python/yoriai_verify.py (see README.md).
Standard library only, with this repository's python/yoriai_measure.py (yoriai-measure-v2). Apache-2.0.
"""
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "python"))

import afterai_core as ac  # noqa: E402
import yoriai_measure as ym  # noqa: E402
from yoriai_compare import _majority_ties  # noqa: E402

LABELS = ["contradicted", "not_supported", "supported"]
AGENTS = ["A%d" % i for i in range(1, 9)]
ROUNDS = [1, 2, 3]
SEALED_SHA256 = "189105288c04f35f799814d4da34b437097481000ae7b6f04b93f06ab1bbaf21"  # PREREGISTRATION.md, "What is sealed"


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


def verify():
    commitment = load("commitment.json")
    questions = load("questions.json")
    if canonical_sha256(questions) != commitment["definition_sha256"]:
        stop("questions.json does not have the definition_sha256 of commitment.json")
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
    if sha256_file(os.path.join(HERE, "intended_sealed.json")) != SEALED_SHA256 or commitment["intended_labels_sealed_sha256"] != SEALED_SHA256:
        stop("intended_sealed.json is not the sealed file")
    sealed = load("intended_sealed.json")
    if sealed["questions_sha256"] != commitment["definition_sha256"]:
        stop("the sealed file names other questions")
    people = load("people_counts.json")
    if people["definition_sha256"] != commitment["definition_sha256"]:
        stop("people_counts.json names other questions")
    n = people["counted"]["n"]
    if len(people["counted"]["leaves"]) != n:
        stop("people_counts.json: the counted ballots and their number differ")
    items = [it["id"] for it in questions["items"]]
    if sorted(people["items"]) != sorted(items) or sorted(sealed["items"]) != sorted(items):
        stop("the items of the people's counts or of the sealed file are not the 60 questions")
    for q in items:
        c = people["items"][q]["counts"]
        if sum(c.values()) != n:
            stop("%s: the people's counts do not add up to %d" % (q, n))
        if {k: v for k, v in c.items() if v} != people["reference"][q]:
            stop("%s: the reference is not the people's counts" % q)
        top = max(c.values())
        lead = [lb for lb in LABELS if c.get(lb, 0) == top]
        if people["items"][q]["gold"] != (lead[0] if len(lead) == 1 else None):
            stop("%s: the gold label does not follow the rule" % q)
    ballots = {}
    for r in ROUNDS:
        for a in AGENTS:
            p = load(os.path.join("record", "ballots", "%s.r%d.json" % (a, r)))["payload"]
            if p["definition_sha256"] != commitment["definition_sha256"] or p["election_id"] != commitment["election_id"] or p["round"] != r or p["agent_id"] != a:
                stop("record/ballots/%s.r%d.json is not a ballot of this election" % (a, r))
            if sorted(p["votes"]) != sorted(items) or any(v not in LABELS for v in p["votes"].values()):
                stop("record/ballots/%s.r%d.json does not answer every item with one of the three labels" % (a, r))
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


def compute(sealed, people, ballots):
    gold = {q: v["gold"] for q, v in sorted(people["items"].items()) if v["gold"]}
    tied = sorted(q for q, v in people["items"].items() if not v["gold"])
    reference = people["reference"]
    res = {"schema": "yoriai-grounding-results-v1", "measure_method": "yoriai-measure-v2", "tool": "YORIAI %s" % ym.VERSION,
           "people": {"counted": people["counted"]["n"], "ballots": people["ballots"]["n"], "attention_checks": people["attention_checks"],
                      "not_counted": people["not_counted"], "items_with_gold": len(gold), "items_tied": tied},
           "rounds": {}, "kinds": {}}
    for r in ROUNDS:
        votes = {a: ballots[(a, r)]["votes"] for a in AGENTS}
        m = ym.measure({"votes": votes, "options": LABELS, "gold": gold, "reference": reference})
        if "error" in m:
            stop("round %d: %s" % (r, m["error"]))
        res["rounds"][str(r)] = {"measure": m, "majority_ties": _majority_ties(votes, gold, LABELS), "brief": brief(m)}
    kinds = {}
    for q, it in sealed["items"].items():
        kinds.setdefault(it["kind"], []).append(q)
    for kind in sorted(kinds):
        qs = sorted(kinds[kind])
        entry = {"items": qs, "rounds": {}}
        for r in ROUNDS:
            votes = {a: {q: ballots[(a, r)]["votes"][q] for q in qs} for a in AGENTS}
            args = {"votes": votes, "options": LABELS, "reference": {q: reference[q] for q in qs}}
            g = {q: gold[q] for q in qs if q in gold}
            if g:
                args["gold"] = g
            m = ym.measure(args)
            if "error" in m:
                stop("kind %s, round %d: %s" % (kind, r, m["error"]))
            entry["rounds"][str(r)] = brief(m)
            if g:
                entry["rounds"][str(r)]["majority_ties"] = {k: v for k, v in _majority_ties(votes, g, LABELS).items() if k != "note"}
        same = [q for q in qs if q in gold and sealed["items"][q]["intended"] == gold[q]]
        entry["intended_is_people_gold"] = {"items_with_gold": sum(1 for q in qs if q in gold), "same": len(same)}
        res["kinds"][kind] = entry
    same = [q for q in sorted(gold) if sealed["items"][q]["intended"] == gold[q]]
    res["intended_is_people_gold"] = {
        "items_with_gold": len(gold), "same": len(same), "share": ac.fmt(len(same) / len(gold)),
        "differ": [{"item": q, "kind": sealed["items"][q]["kind"], "intended": sealed["items"][q]["intended"], "people": gold[q],
                    "counts": people["items"][q]["counts"]} for q in sorted(gold) if q not in same],
        "tied": [{"item": q, "kind": sealed["items"][q]["kind"], "intended": sealed["items"][q]["intended"],
                  "counts": people["items"][q]["counts"]} for q in tied]}
    v1 = {a: ballots[(a, 1)]["votes"] for a in AGENTS}
    res["tied_items_round_1"] = [{"item": q, "people": people["items"][q]["counts"],
                                  "models": {lb: sum(1 for a in AGENTS if v1[a][q] == lb) for lb in LABELS}} for q in tied]
    res["all_wrong_round_1"] = [{"item": q, "gold": gold[q], "people": people["items"][q]["counts"],
                                 "models": {lb: sum(1 for a in AGENTS if v1[a][q] == lb) for lb in LABELS},
                                 "kind": sealed["items"][q]["kind"], "intended": sealed["items"][q]["intended"]}
                                for q in sorted(gold) if all(v1[a][q] != gold[q] for a in AGENTS)]
    return res


def summary(res):
    b = res["rounds"]["1"]["brief"]
    t = res["rounds"]["1"]["majority_ties"]
    lines = [
        "Round 1 (one answer per model per item), 8 models, 60 items; people's gold on %d items, %s tied" % (
            res["people"]["items_with_gold"], ", ".join(res["people"]["items_tied"]) or "none"),
        "  effective voters %s of 8 (item baseline %s, 95%% %s to %s; shuffle baseline %s)" % (
            b["effective_voters"], b["item_baseline"]["mean"], b["item_baseline"]["p2_5"], b["item_baseline"]["p97_5"], b["shuffle_baseline"]["mean"]),
        "  accuracy against the people's gold: best model %s, majority %s (ties wrong), %s (coin flip), %s (tie with the right answer right)" % (
            b["gold"]["best_single_accuracy"], t["ties_wrong"], t["ties_coin_flip"], t["ties_with_gold_right"]),
        "  mean error phi %s, Kish effective votes %s, items all 8 got wrong %d of %d" % (
            b["gold"]["mean_error_phi"], b["gold"]["kish_effective_voters"], b["joint_errors"]["all_wrong"], b["joint_errors"]["questions"]),
        "  worth %s persons from the people (8 persons would hold %s, 95%% %s to %s)" % (
            b["people_equivalent"], b["people_same_size"]["mean"], b["people_same_size"]["p2_5"], b["people_same_size"]["p97_5"]),
        "  error phi beyond what difficulty for people explains: observed %s, explained %s (95%% %s to %s)" % (
            b["beyond_difficulty"]["mean_error_phi"]["observed"], b["beyond_difficulty"]["mean_error_phi"]["mean"],
            b["beyond_difficulty"]["mean_error_phi"]["p2_5"], b["beyond_difficulty"]["mean_error_phi"]["p97_5"]),
        "  the models' %d wrong answers: %d also chosen by 30%% or more of people, %d by under 10%%" % (
            b["human_support"]["errors"], b["human_support"]["share_0_3_or_more"], b["human_support"]["share_under_0_1"]),
        "The people's gold is the authors' intended label on %d of %d items (%s)" % (
            res["intended_is_people_gold"]["same"], res["intended_is_people_gold"]["items_with_gold"], res["intended_is_people_gold"]["share"]),
    ]
    for r in ("2", "3"):
        x = res["rounds"][r]["brief"]
        lines.append("Round %s: effective voters %s, majority %s, mean error phi %s, Kish %s, all wrong %d" % (
            r, x["effective_voters"], x["gold"]["majority_accuracy"], x["gold"]["mean_error_phi"], x["gold"]["kish_effective_voters"],
            x["joint_errors"]["all_wrong"]))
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
        print("GROUNDING_RESULTS_VERIFIED")
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print("GROUNDING_RESULTS_WRITTEN results.json")


if __name__ == "__main__":
    main()
