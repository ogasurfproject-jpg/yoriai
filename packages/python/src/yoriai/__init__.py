"""YORIAI: how many independent judgements a panel of AI judges holds.

    import yoriai
    answer = yoriai.measure({"votes": {"judge-a": {"q1": "yes", "q2": "no"},
                                       "judge-b": {"q1": "yes", "q2": "yes"}}})
    answer["effective_voters"]

measure() is offline: it runs the reference implementation of yoriai-measure-v2 that ships in this package and
sends nothing anywhere. measure(..., receipt=True) asks https://yoriai-ai.com to measure the same input and record
it in the public measurement log (yoriai-log-v1), then checks the signed receipt here, including that the answer is
what this package computes; the input leaves your machine only in that case. measure(..., publish=True) also
publishes the answer (never the input) with a badge for a README, and checks the publication against the log.
compare() puts two answers side by side, for a panel measured again a month later; select() says which judges to keep.
from_promptfoo(), from_inspect(), from_deepeval() and from_otel() read the judges' votes from a promptfoo results file, an
Inspect AI eval log, a DeepEval test run or OpenTelemetry data (yoriai-convert-v1), so a panel already run there can be
measured as it is.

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

__version__ = "0.16.27"
SPEC = "yoriai-measure-v2"
BASE = "https://yoriai-ai.com"
__all__ = ["measure", "details", "missing_note", "beside", "published", "compare", "select", "from_promptfoo", "from_inspect", "from_deepeval", "from_otel", "verify_receipt", "verify_witness",
           "votes_from_rows", "read_rows", "selftest", "provenance", "REPO", "SPEC", "BASE", "__version__"]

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


def measure(args, receipt=False, base=BASE, timeout=120, publish=False):
    """The answer of yoriai-measure-v2 for args (the JSON the service takes: votes, and optionally options,
    abstain_labels, seed, gold, reference, witnesses). An answer with an "error" key is a refusal.

    receipt=True: the same input goes to base/measure, the answer comes back with a signed receipt from the
    public log, and the receipt is checked here (signature, leaf, inclusion in the signed head, the input and
    answer it commits to, and the answer computed again). Raises RuntimeError when any check fails.

    publish=True (implies receipt): the answer, never the input, is also published at base/log/published/<index>
    with a badge for a README (LOG.md, section 9), and the publication is checked here against the log. For an entry
    made since 0.23.0 the publication shows only the receipt's publish_salt, so the input stays as hidden as before;
    for an older entry it shows the receipt's salt, and with the counts in the answer a vote table could often be found
    by trying the few tables they allow. A publication cannot be withdrawn. receipt["published"] then gives the page,
    the badge and its Markdown."""
    if not (receipt or publish):
        return _ref("yoriai_measure").measure(args)
    body = dict(args)
    body["receipt"] = True
    if publish:
        body["publish"] = True
    answer = _post(base.rstrip("/") + "/measure", body, timeout)
    if "error" in answer:
        return answer
    rec = answer.get("receipt")
    if not isinstance(rec, dict):
        raise RuntimeError("the service answered without a receipt")
    failed = [c for c in verify_receipt(rec, request=body, answer=answer) if not c["ok"]]
    if failed:
        raise RuntimeError("the receipt does not check: " + "; ".join("%s (%s)" % (c["check"], c["why"]) for c in failed))
    if publish:
        pb = rec.get("published") if isinstance(rec.get("published"), dict) else {}
        if "page" not in pb:
            raise RuntimeError("the service did not publish the answer: %s" % pb.get("error", "no publication in the receipt"))
        got = published(rec["index"], base=base, timeout=timeout)
        failed = [c for c in got["checks"] if not c["ok"]]
        if failed:
            raise RuntimeError("the publication does not check: " + "; ".join("%s (%s)" % (c["check"], c["why"]) for c in failed))
        pub = got["publication"]
        fresh = "publish_commitment" in (rec.get("body") if isinstance(rec.get("body"), dict) else {})
        if pub.get("leaf_hash") != rec.get("leaf_hash") or (
                pub.get("publish_salt") != rec.get("publish_salt") if fresh else pub.get("salt") != rec.get("salt")):
            raise RuntimeError("the publication at entry %s is not this receipt's" % rec["index"])
    return answer


def published(index, base=BASE, key=None, timeout=60):
    """A published answer (LOG.md, section 9): base/log/published/<index>, checked against base's log with the log key
    pinned in this package (or key): the entry is the one in a signed head of the log as it stood just after it, and
    the answer and the salt shown with it (publish_salt, for an entry made since 0.23.0) are the ones the entry
    committed to. Returns {"publication": ..., "checks": [{"check",
    "ok", "why"}]}. python/yoriai_log.py published also checks that the log only grew since, and the anchor."""
    yl = _ref("yoriai_log")
    i, b = int(index), base.rstrip("/")
    pub = _get("%s/log/published/%d" % (b, i), timeout)
    proof = _get("%s/log/proof/%d?size=%d" % (b, i, i + 1), timeout)
    rows = yl.check_publication(pub, proof, key or yl._pinned_key())
    return {"publication": pub, "checks": [{"check": n, "ok": ok, "why": why} for n, ok, why in rows]}


def select(args):
    """Which judges to keep (yoriai-select-v1, SELECT.md), offline: args = {"votes": ..., "gold": ..., and optionally
    "options", "abstain_labels"}. An answer with an "error" key is a refusal."""
    return _ref("yoriai_select").select(args)


def _position(a):
    """Where an answer's effective voters stand against its item baseline: below, within or above its 95% range."""
    b = a.get("item_baseline") if isinstance(a.get("item_baseline"), dict) else None
    try:
        ev, lo, hi = float(a["effective_voters"]), float(b["p2_5"]), float(b["p97_5"])
    except (TypeError, KeyError, ValueError):
        return None
    return "below" if ev < lo else "above" if ev > hi else "within"


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def compare(before, after):
    """Two answers of yoriai-measure-v2 side by side, for a panel measured again (a month later, say). Returns
    {"same_questions": whether both tallied the same question ids, "same_voters": whether both had as many voters,
    "change": effective voters after minus before (None when either is missing), "rows": [{"name", "before",
    "after", "change"}]}. Effective voters depend on the questions, so a change between different questions says
    less than one between the same questions."""
    def row(name, b, a, diff=True):
        nb, na = _num(b), _num(a)
        whole = isinstance(b, int) and isinstance(a, int) and not isinstance(b, bool) and not isinstance(a, bool)
        ch = ("%+d" % (a - b) if whole else "%+.3f" % (na - nb)) if diff and nb is not None and na is not None else ""
        return {"name": name, "before": "" if b is None else str(b), "after": "" if a is None else str(a), "change": ch}
    gb = before.get("gold") if isinstance(before.get("gold"), dict) else {}
    ga = after.get("gold") if isinstance(after.get("gold"), dict) else {}
    jb = before.get("joint_errors") if isinstance(before.get("joint_errors"), dict) else {}
    ja = after.get("joint_errors") if isinstance(after.get("joint_errors"), dict) else {}
    rb = ((before.get("reference") or {}).get("people") or {}) if isinstance(before.get("reference"), dict) else {}
    ra = ((after.get("reference") or {}).get("people") or {}) if isinstance(after.get("reference"), dict) else {}
    rows = [row("effective voters", before.get("effective_voters"), after.get("effective_voters")),
            row("against the item baseline", _position(before), _position(after), diff=False),
            row("voters", before.get("voters"), after.get("voters"), diff=False),
            row("questions", before.get("questions"), after.get("questions"), diff=False)]
    if gb or ga:
        rows += [row("majority accuracy", gb.get("majority_accuracy"), ga.get("majority_accuracy")),
                 row("Kish effective number", gb.get("kish_effective_voters"), ga.get("kish_effective_voters"))]
    if jb or ja:
        rows.append(row("questions every voter got wrong", jb.get("all_wrong"), ja.get("all_wrong")))
    if rb or ra:
        rows.append(row("people equivalent", rb.get("people_equivalent"), ra.get("people_equivalent")))
    eb, ea = _num(before.get("effective_voters")), _num(after.get("effective_voters"))
    tb = before.get("tally") if isinstance(before.get("tally"), dict) else None
    ta = after.get("tally") if isinstance(after.get("tally"), dict) else None
    return {"same_questions": tb is not None and ta is not None and sorted(tb) == sorted(ta),
            "same_voters": before.get("voters") == after.get("voters"),
            "change": None if eb is None or ea is None else round(ea - eb, 3), "rows": rows}


