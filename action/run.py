"""The step behind action.yml: measure, write the answer, the outputs and the job summary, and decide pass or fail.

Always exits 0 once it has written its outputs, so they survive; the next step of the action fails the job when
passed is not true (a failing composite step would leave the outputs empty). Inputs come as YORIAI_* variables.
With previous, the earlier answer is read before the new one is written, so both may be the same path; with readme,
the text between <!-- yoriai-badge --> and <!-- /yoriai-badge --> becomes the badge of the new publication.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "packages", "python", "src"))
import yoriai  # noqa: E402  the package's interface over this repository's reference implementation
from yoriai.__main__ import _input  # noqa: E402

BADGE_START, BADGE_END = "<!-- yoriai-badge -->", "<!-- /yoriai-badge -->"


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


def load_previous(path):
    """The earlier answer at path, or None with the reason it is not used."""
    if not path:
        return None, ""
    if not os.path.exists(path):
        return None, "No earlier answer at `%s` yet, so nothing to compare with this time." % path
    try:
        with open(path, encoding="utf-8") as f:
            prev = json.load(f)
    except (OSError, ValueError) as e:
        return None, "The earlier answer `%s` could not be read (%s), so nothing was compared." % (path, e)
    if not isinstance(prev, dict) or "error" in prev or "effective_voters" not in prev:
        return None, "`%s` is not an answer of yoriai-measure-v2, so nothing was compared." % path
    return prev, ""


def put_badge(path, markdown):
    """Writes the badge between the markers of path. Returns why it did not, or an empty string."""
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except OSError as e:
        return "The badge was not written: %s." % e
    i = text.find(BADGE_START)
    j = text.find(BADGE_END, i + len(BADGE_START)) if i >= 0 else -1
    if i < 0 or j < 0:
        return "The badge was not written: `%s` has no `%s` ... `%s`." % (path, BADGE_START, BADGE_END)
    new = text[:i + len(BADGE_START)] + markdown + text[j:]
    if new != text:
        with open(path, "w", encoding="utf-8") as f:
            f.write(new)
    return ""


def run():
    opts = {"--voter": env("YORIAI_VOTER_COLUMN", "voter"), "--question": env("YORIAI_QUESTION_COLUMN", "question"),
            "--label": env("YORIAI_LABEL_COLUMN", "label")}
    if env("YORIAI_GOLD"):
        opts["--gold"] = env("YORIAI_GOLD")
    for name, flag in (("YORIAI_FROM", "--from"), ("YORIAI_QUESTION_VAR", "--question-var"), ("YORIAI_SCORERS", "--scorers")):
        if env(name):
            opts[flag] = env(name)
    out_path = env("YORIAI_OUT", "yoriai-answer.json") or "yoriai-answer.json"
    publish = env("YORIAI_PUBLISH", "false").lower() == "true"
    receipt = publish or env("YORIAI_RECEIPT", "false").lower() == "true"
    min_ev = number(env("YORIAI_MIN_EFFECTIVE_VOTERS"), "min-effective-voters") if env("YORIAI_MIN_EFFECTIVE_VOTERS") else None
    min_kish = number(env("YORIAI_MIN_KISH"), "min-kish-effective-voters") if env("YORIAI_MIN_KISH") else None
    max_drop = number(env("YORIAI_MAX_DROP"), "max-drop") if env("YORIAI_MAX_DROP") else None
    previous, note = load_previous(env("YORIAI_PREVIOUS"))  # before the answer is written: out may be the same file
    notes = [note] if note else []
    answer = yoriai.measure(_input(env("YORIAI_VOTES"), opts), receipt=receipt, publish=publish,
                            base=env("YORIAI_BASE", yoriai.BASE) or yoriai.BASE)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(answer, f, ensure_ascii=False, indent=2)
        f.write("\n")
    if "error" in answer:
        return {"passed": "false", "why": "the input was refused: " + str(answer["error"]), "answer": out_path}, None, None, None, notes
    g = answer.get("gold") if isinstance(answer.get("gold"), dict) else {}
    ev, kish = answer.get("effective_voters"), g.get("kish_effective_voters")
    rec = answer.get("receipt") if isinstance(answer.get("receipt"), dict) else {}
    pb = rec.get("published") if isinstance(rec.get("published"), dict) else {}
    cmp = yoriai.compare(previous, answer) if previous is not None else None
    res = {"effective-voters": ev or "", "voters": answer.get("voters", ""), "kish-effective-voters": kish or "",
           "majority-accuracy": g.get("majority_accuracy") or "", "answer": out_path,
           "receipt-index": rec.get("index", "") if receipt else "",
           "published-page": pb.get("page", "") if publish else "", "badge-markdown": pb.get("markdown", "") if publish else "",
           "previous-effective-voters": previous.get("effective_voters", "") if previous is not None else "",
           "change": "%+.3f" % cmp["change"] if cmp is not None and cmp["change"] is not None else ""}
    fails = []
    if min_ev is not None and (ev is None or float(ev) < min_ev):
        fails.append("effective judges %s, below %s" % (ev, env("YORIAI_MIN_EFFECTIVE_VOTERS")))
    if min_kish is not None and (kish is None or float(kish) < min_kish):
        fails.append("Kish's effective judges %s, below %s" % (kish if kish is not None else "not available (needs gold)", env("YORIAI_MIN_KISH")))
    if max_drop is not None and cmp is not None and cmp["change"] is not None and -cmp["change"] > max_drop:
        fails.append("effective judges fell by %.3f since the earlier answer (%s to %s), more than %s"
                     % (-cmp["change"], previous.get("effective_voters"), ev, env("YORIAI_MAX_DROP")))
    if env("YORIAI_README"):
        if not publish:
            notes.append("`readme` needs `publish: true`; the badge was not written.")
        else:
            why = put_badge(env("YORIAI_README"), res["badge-markdown"])
            notes.append(why or "The badge in `%s` now shows this publication; commit the file to keep it." % env("YORIAI_README"))
    res["passed"] = "false" if fails else "true"
    res["why"] = "; ".join(fails)
    return res, answer, previous, cmp, notes


def main():
    try:
        res, answer, previous, cmp, notes = run()
    except (ValueError, OSError, RuntimeError, KeyError) as e:
        res, answer, previous, cmp, notes = {"passed": "false", "why": "%s: %s" % (type(e).__name__, e)}, None, None, None, []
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
        if res.get("published-page"):
            lines += ["| Published | [%s](%s), checked against the log |" % (res["published-page"], res["published-page"])]
        if cmp is not None:
            lines += ["", "#### Against the earlier answer", "", "| | earlier | now | change |", "|---|---|---|---|"]
            lines += ["| %s | %s | %s | %s |" % (r["name"], r["before"], r["after"], r["change"]) for r in cmp["rows"]]
            if not cmp["same_questions"]:
                lines += ["", "The two answers tallied different questions; effective judges depend on the questions, so read the change with care."]
        if res.get("badge-markdown"):
            lines += ["", res["badge-markdown"]]
        lines += [""] + ["%s" % n for n in notes] + ["", answer.get("reading", ""), "",
                  "**Passed.**" if res["passed"] == "true" else "**Failed:** " + res["why"],
                  "", "yoriai-measure-v2 (%s). Every number is fixed by [SPEC.md](https://github.com/ogasurfproject-jpg/yoriai/blob/main/SPEC.md)." % yoriai.__version__]
    summary("\n".join(lines))
    print(("YORIAI_PASSED " if res["passed"] == "true" else "YORIAI_FAILED ") + (res.get("why") or str(res.get("effective-voters", ""))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
