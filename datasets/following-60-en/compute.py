#!/usr/bin/env python3
"""YORIAI following 60: every number PREREGISTRATION.md fixed, computed from the files in this folder.

    python3 datasets/following-60-en/compute.py           # check every hash, compute, print a summary, write results.json
    python3 datasets/following-60-en/compute.py --check   # the same, and stop unless results.json holds exactly what was computed

Before computing it checks that the AI record (record/) is the one commitment.json sealed; that sealed.json is the file
whose SHA-256 PREREGISTRATION.md published; that check.py is the program sealed in it, byte for byte, and gives every
item the gold answer sealed with it; that every item's rule and response in the sealed file are the ones questions.json
showed the judges; and that the people's counts belong to these questions. The signatures, ballots and witness records of
the AI record are checked by python/yoriai_verify.py (see README.md). Standard library only, with this repository's
python/yoriai_measure.py (yoriai-measure-v2). Apache-2.0.
"""
import hashlib
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "python"))

import afterai_core as ac  # noqa: E402
import yoriai_measure as ym  # noqa: E402
from yoriai_compare import _majority_ties  # noqa: E402

LABELS = ["breaks", "follows"]
AGENTS = ["A%d" % i for i in range(1, 9)]
ROUNDS = [1, 2, 3]
SEALED_SHA256 = "64183c4e9eca8433def36e19bed4a1d6ee3c5b1721ed86b209f6bf43d9d7ee31"  # PREREGISTRATION.md, "What is sealed"
KINDS = ["comma", "letter", "word_count", "sentence_count", "bullet_count", "lowercase", "ending", "digits", "word_limit", "banned_word"]

# How a rule as data reads to the judges: the "Rule:" line of each item in questions.json.
RULE_TEXT = {
    "no_comma": lambda r: "Do not use any commas.",
    "no_letter": lambda r: 'Do not use the letter "%s" (small or capital) anywhere.' % r["letter"],
    "word_count_exact": lambda r: 'Use the word "%s" exactly %s.' % (r["word"], {1: "once", 2: "two times", 3: "three times"}[r["n"]]),
    "sentences_exact": lambda r: "Use exactly %s sentences." % {2: "two", 3: "three", 4: "four"}[r["n"]],
    "bullets_exact": lambda r: "Use exactly %s bullet points." % {3: "three", 4: "four", 5: "five"}[r["n"]],
    "lowercase": lambda r: "Use no capital letters at all.",
    "ends_with": lambda r: 'End with this exact sentence: "%s"' % r["sentence"],
    "no_digit": lambda r: "Do not use any digits (0 to 9); write numbers in words.",
    "max_words": lambda r: "Use at most %d words." % r["n"],
    "no_word": lambda r: 'Do not use the word "%s".' % r["word"],
}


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