def verify_receipt(receipt, request=None, answer=None, key=None):
    """Checks a receipt of the public log on its own, against the log key pinned in this package (or key). With the
    request and the answer it also checks that they are the ones the receipt commits to, and computes the answer
    again; when the request has witnesses, also the service's report on them, computed again with the attestors and
    enclaves pinned in this package. Returns a list of {"check", "ok", "why"}, in the order of the reference checkers."""
    yl = _ref("yoriai_log")
    key = key or yl._pinned_key()
    attestors, enclaves = None, ()
    if isinstance(request, dict) and isinstance(request.get("witnesses"), dict):
        yw = _ref("yoriai_witness")
        attestors = yw.load_attestors(yw.ATTESTORS_FILE)
        enclaves = yw.load_enclaves(yw.ATTESTORS_FILE)
    rows = yl.check_receipt(receipt, key=key, request=request, answer=answer, attestors=attestors, enclaves=enclaves)
    return [{"check": n, "ok": ok, "why": why} for n, ok, why in rows]


def verify_witness(record, expect=None, attestors=None, enclaves=None):
    """Checks a witnessed model call (yoriai-witness-v1): the attestor's signature over the provider's own reply,
    against the attestor addresses and the enclaves (WITNESS.md, section 13) pinned in this package. expect:
    {"provider", "model", "system", "user"} to insist on. attestors, a list of addresses, replaces the package's
    list; the package's enclaves are then not read unless given as enclaves (entries with root_pem). Returns the
    reference checker's result: {"checks": [(name, ok, why)], "reply": ..., "after_block": ...}."""
    yw = _ref("yoriai_witness")
    if attestors is None:
        attestors = yw.load_attestors(yw.ATTESTORS_FILE)
        if enclaves is None:
            enclaves = yw.load_enclaves(yw.ATTESTORS_FILE)
    return yw.check_witness(record, attestors, expect, enclaves=enclaves or ())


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


