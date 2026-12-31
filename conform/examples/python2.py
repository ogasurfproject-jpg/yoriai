# SPDX-License-Identifier: Apache-2.0
"""python/yoriai_council.py and python/yoriai_clause2.py behind the commands of conform/CONTRACT.md that conform/conform2.mjs uses:

  node conform/conform2.mjs python3 conform/examples/python2.py
"""
import hashlib
import json
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "python"))
import yoriai_clause2 as y2  # noqa: E402
import yoriai_council as yc  # noqa: E402


def refuse(why):
    sys.stdout.write("REFUSED %s\n" % str(why).split("\n")[0])
    sys.exit(1)


def raw(path):
    with open(path, "rb") as f:
        return f.read()


def as_bytes(f):
    return f.encode("utf-8") if isinstance(f, str) else f


def main(verb, a):
    if verb == "record":
        b = raw(a[0])
        b.decode("utf-8")
        q, judges = yc.question_of(yc.parsed(b)), json.loads(raw(a[1]))
        answers = dict(((x["judge"], x["item"], x["turn"]), x["answer"]) for x in json.loads(raw(a[2])))
        f = as_bytes(yc.file_of(yc.record_of(q, judges, answers)))
        open(a[3], "wb").write(f)
        print("RECORD " + hashlib.sha256(f).hexdigest())
    elif verb == "clause":
        print("CLAUSE " + y2.fingerprint(y2.read(a[0], y2.clause_of)))
    elif verb == "statements":
        c = y2.read(a[0], y2.clause_of)
        s = y2.read(a[1], lambda x: y2.statements_of(x, c))
        q = y2.question_for(c, s)
        open(a[2], "wb").write(as_bytes(yc.compact(q)))
        print("STATEMENTS %s\nQUESTION %s" % (y2.fingerprint(s), y2.fingerprint(q)))
    elif verb == "ruling":
        c = y2.read(a[0], y2.clause_of)
        s = y2.read(a[1], lambda x: y2.statements_of(x, c))
        b = raw(a[2])
        f = as_bytes(y2.file_of(y2.ruling_of(c, s, b.decode("utf-8"))))
        open(a[3], "wb").write(f)
        print("RULING " + hashlib.sha256(f).hexdigest())
    else:
        sys.stderr.write("not a command: %s\n" % verb)
        sys.exit(2)


if __name__ == "__main__":
    try:
        main(sys.argv[1], sys.argv[2:])
    except Exception as e:  # noqa: BLE001  every refusal of the program, whatever its kind, is a refusal here
        refuse(e)
