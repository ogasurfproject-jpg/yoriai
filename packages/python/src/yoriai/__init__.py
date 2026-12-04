"""YORIAI: how many independent judgements a panel of AI judges holds.

    import yoriai
    answer = yoriai.measure({"votes": {"judge-a": {"q1": "yes", "q2": "no"},
                                       "judge-b": {"q1": "yes", "q2": "yes"}}})
    answer["effective_voters"]

measure() is offline: it runs the reference implementation of yoriai-measure-v2 that ships in this package and
sends nothing anywhere. measure(..., receipt=True) asks https://yoriai-ai.com to measure the same input and record
it in the public measurement log (yoriai-log-v1), then checks the signed receipt here, including that the answer is
what this package computes; the input leaves your machine only in that case.

The files under yoriai/_repo are the repository's own (https://github.com/ogasurfproject-jpg/yoriai), byte for
byte, at the commit _repo/VENDORED.json names; `python -m yoriai provenance` checks every SHA-256, and
`python -m yoriai selftest` runs the repository's conformance checkers on them. Standard library only.
"""
import csv
import hashlib
import importlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

__version__ = "0.16.0"
SPEC = "yoriai-measure-v2"
BASE = "https://yoriai-ai.com"
__all__ = ["measure", "verify_receipt", "verify_witness", "votes_from_rows", "read_rows", "selftest", "provenance",
           "REPO", "SPEC", "BASE", "__version__"]

_HERE = os.path.dirname(os.path.abspath(__file__))
# Installed: the vendored copy beside this file. From a checkout of the repository: the repository itself.
REPO = os.path.join(_HERE, "_repo")
if not os.path.isdir(REPO):
    REPO = os.path.normpath(os.path.join(_HERE, "..", "..", "..", ".."))
_PY = os.path.join(REPO, "python")


def _ref(name):
    """A reference module of _repo/python, loaded the way the repository's own scripts load it."""
    if _PY not in sys.path:
        sys.path.insert(0, _PY)
    return importlib.import_module(name)


def measure(args, receipt=False, base=BASE, timeout=120):
    """The answer of yoriai-measure-v2 for args (the JSON the service takes: votes, and optionally options,
    abstain_labels, seed, gold, reference, witnesses). An answer with an "error" key is a refusal.

    receipt=True: the same input goes to base/measure, the answer comes back with a signed receipt from the
    public log, and the receipt is checked here (signature, leaf, inclusion in the signed head, the input and
    answer it commits to, and the answer computed again). Raises RuntimeError when any check fails."""
    if not receipt:
        return _ref("yoriai_measure").measure(args)
    body = dict(args)
    body["receipt"] = True
    answer = _post(base.rstrip("/") + "/measure", body, timeout)
    if "error" in answer:
        return answer
    rec = answer.get("receipt")
    if not isinstance(rec, dict):
        raise RuntimeError("the service answered without a receipt")
    failed = [c for c in verify_receipt(rec, request=body, answer=answer) if not c["ok"]]
    if failed:
        raise RuntimeError("the receipt does not check: " + "; ".join("%s (%s)" % (c["check"], c["why"]) for c in failed))
    return answer


def verify_receipt(receipt, request=None, answer=None, key=None):
    """Checks a receipt of the public log on its own, against the log key pinned in this package (or key). With the
    request and the answer it also checks that they are the ones the receipt commits to, and computes the answer
    again. Returns a list of {"check", "ok", "why"}, in the order of the reference checkers."""
    yl = _ref("yoriai_log")
    key = key or yl._pinned_key()
    rows = yl.check_receipt(receipt, key=key, request=request, answer=answer)
    return [{"check": n, "ok": ok, "why": why} for n, ok, why in rows]


def verify_witness(record, expect=None, attestors=None):
    """Checks a witnessed model call (yoriai-witness-v1): the attestor's signature over the provider's own reply,
    against the attestor addresses pinned in this package. expect: {"provider", "model", "system", "user"} to insist
    on. Returns the reference checker's result: {"checks": [(name, ok, why)], "reply": ..., "after_block": ...}."""
    yw = _ref("yoriai_witness")
    if attestors is None:
        attestors = yw.load_attestors(yw.ATTESTORS_FILE)
    return yw.check_witness(record, attestors, expect)


def read_rows(path):
    """Rows of a CSV file (with a header) or a JSON Lines file, as dictionaries."""
    with open(path, encoding="utf-8-sig", newline="") as f:
        if path.lower().endswith((".jsonl", ".ndjson")):
            return [json.loads(line) for line in f if line.strip()]
        return list(csv.DictReader(f))


def votes_from_rows(rows, voter="voter", question="question", label="label"):
    """The votes object from long-format rows, one per judgement: {voter: {question: label}}. A row with an empty
    label is no answer. The same voter answering the same question twice is an error."""
    votes = {}
    for k, r in enumerate(rows):
        try:
            v, q, lb = r[voter], r[question], r[label]
        except KeyError as e:
            raise ValueError("row %d has no column %s (columns: %s)" % (k + 1, e, ", ".join(map(str, r))))
        if lb is None or str(lb) == "":
            continue
        v, q = str(v), str(q)
        if q in votes.get(v, {}):
            raise ValueError("voter %r answered question %r twice" % (v, q))
        votes.setdefault(v, {})[q] = str(lb)
    return votes


def selftest():
    """Runs the repository's own conformance checkers (vectors/check_python.py) on the files of this package.
    Returns (passed, output)."""
    p = subprocess.run([sys.executable, os.path.join(REPO, "vectors", "check_python.py")], capture_output=True,
                       text=True, stdin=subprocess.DEVNULL)
    out = (p.stdout + p.stderr).strip()
    return p.returncode == 0 and out.splitlines()[-1:] == ["VECTORS_PASS"], out


def provenance():
    """The commit the vendored files come from and, for each, whether its bytes still have the SHA-256 recorded
    when the package was built. Returns {"commit", "files", "mismatched", "missing"}."""
    path = os.path.join(REPO, "VENDORED.json")
    if not os.path.exists(path):
        return {"commit": None, "files": 0, "mismatched": [], "missing": [], "note": "running from a checkout"}
    doc = json.load(open(path, encoding="utf-8"))
    bad, missing = [], []
    for rel, want in sorted(doc["files"].items()):
        p = os.path.join(REPO, *rel.split("/"))
        if not os.path.exists(p):
            missing.append(rel)
        elif hashlib.sha256(open(p, "rb").read()).hexdigest() != want:
            bad.append(rel)
    return {"commit": doc["commit"], "repository": doc["repository"], "files": len(doc["files"]),
            "mismatched": bad, "missing": missing}


def _post(url, body, timeout):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={
        "content-type": "application/json", "accept": "application/json", "user-agent": "yoriai-python/" + __version__})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            return json.loads(text)
        except ValueError:
            raise RuntimeError("HTTP %d from %s: %s" % (e.code, url, text[:300]))
