"""Writes tests.csv and people.json of this folder from the published grounding 60 dataset.

  python3 make.py           write both files from ../../datasets/grounding-60-en/
  python3 make.py --check   fail unless both files are exactly what make.py writes

Standard library only. The dataset's own files stay the record: questions.json (the 60 items) and
people_counts.json (how many of the 50 counted people chose each label). This script only reshapes them
for evaluation tools and changes no text and no count.
"""
import csv
import io
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parent.parent / "datasets" / "grounding-60-en"
LABELS = ("supported", "not_supported", "contradicted")


def build():
    with open(DATA / "questions.json", encoding="utf-8") as f:
        questions = json.load(f)
    with open(DATA / "people_counts.json", encoding="utf-8") as f:
        people = json.load(f)
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(["id", "source", "answer"])
    for item in questions["items"]:
        text = item["text"]
        if not text.startswith("Source: ") or text.count("\nAnswer: ") != 1:
            raise SystemExit("unexpected item text: " + item["id"])
        source, answer = text[len("Source: "):].split("\nAnswer: ")
        w.writerow([item["id"], source, answer])
    counts = {}
    for qid in sorted(people["items"]):
        c = people["items"][qid]["counts"]
        if set(c) - set(LABELS):
            raise SystemExit("unexpected label in people_counts.json: " + qid)
        counts[qid] = {lb: int(c.get(lb, 0)) for lb in LABELS}
    ids = [item["id"] for item in questions["items"]]
    if sorted(ids) != sorted(counts):
        raise SystemExit("questions.json and people_counts.json name different items")
    doc = {
        "source": "datasets/grounding-60-en (CC BY 4.0, YORIAI, Yakumo Co., Ltd.): people_counts.json, the counted ballots of 50 people recruited on Prolific",
        "labels": list(LABELS),
        "counts": counts,
    }
    return out.getvalue(), json.dumps(doc, indent=2, ensure_ascii=False) + "\n"


def main(argv):
    tests, people = build()
    if argv[1:] == ["--check"]:
        bad = [name for name, text in (("tests.csv", tests), ("people.json", people))
               if not (HERE / name).exists() or (HERE / name).read_text(encoding="utf-8") != text]
        if bad:
            print("GROUNDING60_FILES_DIFFER: " + ", ".join(bad))
            return 1
        print("GROUNDING60_FILES_MATCH")
        return 0
    if argv[1:]:
        print(__doc__.strip())
        return 2
    (HERE / "tests.csv").write_text(tests, encoding="utf-8")
    (HERE / "people.json").write_text(people, encoding="utf-8")
    print("GROUNDING60_FILES_WRITTEN")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
