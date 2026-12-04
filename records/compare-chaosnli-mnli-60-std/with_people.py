"""Measure this record's judges against the 100 people of each pair (YORIAI 0.13.0, spec section 6c).

From the repository root, Python 3.9 or later, standard library only, no network:

  python3 records/compare-chaosnli-mnli-60-std/with_people.py

It checks publish/definition.json and publish/votes.csv against publish/SHA256SUMS, then runs python/yoriai_measure.py
on each round with the human majority as gold and the 100 human labels of each pair as reference. The seed text of
round r is the record's own, yoriai-compare-v2|<election id>|round<r> (spec section 9b), so every number below is
fixed. It compares the numbers with the ones in the README and ends with WITH_PEOPLE_VERIFIED (about a minute).

people_equivalent: how many persons, each drawing every answer from a pair's 100 labels, hold as much independent
judgement as the eight judges. beyond_difficulty: each judge's errors are shuffled among pairs that are about as hard
for people (tenths of the share of people who disagree with the majority); the draws show how much shared error that
difficulty explains. human_support: how many of the 100 people gave the answer a judge got wrong.
"""
import collections
import csv
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "publish")
sys.path.insert(0, os.path.join(HERE, "..", "..", "python"))
import yoriai_measure as ym  # noqa: E402

ELECTION = "yoriai-20261201-b6cd7232"
# round -> (people_equivalent, same-size people mean, observed phi, phi expected from difficulty, its p97_5, draws as extreme,
#           all eight wrong, expected from difficulty, Kish observed, Kish expected, rank correlation, errors,
#           mean share of people giving the judge's wrong answer, lockstep pairs)
EXPECTED = {
    1: ("2.528", "4.203", "0.498", "0.019", "0.071", 0, 7, "0.029", "1.782", "7.206", "-0.054", 193, "0.264", 6),
    2: ("2.598", "4.203", "0.489", "0.025", "0.076", 0, 8, "0.052", "1.810", "6.948", "0.024", 200, "0.264", 7),
    3: ("2.412", "4.195", "0.528", "0.012", "0.064", 0, 7, "0.029", "1.703", "7.551", "0.030", 192, "0.270", 7),
}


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
    items = defn["items"]
    options = [o["id"] for o in defn["options"]]
    gold = {it["id"]: it["gold"] for it in items}
    reference = {it["id"]: it["label_counter"] for it in items}
    bad = []
    for rnd in (1, 2, 3):
        votes = collections.defaultdict(dict)
        for r in rows:
            if r["round"] == str(rnd):
                votes[r["agent_id"]][r["item"]] = r["vote"]
        out = ym.measure({"votes": dict(votes), "options": options, "gold": gold, "reference": reference,
                          "seed": "yoriai-compare-v2|%s|round%d" % (ELECTION, rnd)})
        ref = out["reference"]
        P, B, H = ref["people"], ref["beyond_difficulty"], ref["human_support"]
        got = (P["people_equivalent"], P["same_size"]["mean"], B["mean_error_phi"]["observed"], B["mean_error_phi"]["mean"],
               B["mean_error_phi"]["p97_5"], B["mean_error_phi"]["as_extreme"], B["all_wrong"]["observed"], B["all_wrong"]["mean"],
               B["kish_effective_voters"]["observed"], B["kish_effective_voters"]["mean"], B["rank_correlation"],
               H["errors"], H["mean_share"], H["lockstep_questions"])
        print("round %d: the eight judges are worth %s persons (eight persons: %s); error phi %s, from difficulty %s (95%% up to %s, "
              "%d of 2000 draws as high); all eight wrong %d, from difficulty %s; Kish %s, from difficulty %s; rank correlation "
              "%s; %d wrong answers, on average %s of people gave them; %d pairs wrong in lockstep" % ((rnd,) + got))
        if got != EXPECTED[rnd]:
            bad.append("round %d: %r, expected %r" % (rnd, got, EXPECTED[rnd]))
    if bad:
        for b in bad:
            print("MISMATCH", b)
        print("WITH_PEOPLE_MISMATCH")
        return 1
    print("WITH_PEOPLE_VERIFIED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
