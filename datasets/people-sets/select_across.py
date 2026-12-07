#!/usr/bin/env python3
"""Panels chosen on two of YORIAI's people sets, counted on the third, as datasets/people-sets/SELECT_ACROSS.md fixed on 2026-12-08.

    python3 datasets/people-sets/select_across.py           # recompute what the published sets allow, and print it
    python3 datasets/people-sets/select_across.py --write   # the same, and write select_across_results.json (all three sets needed)
    python3 datasets/people-sets/select_across.py --check   # the same, and stop unless select_across_results.json holds exactly that

Each set is read through its own compute.py: its verify() checks the signed record against the set's commitment, and the
people's counts or the sealed gold against their own rules, before any vote is used here. A set whose people's counts are
not published yet is listed as waiting. Panels are chosen and scored by yoriai-select-v1 (SELECT.md). Standard library only.
Apache-2.0.
"""
import contextlib
import importlib.util
import io
import itertools
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATASETS = os.path.abspath(os.path.join(HERE, ".."))
ROOT = os.path.abspath(os.path.join(DATASETS, ".."))
sys.path.insert(0, os.path.join(ROOT, "python"))

import yoriai_measure as ym  # noqa: E402
import yoriai_select as ys  # noqa: E402

SETS = ["grounding-60-en", "following-60-en", "scope-60-en"]
ROUNDS = ["1", "2", "3"]
OUT = os.path.join(HERE, "select_across_results.json")
SCHEMA = "yoriai-select-across-v1"

