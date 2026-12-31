"""Run python/yoriai_clause.py against vectors/clause-v1.json (yoriai-clause-v1, CLAUSE.md): python3 vectors/check_clause_python.py

Each case goes through the commands as a user types them (read, question, ruling, --check) and through the functions behind them, as
vectors/check_clause_js.mjs does with portable/clause.mjs; both have to give what the file says."""
import base64
import contextlib
import io
import json
import os
import re
import shutil
import sys
import tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_clause as ycl  # noqa: E402
import yoriai_council as yc  # noqa: E402

MARK = re.compile(r"^(CLAUSE |RULING |RULING_[A-Z]+ |heard first: |Decided: |Not decided\. )")


def why(doc, message):
    return next((k for k, r in doc["reasons"].items() if re.search(r, message)), "unknown: " + message)


def data(c, k):
    return base64.b64decode(c[k + "_base64"]) if k + "_base64" in c else c[k].encode("utf-8")


def record_for(doc, c, q, judges):
    """The record of a case: its own bytes, or made from the answers in it, judge by judge, item by item, as listed and turned."""
    if "record" in c:
        return c["record"].encode("utf-8")
    answers = {}
    for j, given in zip(judges, c["answers"]):
        for k, (content, end) in enumerate(given):
            item, turn = q["items"][k // 2], k % 2
            a = dict(doc["answer"], content=content, finish_reason=end, request_sha256=yc.sha(yc.request_of(q, item, turn)))
            if end == "length":
                a["tokens"] = [1] * 512
            answers[j["name"], item["id"], turn] = a
    return yc.file_of(yc.record_of(q, judges, answers))


def cli(argv):
    said, err = [], io.StringIO()
    with contextlib.redirect_stderr(err):
        code = ycl.main(argv, say=lambda line: said.append(str(line)))
    lines = "\n".join(said).split("\n")
    message = err.getvalue().strip()
    message = message[len("STOP: "):] if message.startswith("STOP: ") else message
    if code == 1:
        message = re.sub(r"^\w+ ", "", next((l for l in lines if l.startswith("COUNCIL_DIFFERS ")), next((l for l in lines if l.startswith("RULING_DIFFERS ")), "")))
    return code, message, lines


def run_case(doc, c, tmp):
    at, got = (lambda f: os.path.join(tmp, f)), {}
    with open(at("clause.json"), "wb") as f:
        f.write(data(c, "clause"))
    code, message, lines = cli(["read", at("clause.json")])
    got["read_exit"] = code
    if code != 0:
        return dict(got, stage="clause", why=why(doc, message))
    got["read_sha256"] = yc.sha("\n".join(lines))
    cl = ycl.read(at("clause.json"), ycl.clause_of)
    got["clause_sha256"] = ycl.fingerprint(cl)
    with open(at("statements.json"), "wb") as f:
        f.write(data(c, "statements"))
    code, message, lines = cli(["question", at("clause.json"), at("statements.json")])
    got["question_exit"] = code
    if code != 0:
        return dict(got, stage="statements", why=why(doc, message))
    s = ycl.read(at("statements.json"), lambda x: ycl.statements_of(x, cl))
    q = ycl.question_for(cl, s)
    got.update(statements_sha256=ycl.fingerprint(s), question_sha256=ycl.fingerprint(q), question_file_sha256=yc.sha("\n".join(lines)))
    raw = record_for(doc, c, q, cl["judges"])
    got["record_sha256"] = yc.sha(raw)
    with open(at("record.json"), "wb") as f:
        f.write(raw)
    if os.path.exists(at("ruling.json")):
        os.replace(at("ruling.json"), at("ruling.old"))
    code, message, lines = cli(["ruling", at("clause.json"), at("statements.json"), at("record.json"), "--out", at("ruling.json")])
    got["ruling_exit"] = code
    if code != 0:
        return dict(got, stage="record", why=why(doc, message))
    file = open(at("ruling.json"), "rb").read()
    got.update(ruling_sha256=yc.sha(file), decision=json.loads(file.decode("utf-8"))["decision"], marks=[l for l in lines if MARK.match(l)])
    if "check" not in c:
        return dict(got, stage="done")
    with open(at("other.json"), "wb") as f:
        f.write(file if c["check"] == "same" else c["check"].encode("utf-8"))
    code, message, lines = cli(["--check", at("other.json"), at("clause.json"), at("statements.json"), at("record.json"), "--draw", "0"])
    words = [l.split(" ")[0] for l in lines if re.match(r"^RULING_[A-Z]+ ", l)]
    return dict(got, stage="check", check_exit=code, check_word=words[-1] if words else None)


def run(path=os.path.join(HERE, "clause-v1.json")):
    doc, bad, tmp = json.load(open(path, encoding="utf-8")), [], tempfile.mkdtemp(prefix="yoriai-clause-vectors-")
    try:
        for c in doc["cases"]:
            try:
                got = run_case(doc, c, tmp)
            except Exception as e:  # noqa: BLE001  any failure of the program is a case that does not match
                got = {"error": "%s: %s" % (type(e).__name__, e)}
            if got != c["expected"]:
                bad.append(c["name"])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return len(doc["cases"]), bad


def lines():
    """A refusal for a character or a mark names the line that holds one of that kind (portable/clause_test.mjs has the same five)."""
    bad = []
    for t, kind, line in (("Pro\u00adduct\nDate\tWork\nMay\tprimer", "control character", 2), ("<s>\nb\nc\u200bd", "nobody sees", 3), ("a\u200b\n<s>", "nobody sees", 1), ("a\nb<s>", "change of speaker", 2), ("a\n\ud800", "half a character", 2)):
        try:
            ycl.text(t, "a text", 4000)
            said = ""
        except yc.Refused as e:
            said = str(e)
        if kind not in said or not said.endswith(", in line %d" % line):
            bad.append("the line of %a: %a" % (t, said))
    return bad


if __name__ == "__main__":
    total, bad = run(*sys.argv[1:2])
    bad += lines()
    print("python clause: %d of %d vectors match" % (total - len(bad), total))
    print("CLAUSE_VECTORS_FAIL %s" % "; ".join(bad[:10]) if bad else "CLAUSE_VECTORS_PASS")
    sys.exit(1 if bad else 0)