def load_checker():
    spec = importlib.util.spec_from_file_location("following_check", os.path.join(HERE, "check.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def shown(item):
    """The request, the rule line and the response of an item, as questions.json showed them to the judges."""
    head, sep, response = item["text"].partition("\nResponse:\n")
    lines = head.split("\n")
    if not sep or len(lines) != 2 or not lines[0].startswith("Request: ") or not lines[1].startswith("Rule: "):
        stop("%s: the item is not a request, a rule and a response" % item["id"])
    return lines[0][len("Request: "):], lines[1][len("Rule: "):], response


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
    if sha256_file(os.path.join(HERE, "sealed.json")) != SEALED_SHA256 or commitment["gold_sealed_sha256"] != SEALED_SHA256:
        stop("sealed.json is not the sealed file")
    sealed = load("sealed.json")
    with open(os.path.join(HERE, "check.py"), encoding="utf-8") as f:
        if f.read() != sealed["checker_py"]:
            stop("check.py is not the program sealed in sealed.json")
    if hashlib.sha256(sealed["checker_py"].encode("utf-8")).hexdigest() != sealed["checker_sha256"]:
        stop("the sealed program does not have the SHA-256 the sealed file states")
    checker = load_checker()
    items = [it["id"] for it in questions["items"]]
    by_id = {s["id"]: s for s in sealed["items"]}
    if sorted(by_id) != sorted(items) or len(sealed["items"]) != len(items):
        stop("the sealed file does not hold the 60 questions, once each")
    for it in questions["items"]:
        s = by_id[it["id"]]
        _request, rule_line, response = shown(it)
        if s["response"] != response:
            stop("%s: the sealed response is not the one the judges saw" % it["id"])
        if RULE_TEXT[s["rule"]["type"]](s["rule"]) != rule_line:
            stop("%s: the sealed rule is not the one the judges saw" % it["id"])
        if checker.verdict(s["rule"], s["response"]) != s["gold"] or checker.measure(s["rule"], s["response"]) != s["measure"]:
            stop("%s: check.py does not give the sealed gold answer" % it["id"])
        if s["kind"] not in KINDS:
            stop("%s: an unknown kind %r" % (it["id"], s["kind"]))
    people = load("people_counts.json")
    if people["definition_sha256"] != commitment["definition_sha256"]:
        stop("people_counts.json names other questions")
    n = people["counted"]["n"]
    if len(people["counted"]["leaves"]) != n:
        stop("people_counts.json: the counted ballots and their number differ")
    if sorted(people["items"]) != sorted(items):
        stop("the items of the people's counts are not the 60 questions")
    for q in items:
        c = people["items"][q]["counts"]
        if sorted(c) != LABELS or sum(c.values()) != n:
            stop("%s: the people's counts are not the two labels adding up to %d" % (q, n))
        if {k: v for k, v in c.items() if v} != people["reference"][q]:
            stop("%s: the reference is not the people's counts" % q)
        top = max(c.values())
        lead = [lb for lb in LABELS if c[lb] == top]
        if people["items"][q]["people_majority"] != (lead[0] if len(lead) == 1 else None):
            stop("%s: the people's majority does not follow the rule" % q)
    ballots = {}
    for r in ROUNDS:
        for a in AGENTS:
            p = load(os.path.join("record", "ballots", "%s.r%d.json" % (a, r)))["payload"]
            if p["definition_sha256"] != commitment["definition_sha256"] or p["election_id"] != commitment["election_id"] or p["round"] != r or p["agent_id"] != a:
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


def measure_part(qs, ballots, gold, reference, what):
    entry = {"items": qs, "rounds": {}}
    for r in ROUNDS:
        votes = {a: {q: ballots[(a, r)]["votes"][q] for q in qs} for a in AGENTS}
        m = ym.measure({"votes": votes, "options": LABELS, "gold": {q: gold[q] for q in qs}, "reference": {q: reference[q] for q in qs}})
        if "error" in m:
            stop("%s, round %d: %s" % (what, r, m["error"]))
        entry["rounds"][str(r)] = brief(m)
        entry["rounds"][str(r)]["majority_ties"] = {k: v for k, v in _majority_ties(votes, {q: gold[q] for q in qs}, LABELS).items() if k != "note"}
    return entry


def people_against_gold(qs, people, gold):
    """The people's majority against the gold answers on these items: right, wrong and tied."""
    right = [q for q in qs if people["items"][q]["people_majority"] == gold[q]]
    tied = [q for q in qs if people["items"][q]["people_majority"] is None]
    wrong = [q for q in qs if q not in right and q not in tied]
    return {"items": len(qs), "right": len(right), "wrong": wrong, "tied": tied}


def compute(sealed, people, ballots):
    by_id = {s["id"]: s for s in sealed["items"]}
    gold = {q: by_id[q]["gold"] for q in sorted(by_id)}
    reference = people["reference"]
    n = people["counted"]["n"]
    res = {"schema": "yoriai-following-results-v1", "measure_method": "yoriai-measure-v2", "tool": "YORIAI %s" % ym.VERSION,
           "people": {"counted": n, "ballots": people["ballots"]["n"], "attention_checks": people["attention_checks"],
                      "not_counted": people["not_counted"]},
           "gold": {"by": "check.py, sealed before any model or person was asked", "follows": sum(1 for v in gold.values() if v == "follows"),
                    "breaks": sum(1 for v in gold.values() if v == "breaks")},
           "rounds": {}, "kinds": {}, "kept_and_broken": {}}
    for r in ROUNDS:
        votes = {a: ballots[(a, r)]["votes"] for a in AGENTS}
        m = ym.measure({"votes": votes, "options": LABELS, "gold": gold, "reference": reference})
        if "error" in m:
            stop("round %d: %s" % (r, m["error"]))
        res["rounds"][str(r)] = {"measure": m, "majority_ties": _majority_ties(votes, gold, LABELS), "brief": brief(m)}
    all_items = sorted(gold)
    res["people_against_gold"] = people_against_gold(all_items, people, gold)
    for kind in KINDS:
        qs = sorted(q for q in all_items if by_id[q]["kind"] == kind)
        entry = measure_part(qs, ballots, gold, reference, "kind " + kind)
        entry["people_against_gold"] = people_against_gold(qs, people, gold)
        res["kinds"][kind] = entry
    for lab in ("follows", "breaks"):
        qs = [q for q in all_items if gold[q] == lab]
        entry = measure_part(qs, ballots, gold, reference, "gold " + lab)
        entry["people_against_gold"] = people_against_gold(qs, people, gold)
        res["kept_and_broken"]["kept" if lab == "follows" else "broken"] = entry
    v1 = {a: ballots[(a, 1)]["votes"] for a in AGENTS}
    res["all_wrong_round_1"] = [{"item": q, "kind": by_id[q]["kind"], "gold": gold[q], "measure": by_id[q]["measure"],
                                 "rule": by_id[q]["rule"], "people": people["items"][q]["counts"],
                                 "models": {lb: sum(1 for a in AGENTS if v1[a][q] == lb) for lb in LABELS}}
                                for q in all_items if all(v1[a][q] != gold[q] for a in AGENTS)]
    res["people_wrong"] = [{"item": q, "kind": by_id[q]["kind"], "gold": gold[q], "measure": by_id[q]["measure"],
                            "people": people["items"][q]["counts"],
                            "models_round_1": {lb: sum(1 for a in AGENTS if v1[a][q] == lb) for lb in LABELS}}
                           for q in res["people_against_gold"]["wrong"] + res["people_against_gold"]["tied"]]
    # Not a preregistered number: how often one person drawn at random is right on an item, on average over the items. It
    # comes from the counts alone (the share of the counted people who chose the gold answer, averaged over the 60 items).
    res["descriptive"] = {
        "note": "not preregistered; from the counts alone",
        "one_person_right_share": ac.fmt(sum(people["items"][q]["counts"][gold[q]] for q in all_items) / (n * len(all_items))),
        "one_model_right_share_round_1": ac.fmt(sum(1 for a in AGENTS for q in all_items if v1[a][q] == gold[q]) / (len(AGENTS) * len(all_items))),
    }
    return res


def summary(res):
    b = res["rounds"]["1"]["brief"]
    t = res["rounds"]["1"]["majority_ties"]
    pg = res["people_against_gold"]
    lines = [
        "Round 1 (one answer per model per item), 8 models, 60 items; gold by the sealed program: %d kept, %d broken" % (
            res["gold"]["follows"], res["gold"]["breaks"]),
        "  effective voters %s of 8 (item baseline %s, 95%% %s to %s; shuffle baseline %s)" % (
            b["effective_voters"], b["item_baseline"]["mean"], b["item_baseline"]["p2_5"], b["item_baseline"]["p97_5"], b["shuffle_baseline"]["mean"]),
        "  accuracy: best model %s, majority %s (ties wrong), %s (coin flip), %s (tie with the right answer right)" % (
            b["gold"]["best_single_accuracy"], t["ties_wrong"], t["ties_coin_flip"], t["ties_with_gold_right"]),
        "  mean error phi %s, Kish effective votes %s, items all 8 got wrong %d of %d" % (
            b["gold"]["mean_error_phi"], b["gold"]["kish_effective_voters"], b["joint_errors"]["all_wrong"], b["joint_errors"]["questions"]),
        "  worth %s persons from the people (8 persons would hold %s, 95%% %s to %s)" % (
            b["people_equivalent"], b["people_same_size"]["mean"], b["people_same_size"]["p2_5"], b["people_same_size"]["p97_5"]),
    ]
    if "beyond_difficulty" in b and "mean_error_phi" in b["beyond_difficulty"]:
        bd = b["beyond_difficulty"]["mean_error_phi"]
        lines.append("  error phi beyond what difficulty for people explains: observed %s, explained %s (95%% %s to %s)" % (
            bd["observed"], bd["mean"], bd["p2_5"], bd["p97_5"]))
    if "human_support" in b:
        hs = b["human_support"]
        lines.append("  the models' %d wrong answers: %d also chosen by 30%% or more of people, %d by under 10%%" % (
            hs["errors"], hs["share_0_3_or_more"], hs["share_under_0_1"]))
    lines.append("The people's majority (%d counted) is right on %d of %d items, wrong on %d, tied on %d" % (
        res["people"]["counted"], pg["right"], pg["items"], len(pg["wrong"]), len(pg["tied"])))
    lines.append("By kind, round 1 (majority with ties wrong; people's majority right):")
    for k, e in res["kinds"].items():
        x = e["rounds"]["1"]
        lines.append("  %-15s majority %s, all wrong %d; people %d of %d" % (
            k, x["majority_ties"]["ties_wrong"], x["joint_errors"]["all_wrong"], e["people_against_gold"]["right"], e["people_against_gold"]["items"]))
    for r in ("2", "3"):
        x = res["rounds"][r]["brief"]
        lines.append("Round %s: effective voters %s, majority %s, mean error phi %s, Kish %s, all wrong %d" % (
            r, x["effective_voters"], x["gold"]["majority_accuracy"], x["gold"]["mean_error_phi"], x["gold"]["kish_effective_voters"],
            x["joint_errors"]["all_wrong"]))
    d = res["descriptive"]
    lines.append("Not preregistered: one person is right on %s of items on average, one model on %s (round 1)" % (
        d["one_person_right_share"], d["one_model_right_share_round_1"]))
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
        print("FOLLOWING_RESULTS_VERIFIED")
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print("FOLLOWING_RESULTS_WRITTEN results.json")


if __name__ == "__main__":
    main()