def _doc(source):
    if isinstance(source, (dict, list)):
        return source
    with open(source, encoding="utf-8-sig") as f:
        return json.load(f)


def from_promptfoo(source, question_var=None):
    """The votes of a promptfoo run (yoriai-convert-v1, CONVERT.md): source is the results file written by
    `promptfoo eval -o results.json`, as a path or as parsed JSON. Each model-graded assertion (llm-rubric and the like)
    is a voter, named by its metric or its grading provider; each test (and prompt) is a question, "t<testIdx>" or the
    test variable question_var; the label is "pass" or "fail". Returns {"votes": ...}, the input of measure()."""
    return _ref("yoriai_convert").from_promptfoo(_doc(source), question_var)


def from_inspect(source, scorers=None):
    """The votes of an Inspect AI eval log as JSON (--log-format json, or `inspect log dump LOG.eval`): each scorer is a
    voter, and so is each grader of a panel (model_graded_qa with a list of models), named by its model; each sample is a
    question. scorers: the score keys to read (all by default). Returns {"votes": ...}, the input of measure()."""
    return _ref("yoriai_convert").from_inspect(_doc(source), scorers)


def from_deepeval(source):
    """The votes of a DeepEval test run as JSON (the test_run_<time>.json DeepEval writes to results_folder or
    DEEPEVAL_RESULTS_FOLDER, or .deepeval/.latest_run_full.json): each metric and each classifier that names its evaluation
    model is a voter, named "<name> (<model>)"; each test case is a question, named by its name. A metric votes "pass" or
    "fail", a classifier its label; an error is no vote. Returns {"votes": ...}, the input of measure()."""
    return _ref("yoriai_convert").from_deepeval(_doc(source))


def from_otel(source, question_attr=None, judge_attr=None, pass_at=None, scorers=None):
    """The votes of the gen_ai.evaluation.result events in OpenTelemetry data: OTLP as JSON, one object per line, as the file
    exporter of the OpenTelemetry Collector writes it (a path, or parsed JSON). A voter is an evaluation by one judge, named
    "<gen_ai.evaluation.name> (<judge>)"; a question is the output that was judged, by its gen_ai.response.id, else by the
    span the result belongs to. The label is the result's own, or "pass" and "fail" from its score by pass_at. judge_attr and
    question_attr name the attributes that hold the judge and the question where the results do not say them the usual way;
    scorers: the evaluation names to read (all by default). Returns {"votes": ...}, the input of measure()."""
    return _ref("yoriai_convert").from_otel(_otel(source), question_attr, judge_attr, pass_at, scorers)


def _otel(source):
    if isinstance(source, (dict, list)):
        return source
    with open(source, encoding="utf-8-sig") as f:
        return _ref("yoriai_convert").otel_lines(f.read())


def details(args):
    """What stands beside the one number (yoriai-details-v1, DETAILS.md), from the input of measure(): how much each judge
    answered and why it did not, the numbers on the questions every judge answered, the missing answers filled in both ways,
    every pair of judges, a 95% range from drawing the questions again. args may also hold "missing" (voter -> question ->
    reason), "judges" (voter -> card: provider, model, revision, ...) and "rules" (rule -> question -> pass, fail or null);
    beside() reads all three from a DeepEval or promptfoo file or from OpenTelemetry data."""
    return _ref("yoriai_details").details(args)


def missing_note(args):
    """One line for people when a judge has no vote on a question that others answered, else None."""
    return _ref("yoriai_details").missing_note(args)


def beside(source, tool, question_var=None, **options):
    """The votes of a DeepEval ("deepeval") or promptfoo ("promptfoo") run or of OpenTelemetry data ("otel", with the options
    of from_otel) together with what stands beside them: the judges that ran and gave no vote, a card per judge, and the
    rules that no model graded. The input of details()."""
    if tool == "otel":
        return _ref("yoriai_convert").details_from_otel(_otel(source), **options)
    if tool == "deepeval":
        return _ref("yoriai_convert").details_from_deepeval(_doc(source))
    if tool == "promptfoo":
        return _ref("yoriai_convert").details_from_promptfoo(_doc(source), question_var)
    raise ValueError("beside() reads deepeval, promptfoo and otel, not %s" % tool)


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


def _get(url, timeout):
    req = urllib.request.Request(url, headers={"accept": "application/json", "user-agent": "yoriai-python/" + __version__})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError("HTTP %d from %s: %s" % (e.code, url, e.read().decode("utf-8", "replace")[:300]))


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