# Fixed in SELECT_ACROSS.md on 2026-12-08, before scope 60's answers were opened or any person was asked about it: the best
# panel of every size chosen on grounding 60 and following 60 together, in each round. These are the panels counted on scope 60.
FIXED_FOR_SCOPE = {
    "1": [
        ["claude-sonnet-5-5"],
        ["claude-sonnet-5-5", "grok-4.6"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini"],
        ["gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7", "models/gemini-3.1-pro-preview"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7", "models/gemini-3.1-pro-preview", "models/gemini-3.8-flash"],
    ],
    "2": [
        ["claude-sonnet-5-5"],
        ["claude-sonnet-5-5", "grok-4.6"],
        ["claude-opus-5-5", "gpt-5.4-mini", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "grok-4.7"],
        ["claude-opus-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7", "models/gemini-3.1-pro-preview"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7", "models/gemini-3.1-pro-preview", "models/gemini-3.8-flash"],
    ],
    "3": [
        ["claude-opus-5-5"],
        ["claude-opus-5-5", "claude-sonnet-5-5"],
        ["claude-opus-5-5", "gpt-5.4-mini", "grok-4.6"],
        ["claude-opus-5-5", "gpt-5.4-mini", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7", "models/gemini-3.1-pro-preview"],
        ["claude-opus-5-5", "claude-sonnet-5-5", "gpt-5.4-mini", "gpt-5.5", "grok-4.6", "grok-4.7", "models/gemini-3.1-pro-preview", "models/gemini-3.8-flash"],
    ],
}


def stop(msg):
    print("STOP: " + msg)
    sys.exit(1)


def gold_people(_sealed, people):
    """The people's majority, as the set's own preregistration defines it; an item without one has no gold."""
    return {q: v["gold"] for q, v in sorted(people["items"].items()) if v["gold"]}


def gold_program(sealed, _people):
    """Following 60: the gold of the sealed program, check.py."""
    return {s["id"]: s["gold"] for s in sealed["items"]}


GOLD = {"grounding-60-en": gold_people, "following-60-en": gold_program, "scope-60-en": gold_people}


def read_set(name):
    folder = os.path.join(DATASETS, name)
    if not os.path.exists(os.path.join(folder, "people_counts.json")):
        return None
    spec = importlib.util.spec_from_file_location("yoriai_set_" + name.replace("-", "_"), os.path.join(folder, "compute.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    said = io.StringIO()
    try:
        with contextlib.redirect_stdout(said):
            commitment, _questions, sealed, people, ballots = mod.verify()
    except SystemExit:
        stop("%s: its compute.py did not verify the set\n%s" % (name, said.getvalue()[-600:]))
    models = {a["agent_id"]: a["model_requested"] for a in commitment["agents"]}
    if sorted(models) != sorted(mod.AGENTS) or len(set(models.values())) != len(models):
        stop("%s: the commitment does not name one model for each judge" % name)
    votes = {str(r): {models[a]: dict(ballots[(a, r)]["votes"]) for a in mod.AGENTS} for r in mod.ROUNDS}
    return {"labels": list(mod.LABELS), "gold": GOLD[name](sealed, people), "votes": votes,
            "election_id": commitment["election_id"], "models": sorted(models.values())}


def outcome(choices):
    """The tally of yoriai-measure-v2 section 6 for one question; None is an abstention."""
    counts, abstained = {}, 0
    for c in choices:
        if c is None:
            abstained += 1
        else:
            counts[c] = counts.get(c, 0) + 1
    if not counts:
        return ("abstain", None)
    top = max(counts.values())
    lead = [label for label, n in counts.items() if n == top]
    if abstained > top:
        return ("abstain", None)
    if len(lead) > 1 or abstained == top:
        return ("split", None)
    return ("label", lead[0])


def rights(votes, gold, models):
    """SELECT.md section 2 `right` of every panel: the questions with gold whose tally is that gold label."""
    qs = sorted(gold)
    out = {}
    for k in range(1, len(models) + 1):
        for panel in itertools.combinations(models, k):
            out[panel] = sum(1 for q in qs if outcome([votes[m].get(q) for m in panel]) == ("label", gold[q]))
    return out


def union_input(sets, names, r, models):
    """The other sets as one input of yoriai-select-v1: every question named <set>/<question>, the labels of both."""
    votes, gold, labels = {m: {} for m in models}, {}, set()
    for n in names:
        d = sets[n]
        labels |= set(d["labels"])
        for q, g in d["gold"].items():
            gold[n + "/" + q] = g
        for m in models:
            for q, c in d["votes"][r][m].items():
                votes[m][n + "/" + q] = c
    return {"votes": votes, "gold": gold, "options": sorted(labels)}


def chosen_panels(sets, names, r, models):
    s = ys.select(union_input(sets, names, r, models))
    if "error" in s:
        stop("round %s, choosing on %s: %s" % (r, " and ".join(names), s["error"]))
    return s


def fold(sets, held, r, models):
    rest = [n for n in SETS if n != held]
    s = chosen_panels(sets, rest, r, models)
    d = sets[held]
    h = ys.select({"votes": d["votes"][r], "gold": d["gold"], "options": d["labels"]})
    if "error" in h:
        stop("round %s, %s: %s" % (r, held, h["error"]))
    rs = rights(d["votes"][r], d["gold"], models)
    g = h["gold_questions"]
    if rs[tuple(models)] != h["whole"]["right"]:
        stop("round %s, %s: the whole panel's count here is not yoriai-select-v1's" % (r, held))
    whole = h["whole"]["right"]
    rows = []
    for b, hb in zip(s["best_by_size"], h["best_by_size"]):
        k = b["size"]
        same_size = [v for p, v in rs.items() if len(p) == k]
        if max(same_size) != hb["right"] or hb["size"] != k:
            stop("round %s, %s, size %d: the best count here is not yoriai-select-v1's" % (r, held, k))
        x = rs[tuple(b["voters"])]
        rows.append({"size": k, "chosen": b["voters"], "right_where_chosen": b["right"], "tied_where_chosen": b["tied"],
                     "right_on_held_out": x, "accuracy_on_held_out": "%.3f" % (x / g),
                     "best_on_held_out_right": hb["right"], "best_on_held_out_tied": hb["tied"],
                     "panels_of_size": len(same_size), "panels_better_on_held_out": sum(1 for v in same_size if v > x)})
    across = min(row["size"] for row in rows if row["right_on_held_out"] >= whole)
    return {"held_out": held, "chosen_on": rest, "questions_where_chosen": s["gold_questions"], "held_out_gold_questions": g,
            "whole_right_on_held_out": whole, "whole_accuracy_on_held_out": "%.3f" % (whole / g), "by_size": rows,
            "smallest_size_matching_whole_across": across,
            "smallest_size_matching_whole_within": h["smallest_size_matching_whole"]}


def reading(r, f):
    one = f["by_size"][0]
    return ("round %s, %s held out: chosen on %s, the best single judge was %s, right on %d of %d there (the whole panel of %d: %d); "
            "the smallest panel chosen without it that matched the whole panel on it had %d member(s), against %d within it by "
            "SELECT's half split" % (r, f["held_out"], " and ".join(f["chosen_on"]), one["chosen"][0], one["right_on_held_out"],
                                     f["held_out_gold_questions"], len(f["by_size"]), f["whole_right_on_held_out"],
                                     f["smallest_size_matching_whole_across"], f["smallest_size_matching_whole_within"]))


def main():
    args = sys.argv[1:]
    write, check = "--write" in args, "--check" in args
    sets = {n: read_set(n) for n in SETS}
    have = [n for n in SETS if sets[n]]
    for n in SETS:
        print("%s: %s" % (n, ("read, %d items with gold" % len(sets[n]["gold"])) if sets[n] else
                          "waiting (its people's counts are not published yet)"))
    if len({tuple(sets[n]["models"]) for n in have}) > 1:
        stop("the sets read do not have the same eight models")
    if not have:
        stop("no set could be read")
    models = sets[have[0]]["models"]
    if sets["grounding-60-en"] and sets["following-60-en"]:
        fixed = {r: [b["voters"] for b in chosen_panels(sets, ["grounding-60-en", "following-60-en"], r, models)["best_by_size"]]
                 for r in ROUNDS}
        if "--panels-for-scope" in args:
            print(json.dumps(fixed, indent=1))
        if FIXED_FOR_SCOPE is not None and fixed != FIXED_FOR_SCOPE:
            stop("the panels chosen on grounding 60 and following 60 are not the ones SELECT_ACROSS.md fixed")
        print("FIXED_PANELS_RECOMPUTED: the panels to be counted on scope 60 are the ones fixed on 2026-12-08")
    if len(have) < 3:
        waiting = [n for n in SETS if not sets[n]]
        if write or check:
            stop("--write and --check need all three sets; waiting for %s" % ", ".join(waiting))
        print("SELECT_ACROSS_WAITING for %s" % ", ".join(waiting))
        return
    res = {"schema": SCHEMA, "select_method": "yoriai-select-v1", "tool": "YORIAI %s" % ym.VERSION,
           "preregistration": "datasets/people-sets/SELECT_ACROSS.md",
           "sets": {n: {"election_id": sets[n]["election_id"], "gold_questions": len(sets[n]["gold"])} for n in SETS},
           "models": models, "rounds": {}}
    for r in ROUNDS:
        res["rounds"][r] = [fold(sets, held, r, models) for held in SETS]
    for r in ROUNDS:
        for f in res["rounds"][r]:
            print(reading(r, f))
    if write:
        with open(OUT, "w", encoding="utf-8") as fh:
            json.dump(res, fh, indent=1, ensure_ascii=False, sort_keys=True)
            fh.write("\n")
        print("SELECT_ACROSS_WRITTEN %s" % OUT)
    if check:
        if not os.path.exists(OUT):
            stop("select_across_results.json is not there")
        old = json.load(open(OUT, encoding="utf-8"))
        if old != res:
            stop("select_across_results.json is not what the three sets recompute to")
        print("SELECT_ACROSS_VERIFIED %s" % OUT)


if __name__ == "__main__":
    main()
