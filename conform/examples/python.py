# SPDX-License-Identifier: Apache-2.0
"""python/yoriai_council.py and python/yoriai_clause.py behind the command line of conform/CONTRACT.md:

  node conform/conform.mjs python3 conform/examples/python.py
"""
import contextlib
import io
import json
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "python"))
import yoriai_clause as ycl  # noqa: E402
import yoriai_council as yc  # noqa: E402

PINS = ("maker", "url", "size", "sha256", "module", "wasm_sha256")


def refuse(why):
    sys.stdout.write("REFUSED %s\n" % str(why).split("\n")[0])
    sys.exit(1)


def raw(path):
    with open(path, "rb") as f:
        return f.read()


def question(path):
    b = raw(path)
    b.decode("utf-8")
    return yc.question_of(yc.parsed(b))


def main(verb, a):
    if verb == "question":
        q = question(a[0])
        print("\n".join(["FINGERPRINT " + yc.fingerprint(q)] + ["REQUEST " + yc.sha(yc.request_of(q, i, t)) for i in q["items"] for t in (0, 1)]))
    elif verb == "request":
        q = question(a[0])
        if not (a[1].isdigit() and a[2] in ("0", "1") and int(a[1]) < len(q["items"])):
            refuse("no such item or turn")
        sys.stdout.buffer.write(yc.request_of(q, q["items"][int(a[1])], int(a[2])).encode("utf-8"))
    elif verb == "record":
        q, judges = question(a[0]), json.loads(raw(a[1]))
        answers = dict(((x["judge"], x["item"], x["turn"]), x["answer"]) for x in json.loads(raw(a[2])))
        f = yc.file_of(yc.record_of(q, judges, answers))
        with open(a[3], "wb") as w:
            w.write(f)
        print("RECORD " + yc.sha(f))
    elif verb == "check-record":
        b = raw(a[0])
        r = yc.recount(b)
        known = ycl.known_judges()
        for j in r["judges"]:
            k = known.get(j["name"])
            if k and any(k[p] != j[p] for p in PINS):
                refuse("%s is not the judge this program knows by that name" % j["name"])
        print("COUNTED " + yc.sha(b))
    elif verb == "clause":
        print("CLAUSE " + ycl.fingerprint(ycl.read(a[0], ycl.clause_of)))
    elif verb == "statements":
        c = ycl.read(a[0], ycl.clause_of)
        s = ycl.read(a[1], lambda x: ycl.statements_of(x, c))
        q = ycl.question_for(c, s)
        with open(a[2], "wb") as w:
            w.write(yc.compact(q).encode("utf-8") if isinstance(yc.compact(q), str) else yc.compact(q))
        print("STATEMENTS %s\nQUESTION %s" % (ycl.fingerprint(s), ycl.fingerprint(q)))
    elif verb == "ruling":
        said, err = [], io.StringIO()
        with contextlib.redirect_stderr(err):
            code = ycl.main(["ruling", a[0], a[1], a[2], "--out", a[3]], say=lambda line: said.append(str(line)))
        if code != 0:
            refuse(err.getvalue().strip() or "; ".join(l for l in said if "DIFFERS" in l))
        print("RULING " + yc.sha(raw(a[3])))
    else:
        sys.stderr.write("not a command: %s\n" % verb)
        sys.exit(2)


if __name__ == "__main__":
    try:
        main(sys.argv[1], sys.argv[2:])
    except (yc.Refused, ValueError, KeyError, TypeError, AttributeError, IndexError, RecursionError) as e:
        refuse(e)
