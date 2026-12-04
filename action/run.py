"""The step behind action.yml: measure, write the answer, the outputs and the job summary, and decide pass or fail.

Always exits 0 once it has written its outputs, so they survive; the next step of the action fails the job when
passed is not true (a failing composite step would leave the outputs empty). Inputs come as YORIAI_* variables.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "packages", "python", "src"))
import yoriai  # noqa: E402  the package's interface over this repository's reference implementation
from yoriai.__main__ import _input  # noqa: E402


def env(name, default=""):
    return os.environ.get(name, default).strip()


def output(pairs):
    path = os.environ.get("GITHUB_OUTPUT")
    lines = "".join("%s=%s\n" % (k, str(v).replace("\n", " ")) for k, v in pairs.items())
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(lines)
    else:
        sys.stdout.write(lines)


def summary(text):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(text + "\n")
    else:
        print(text)


def number(s, name):
    try:
        return float(s)
    except ValueError:
        raise ValueError("%s must be a number, got %r" % (name, s))


def run():
    opts = {"--voter": env("YORIAI_VOTER_COLUMN", "voter"), "--question": env("YORIAI_QUESTION_COLUMN", "question"),
            "--label": env("YORIAI_LABEL_COLUMN", "label")}
    if env("YORIAI_GOLD"):
        opts["--gold"] = env("YORIAI_GOLD")
    out_path = env("YORIAI_OUT", "yoriai-answer.json") or "yoriai-answer.json"
    receipt = env("YORIAI_RECEIPT", "false").lower() == "true"
    min_ev = number(env("YORIAI_MIN_EFFECTIVE_VOTERS"), "min-effective-voters") if env("YORIAI_MIN_EFFECTIVE_VOTERS") else None
    min_kish = number(env("YORIAI_MIN_KISH"), "min-kish-effective-voters") if env("YORIAI_MIN_KISH") else None
    answer = yoriai.measure(_input(env("YORIAI_VOTES"), opts), receipt=receipt)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(answer, f, ensure_ascii=False, indent=2)
        f.write("\n")
    if "error" in answer:
        return {"passed": "false", "why": "the input was refused: " + str(answer["error"]), "answer": out_path}, None
    g = answer.get("gold") if isinstance(answer.get("gold"), dict) else {}
    ev, kish = answer.get("effective_voters"), g.get("kish_effective_voters")
    res = {"effective-voters": ev or "", "voters": answer.get("voters", ""), "kish-effective-voters": kish or "",
           "majority-accuracy": g.get("majority_accuracy") or "", "answer": out_path,
           "receipt-index": (answer.get("receipt") or {}).get("index", "") if receipt else ""}
    fails = []
    if min_ev is not None and (ev is None or float(ev) < min_ev):
        fails.append("effective judges %s, below %s" % (ev, env("YORIAI_MIN_EFFECTIVE_VOTERS")))
    if min_kish is not None and (kish is None or float(kish) < min_kish):
        fails.append("Kish's effective judges %s, below %s" % (kish if kish is not None else "not available (needs gold)", env("YORIAI_MIN_KISH")))
    res["passed"] = "false" if fails else "true"
    res["why"] = "; ".join(fails)
    return res, answer


def main():
    try:
        res, answer = run()
    except (ValueError, OSError, RuntimeError, KeyError) as e:
        res, answer = {"passed": "false", "why": "%s: %s" % (type(e).__name__, e)}, None
    output(res)
    lines = ["### YORIAI effective judges", ""]
    if answer is None:
        lines.append("Not measured: " + res["why"])
    else:
        g = answer.get("gold") if isinstance(answer.get("gold"), dict) else {}
        lines += ["| | |", "|---|---|",
                  "| Effective judges (label-free) | **%s** of %s |" % (answer.get("effective_voters"), answer.get("voters")),
                  "| What the questions alone explain (item baseline) | %s (95%% %s to %s) |" % (
                      answer["item_baseline"]["mean"], answer["item_baseline"]["p2_5"], answer["item_baseline"]["p97_5"])
                  if isinstance(answer.get("item_baseline"), dict) else "| Item baseline | n/a |",
                  "| Questions | %s |" % answer.get("questions")]
        if g:
            lines += ["| Kish's effective judges (against gold) | %s |" % (g.get("kish_effective_voters") or "n/a (no error correlation to measure)"),
                      "| Majority accuracy / best single judge | %s / %s |" % (g.get("majority_accuracy"), g.get("best_single_accuracy"))]
        if res.get("receipt-index") != "":
            lines += ["| Public log | entry %s, receipt checked here |" % res["receipt-index"]]
        lines += ["", answer.get("reading", ""), "",
                  "**Passed.**" if res["passed"] == "true" else "**Failed:** " + res["why"],
                  "", "yoriai-measure-v2 (%s). Every number is fixed by [SPEC.md](https://github.com/ogasurfproject-jpg/yoriai/blob/main/SPEC.md)." % yoriai.__version__]
    summary("\n".join(lines))
    print(("YORIAI_PASSED " if res["passed"] == "true" else "YORIAI_FAILED ") + (res.get("why") or str(res.get("effective-voters", ""))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
