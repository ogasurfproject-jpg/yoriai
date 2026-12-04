"""Split this record's ballots by the human majority label and measure each group as its own panel.

From the repository root, Python 3.9 or later, standard library only, no network:

  python3 records/compare-chaosnli-mnli-60-std/by_category.py

It checks publish/definition.json and publish/votes.csv against publish/SHA256SUMS, measures every group
with python/yoriai_measure.py (YORIAI 0.12.0, gold = the majority of 100 human labels), and compares the
numbers with the ones in the README. It ends with BY_CATEGORY_VERIFIED.

"Eight people, expected" is the expected number of pairs on which eight annotators, each drawn independently
from the pair's 100 published labels, would all be wrong: the sum over the pairs of (1 - p)^8, where p is the
share of the 100 labels that agree with the majority. It is the same independent draw as the record's people
panel. Real annotators also share habits, which tends to make them wrong together more often, so read it as a
floor, not as a measurement of eight real people.
"""
import csv
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "publish")
sys.path.insert(0, os.path.join(HERE, "..", "..", "python"))
import yoriai_measure as ym  # noqa: E402

GROUPS = ["entailment", "neutral", "contradiction", "all"]
# round 1: pairs, majority accuracy (a tie counts as wrong), mean error phi, all eight wrong, judge pairs used / possible, eight people expected
EXPECTED_ROUND1 = {
    "entailment": (29, "0.379", "0.383", 5, 28, 28, "0.02"),
    "neutral": (24, "0.708", "0.598", 2, 28, 28, "0.04"),
    "contradiction": (7, "1.000", "-0.305", 0, 3, 28, "0.01"),
    "all": (60, "0.583", "0.498", 7, 28, 28, "0.07"),
}
# all eight wrong, rounds 2 and 3
EXPECTED_LATER = {2: {"entailment": 6, "neutral": 2, "contradiction": 0, "all": 8},
                  3: {"entailment": 5, "neutral": 2, "contradiction": 0, "all": 7}}


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def main():
    sums = {}
    with open(os.path.join(PUB, "SHA256SUMS"), encoding="utf-8") as f:
        for line in f:
            if line.strip():
                h, name = line.split(None, 1)
                sums[name.strip()] = h
    for name in ("definition.json", "votes.csv"):
        if sums.get(name) != sha256(os.path.join(PUB, name)):
            print("STOP: %s does not match publish/SHA256SUMS" % name)
            return 1
    with open(os.path.join(PUB, "definition.json"), encoding="utf-8") as f:
        defn = json.load(f)
    with open(os.path.join(PUB, "votes.csv"), encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    items = {it["id"]: it for it in defn["items"]}
    options = [o["id"] for o in defn["options"]]

    def group_ids(g):
        return sorted(i for i, it in items.items() if g == "all" or it["gold"] == g)

    def measure(rnd, ids):
        wanted = set(ids)
        votes = {}
        for r in rows:
            if r["round"] == str(rnd) and r["item"] in wanted:
                votes.setdefault(r["agent_id"], {})[r["item"]] = r["vote"]
        return ym.measure({"votes": votes, "options": options, "gold": {i: items[i]["gold"] for i in ids}})

    def people_expected(ids):
        total = 0.0
        for i in ids:
            counts = items[i]["label_counter"]
            p = counts.get(items[i]["gold"], 0) / sum(counts.values())
            total += (1 - p) ** 8
        return "%.2f" % total

    bad = []
    print("round 1, by the human majority label")
    print("%-14s %5s %9s %9s %10s %11s %8s" % ("group", "pairs", "majority", "error phi", "all wrong", "pairs used", "people"))
    for g in GROUPS:
        ids = group_ids(g)
        r = measure(1, ids)
        gold, joint = r["gold"], r["joint_errors"]
        got = (len(ids), gold["majority_accuracy"], gold["mean_error_phi"], joint["all_wrong"],
               joint["pairs_used"], joint["pairs_possible"], people_expected(ids))
        print("%-14s %5d %9s %9s %10d %8d/%-2d %8s" % ((g,) + got))
        if got != EXPECTED_ROUND1[g]:
            bad.append("round 1 %s: %r, expected %r" % (g, got, EXPECTED_ROUND1[g]))
    for rnd, want in EXPECTED_LATER.items():
        got = {g: measure(rnd, group_ids(g))["joint_errors"]["all_wrong"] for g in GROUPS}
        print("round %d, all eight wrong: %s" % (rnd, ", ".join("%s %d" % (g, got[g]) for g in GROUPS)))
        if got != want:
            bad.append("round %d: %r, expected %r" % (rnd, got, want))
    if bad:
        for b in bad:
            print("MISMATCH", b)
        print("BY_CATEGORY_MISMATCH")
        return 1
    print("BY_CATEGORY_VERIFIED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
