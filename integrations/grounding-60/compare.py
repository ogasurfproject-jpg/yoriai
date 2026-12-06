"""Your judges on grounding 60, measured against the 50 people who judged the same 60 answers.

  pip install yoriai
  python3 compare.py promptfoo results.json        a run of promptfooconfig.yaml (promptfoo eval -o results.json)
  python3 compare.py inspect LOG.json              a run of grounding60.py (--log-format json, or inspect log dump)
  python3 compare.py ... --out answer.json         also write the whole answer of yoriai-measure-v2
  python3 compare.py ... --publish --out answer.json
                                                   measure at https://yoriai-ai.com instead, record it in the public
                                                   log, publish the answer (never the votes) with a badge, and keep
                                                   the answer with its signed receipt in answer.json

Each answer is a question, named by its id (G01 to G60). The gold answer of a question is what most of the
50 people chose, read as pass (Supported) or fail (Not supported or Contradicted); G45 and G46, where people
split evenly, have none. The people's counts are given to the measure as its reference, so the answer also
says how many people the judges' independence is worth.

Without --publish nothing is sent anywhere. With it, the votes go to the service, which keeps only salted
commitments to them in its log; the answer is published and cannot be withdrawn, and its salt becomes public,
so whoever can guess every vote table could test a guess against the log (LOG.md, section 9).
"""
import json
import sys
from pathlib import Path

import yoriai

HERE = Path(__file__).resolve().parent
# How each tool writes a verdict, and which of the people's labels it stands for.
TOOLS = {
    "promptfoo": {"pass": "pass", "fail": "fail"},
    "inspect": {"pass": "C", "fail": "I"},
}


def people():
    with open(HERE / "people.json", encoding="utf-8") as f:
        return json.load(f)["counts"]


def votes_of(tool, path):
    if tool == "promptfoo":
        return yoriai.from_promptfoo(path, "id")["votes"]
    return yoriai.from_inspect(path)["votes"]


def first_epoch(votes):
    """Inspect names a sample <id>#<epoch> when a run has several epochs: keep epoch 1, named <id>."""
    if not any("#" in q for v in votes.values() for q in v):
        return votes, False
    kept = {}
    for voter, answers in votes.items():
        row = {q[:-2]: lb for q, lb in answers.items() if q.endswith("#1")}
        if row:
            kept[voter] = row
    return kept, True


def parse(argv):
    """(tool, path, out_path, publish), or None for a usage error."""
    pos, out_path, publish, i = [], None, False, 1
    while i < len(argv):
        a = argv[i]
        if a == "--out":
            if i + 1 >= len(argv):
                return None
            out_path, i = argv[i + 1], i + 2
            continue
        if a == "--publish":
            publish = True
        elif a.startswith("--"):
            return None
        else:
            pos.append(a)
        i += 1
    if len(pos) != 2 or pos[0] not in TOOLS or (publish and not out_path):
        return None
    return pos[0], pos[1], out_path, publish


def main(argv):
    got = parse(argv)
    if got is None:
        print(__doc__.strip())
        return 2
    tool, path, out_path, publish = got
    if not Path(path).is_file():
        print("no such file: " + path)
        return 1
    labels = TOOLS[tool]
    try:
        votes, trimmed = first_epoch(votes_of(tool, path))
    except ValueError as e:
        print("refused: %s" % e)
        return 1
    counts = people()
    asked = sorted({q for v in votes.values() for q in v})
    unknown = [q for q in asked if q not in counts]
    if unknown:
        print("these questions are not grounding 60 items: " + ", ".join(unknown[:5]))
        print("(promptfoo: run promptfooconfig.yaml of this folder; Inspect: run grounding60.py)")
        return 1
    gold, reference = {}, {}
    for q in asked:
        c = counts[q]
        yes = c["supported"]
        no = c["not_supported"] + c["contradicted"]
        reference[q] = {labels["pass"]: yes, labels["fail"]: no}
        if yes != no:
            gold[q] = labels["pass"] if yes > no else labels["fail"]
    request = {"votes": votes, "gold": gold, "reference": reference}
    try:
        answer = yoriai.measure(request, publish=publish)
    except (RuntimeError, OSError) as e:
        print("not published: %s" % e)
        return 1
    if "error" in answer:
        print("refused: " + answer["error"])
        return 1
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(json.dumps(answer, ensure_ascii=False, indent=2) + "\n")
    g, j, r = answer["gold"], answer["joint_errors"], answer.get("reference", {})
    print("judges: %d   questions: %d%s" % (answer["voters"], answer["questions"],
                                           "   (epoch 1 of each sample)" if trimmed else ""))
    print(answer["reading"])
    print("")
    print("accuracy against the people's majority (%d questions with gold):" % g["questions"])
    for name, acc in sorted(g["accuracy"].items()):
        print("  %-40s %s" % (name, acc))
    print("  %-40s %s" % ("majority of the judges", g["majority_accuracy"]))
    print("all judges wrong together: %d of %d questions" % (j["all_wrong"], j["questions"]))
    p = r.get("people") or {}
    if p.get("reading"):
        print("")
        print("against the people: " + p["reading"])
    b = r.get("beyond_difficulty")
    if b and b["mean_error_phi"]["observed"] is not None and b["mean_error_phi"]["p97_5"] is not None:
        m = b["mean_error_phi"]
        print("error correlation %s; the people's difficulty alone explains %s to %s (95%%, %d draws, %s as large)"
              % (m["observed"], m["p2_5"], m["p97_5"], m["draws_with_value"], m["as_extreme"]))
    if publish:
        pb = answer["receipt"]["published"]
        print("")
        print("published, and checked against the log: " + pb["page"])
        print("badge for a README: " + pb["markdown"])
        print("the answer and its receipt: " + out_path)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
