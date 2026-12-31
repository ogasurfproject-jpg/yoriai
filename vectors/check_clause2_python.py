"""Run python/yoriai_clause2.py against vectors/clause-v2.json (yoriai-clause-v2, CLAUSE2.md): python3 vectors/check_clause2_python.py

The second program was written from CLAUSE2.md alone, with words of its own for each refusal, so a case is compared by where it ends
(clause, statements, record, done or check) and, where it goes on, by every fingerprint and the ruling, byte for byte."""
import base64
import hashlib
import json
import os
import sys
import tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_clause2 as y2  # noqa: E402
import yoriai_council as yc  # noqa: E402

KEYS = ("stage", "clause_sha256", "statements_sha256", "question_sha256", "record_sha256", "ruling_sha256", "decision", "check_word")


def data(c, k):
    return base64.b64decode(c[k + "_base64"]) if k + "_base64" in c else c[k].encode("utf-8")


def record_for(doc, c, q, judges):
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
    return yc.file_of(yc.record_of(q, judges, answers)).encode("utf-8") if isinstance(yc.file_of(yc.record_of(q, judges, answers)), str) else yc.file_of(yc.record_of(q, judges, answers))


def core(e):
    return {k: e[k] for k in KEYS if k in e}


def run_case(doc, c, tmp):
    at, got = (lambda f: os.path.join(tmp, f)), {}
    open(at("clause.json"), "wb").write(data(c, "clause"))
    try:
        cl = y2.read(at("clause.json"), y2.clause_of)
    except Exception as e:  # noqa: BLE001
        return dict(stage="clause", message=str(e))
    got["clause_sha256"] = y2.fingerprint(cl)
    open(at("statements.json"), "wb").write(data(c, "statements"))
    try:
        s = y2.read(at("statements.json"), lambda x: y2.statements_of(x, cl))
    except Exception as e:  # noqa: BLE001
        return dict(got, stage="statements", message=str(e))
    q = y2.question_for(cl, s)
    got.update(statements_sha256=y2.fingerprint(s), question_sha256=y2.fingerprint(q))
    raw = record_for(doc, c, q, cl["judges"])
    got["record_sha256"] = hashlib.sha256(raw).hexdigest()
    try:
        r = y2.ruling_of(cl, s, raw.decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        return dict(got, stage="record", message=str(e))
    f = y2.file_of(r)
    f = f.encode("utf-8") if isinstance(f, str) else f
    got.update(ruling_sha256=hashlib.sha256(f).hexdigest(), decision=r["decision"])
    if "check" not in c:
        return dict(got, stage="done")
    open(at("record.json"), "wb").write(raw)
    open(at("other.json"), "wb").write(f if c["check"] == "same" else c["check"].encode("utf-8"))
    said = []
    y2.main(["--check", at("other.json"), at("clause.json"), at("statements.json"), at("record.json"), "--draw", c.get("draw", "0")], say=said.append)
    words = [l.split(" ")[0] for l in "\n".join(map(str, said)).split("\n") if l.startswith("RULING_")]
    return dict(got, stage="check", check_word=words[-1] if words else "refused")


def run(path=os.path.join(HERE, "clause-v2.json"), report=None):
    doc, bad, rows = json.load(open(path, encoding="utf-8")), [], []
    tmp = tempfile.mkdtemp(prefix="yoriai-clause2-py-")
    for c in doc["cases"]:
        try:
            got = run_case(doc, c, tmp)
        except Exception as e:  # noqa: BLE001
            got = {"error": "%s: %s" % (type(e).__name__, e)}
        want = core(c["expected"])
        if want.get("check_word") not in (None, "RULING_FOLLOWS", "RULING_DIFFERS", "RULING_CHECKED"):
            want["check_word"] = "refused"
        if core(got) != want:
            bad.append(c["name"])
            rows.append({"name": c["name"], "js": want, "python": got})
    if report:
        json.dump(rows, open(report, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return len(doc["cases"]), bad


if __name__ == "__main__":
    total, bad = run(report=sys.argv[1] if len(sys.argv) > 1 else None)
    print("python clause v2: %d of %d vectors match" % (total - len(bad), total))
    print("CLAUSE2_VECTORS_FAIL %s" % "; ".join(bad[:10]) if bad else "CLAUSE2_VECTORS_PASS")
    sys.exit(1 if bad else 0)
