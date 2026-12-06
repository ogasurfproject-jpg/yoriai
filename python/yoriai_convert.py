"""yoriai-convert-v1: the votes of a judge panel, read from the files that evaluation tools write (CONVERT.md).

    from_promptfoo(doc, question_var=None)   the results file of `promptfoo eval -o results.json`
    from_inspect(doc, scorers=None)           an Inspect AI eval log as JSON (--log-format json, or `inspect log dump`)
    from_deepeval(doc)                        a DeepEval test run as JSON (test_run_<time>.json in results_folder)

All three return {"votes": {voter: {question: label}}}, the input of yoriai-measure-v2, and raise ValueError with the
texts of CONVERT.md. js/convert.js gives the same votes and the same errors on vectors/convert-v1.json. No dependencies.

    python3 python/yoriai_convert.py promptfoo results.json [--question-var NAME]   prints the votes as JSON
    python3 python/yoriai_convert.py inspect log.json [--scorers a,b]
    python3 python/yoriai_convert.py deepeval test_run.json
"""
import json
import sys

CONVERT_V1 = "yoriai-convert-v1"
# promptfoo's model-graded assertions: each one is a judge. A "not-" prefix negates an assertion; its verdict is still a vote.
MODEL_GRADED = ("llm-rubric", "model-graded-closedqa", "model-graded-factuality", "factuality", "g-eval", "search-rubric",
                "agent-rubric", "answer-relevance", "context-faithfulness", "context-recall", "context-relevance",
                "conversation-relevance")
SAFE = 2 ** 53


def _obj(x):
    return isinstance(x, dict)


def label(v):
    """A score as a label: a string as it is; true and false; an integral number up to 2^53 as an integer; another number
    with three decimals, as yoriai-measure-v2 writes numbers. Anything else (null, NaN, a list, an object) is no vote."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, str):
        return v
    if isinstance(v, int):
        return str(v) if abs(v) <= SAFE else None
    if isinstance(v, float):
        if v != v or v in (float("inf"), float("-inf")) or abs(v) > SAFE:
            return None
        return str(int(v)) if v == int(v) else "%.3f" % v
    return None


def _whole(x):
    """A whole number (0, 1, 2.0, ...) up to 2^53 as an int; None for anything else, true and false included."""
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return None
    if isinstance(x, float) and (x != x or x in (float("inf"), float("-inf")) or not x.is_integer()):
        return None
    return int(x) if abs(x) <= SAFE else None


def _same(a, b):
    """JSON values compared as values, as js/convert.js compares them: key order does not matter, 1 and 1.0 are the same
    number, and true and false are not the numbers 1 and 0 (Python's == would say they are)."""
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_same(x, y) for x, y in zip(a, b))
    return type(a) is type(b) and a == b


def _text(x):
    """A name: a string that is not empty, as it is."""
    return isinstance(x, str) and x != ""


def _number_names(sources, base):
    """Names for the voters: base[s] for each source, numbered "name #1", "name #2", ... in the order the sources were
    first met wherever two sources would get the same name."""
    count = {}
    for s in sources:
        count[base[s]] = count.get(base[s], 0) + 1
    seen, names = {}, {}
    for s in sources:
        b = base[s]
        if count[b] > 1:
            seen[b] = seen.get(b, 0) + 1
            names[s] = "%s #%d" % (b, seen[b])
        else:
            names[s] = b
    return names


# ---------------------------------------------------------------------------------------------------------------------
# promptfoo
# ---------------------------------------------------------------------------------------------------------------------
def _pf_results(doc):
    if _obj(doc) and _obj(doc.get("results")) and isinstance(doc["results"].get("results"), list):
        return doc["results"]["results"]
    if _obj(doc) and isinstance(doc.get("results"), list):
        return doc["results"]
    if isinstance(doc, list):
        return doc
    raise ValueError("not a promptfoo results file: no list of results (write one with promptfoo eval -o results.json)")


def _pf_type(a):
    t = a.get("type") if _obj(a) else None
    t = t if isinstance(t, str) else ""
    return t[4:] if t.startswith("not-") else t


def _pf_is_judge(c):
    return _obj(c) and _obj(c.get("assertion")) and _pf_type(c["assertion"]) in MODEL_GRADED


def _pf_judges(result):
    """The judge verdicts of one result, in the order of its component results: the model-graded ones, and, at the place of
    an assert-set, those inside it that the top level does not already repeat (promptfoo lists a set's members both inside
    it and at the top level)."""
    g = result.get("gradingResult")
    comps = g.get("componentResults") if _obj(g) and isinstance(g.get("componentResults"), list) else []
    top = [c for c in comps if _pf_is_judge(c)]
    found = []

    def walk(cs, depth):
        for c in cs:
            if not _obj(c):
                continue
            if _pf_is_judge(c):
                if depth == 0 or not any(_same(c, t) for t in top):
                    found.append(c)
            elif isinstance(c.get("componentResults"), list):
                walk(c["componentResults"], depth + 1)
    walk(comps, 0)
    return found


def _pf_name(a):
    if _text(a.get("metric")):
        return a["metric"]
    p = a.get("provider")
    if _text(p):
        return p
    if _obj(p):
        for k in ("label", "id"):
            if _text(p.get(k)):
                return p[k]
    return _pf_type(a)


def from_promptfoo(doc, question_var=None):
    """The votes of the model-graded assertions (llm-rubric and the like) of a promptfoo results file. A voter is one such
    assertion, named by its metric, else its grading provider's label or id, else its type; a question is one test (and
    prompt), "t<testIdx>" or the test variable question_var; the label is "pass" or "fail". A grader error (metadata.graderError
    true, as promptfoo marks it) is no vote."""
    results = _pf_results(doc)
    multi = any(_obj(r) and r.get("promptIdx") is not None and _whole(r.get("promptIdx")) != 0 for r in results)
    rows, seen = [], {}
    for k, r in enumerate(results):
        if not _obj(r):
            raise ValueError("result %d is not an object" % k)
        t = _whole(r.get("testIdx"))
        if t is None:
            raise ValueError("result %d has no testIdx" % k)
        if question_var is not None:
            v = r.get("vars")
            v = v.get(question_var) if _obj(v) else None
            q = label(v)
            if q is None or q == "":
                raise ValueError("result %d has no test variable %s" % (k, question_var))
        else:
            q = "t%d" % t
        if multi:
            p = _whole(r.get("promptIdx")) if r.get("promptIdx") is not None else 0
            if p is None:
                raise ValueError("result %d has a promptIdx that is not a whole number" % k)
            q += ".p%d" % p
        seen[q] = seen.get(q, 0) + 1
        if seen[q] > 1:
            q = "%s#%d" % (q, seen[q])
        rows.append((q, _pf_judges(r)))
    base, sources, cells = {}, [], []
    for q, judges in rows:
        occur = {}
        for c in judges:
            b = _pf_name(c["assertion"])
            occur[b] = occur.get(b, 0) + 1
            s = (b, occur[b])
            if s not in base:
                base[s] = b
                sources.append(s)
            meta = c.get("metadata")
            if (_obj(meta) and meta.get("graderError") is True) or not isinstance(c.get("pass"), bool):
                continue
            cells.append((s, q, "pass" if c["pass"] else "fail"))
    return _votes(sources, base, cells, "the results hold no model-graded assertion (llm-rubric and the like) with a verdict")


# ---------------------------------------------------------------------------------------------------------------------
# Inspect AI
# ---------------------------------------------------------------------------------------------------------------------
def _ins_models(spec):
    opts = spec.get("options") if _obj(spec) else None
    m = opts.get("model") if _obj(opts) else None
    items = m if isinstance(m, list) else [m] if m is not None else []
    out = []
    for x in items:
        if _text(x):
            out.append(x)
        elif _obj(x) and _text(x.get("model")):
            out.append(x["model"])
        else:
            return []
    return out


def _ins_specs(doc):
    """The scorers of the log, by the key their scores carry: score_name, else the name made unique as Inspect does it
    (name, name1, name2, ... in the order of the scorers)."""
    ev = doc.get("eval")
    specs = ev.get("scorers") if _obj(ev) and isinstance(ev.get("scorers"), list) else []
    by_key, used = {}, []
    for s in specs:
        if not _obj(s):
            continue
        k = s.get("score_name") if isinstance(s.get("score_name"), str) and s.get("score_name") else None
        if k is None:
            base = s.get("name")
            if not isinstance(base, str) or not base:
                continue
            k, n = base, 1
            while k in used:
                k = "%s%d" % (base, n)
                n += 1
        used.append(k)
        by_key[k] = s
    return by_key


def from_inspect(doc, scorers=None):
    """The votes of an Inspect AI eval log (JSON). A voter is a scorer, or each grader of a scorer that reduced a panel
    (model_graded_qa or model_graded_fact with a list of models: the votes in its metadata "panel"); it is named by its
    model when the log names one model for it, else by the scorer's key ("key[i]" for the i-th grader). A question is a
    sample ("<id>", or "<id>#<epoch>" when the log has epochs after the first). scorers: the keys to read; all by default."""
    samples = doc.get("samples") if _obj(doc) else None
    if not isinstance(samples, list) or not samples:
        raise ValueError("not an Inspect AI eval log with samples (write it with --log-format json, or run inspect log dump LOG.eval)")
    if scorers is not None:
        keys = set()
        for s in samples:
            if _obj(s) and _obj(s.get("scores")):
                keys.update(s["scores"].keys())
        missing = [k for k in scorers if k not in keys]
        if missing:
            raise ValueError("no scores named %s in the log (it has %s)" % (", ".join(missing), ", ".join(sorted(keys)) or "none"))
    specs = _ins_specs(doc)
    multi = any(_obj(s) and s.get("epoch") is not None and _whole(s.get("epoch")) != 1 for s in samples)
    base, sources, cells, seen = {}, [], [], set()
    for n, s in enumerate(samples):
        if not _obj(s):
            raise ValueError("sample %d is not an object" % n)
        sid = s.get("id")
        q = sid if isinstance(sid, str) else str(_whole(sid)) if _whole(sid) is not None else None
        if q is None or q == "":
            raise ValueError("sample %d has no id" % n)
        if multi:
            e = _whole(s.get("epoch")) if s.get("epoch") is not None else 1
            if e is None:
                raise ValueError("sample %s has an epoch that is not a whole number" % q)
            q += "#%d" % e
        if q in seen:
            raise ValueError("sample %s appears twice" % q)
        seen.add(q)
        scores = s.get("scores") if _obj(s.get("scores")) else {}
        for k in sorted(scores):  # by code point, so that the order of the file does not matter
            sc = scores[k]
            if (scorers is not None and k not in scorers) or not _obj(sc):
                continue
            models = _ins_models(specs.get(k))
            meta = sc.get("metadata")
            panel = meta.get("panel") if _obj(meta) else None
            if _obj(panel) and isinstance(panel.get("votes"), list):
                size = len(panel["votes"])
                for i, v in enumerate(panel["votes"]):
                    src = (k, i)
                    if src not in base:
                        base[src] = models[i] if len(models) == size else "%s[%d]" % (k, i + 1)
                        sources.append(src)
                    lb = label(v)
                    if lb is not None:
                        cells.append((src, q, lb))
            else:
                src = (k, -1)
                if src not in base:
                    base[src] = models[0] if len(models) == 1 else k
                    sources.append(src)
                lb = label(sc.get("value"))
                if lb is not None:
                    cells.append((src, q, lb))
    return _votes(sources, base, cells, "the log holds no scores with a value")


# ---------------------------------------------------------------------------------------------------------------------
# DeepEval
# ---------------------------------------------------------------------------------------------------------------------
def _de_cases(doc):
    """The test cases of a DeepEval test run: those of testCases, then those of conversationalTestCases."""
    lists = [doc.get(k) for k in ("testCases", "conversationalTestCases")] if _obj(doc) else []
    if not any(isinstance(x, list) for x in lists):
        raise ValueError("not a DeepEval test run (save one with DisplayConfig(results_folder=...) or DEEPEVAL_RESULTS_FOLDER)")
    return [c for x in lists if isinstance(x, list) for c in x]


def _de_entries(case, key):
    """The judges among the entries of metricsData or classifications: objects whose name and evaluationModel are names."""
    xs = case.get(key)
    return [e for e in xs if _obj(e) and _text(e.get("name")) and _text(e.get("evaluationModel"))] if isinstance(xs, list) else []


def from_deepeval(doc):
    """The votes of a DeepEval test run (the test_run_<time>.json DeepEval writes to results_folder or DEEPEVAL_RESULTS_FOLDER,
    or .deepeval/.latest_run_full.json). A voter is a metric or a classifier that names its evaluation model, named
    "<name> (<evaluationModel>)"; a question is a test case, named by its name. A metric votes "pass" or "fail" from its
    success, and has no vote when it recorded an error (DeepEval writes success false there); a classifier votes its label,
    and has no vote when it gave no label, gave more than one, or recorded an error."""
    base, sources, cells, seen = {}, [], [], {}
    for k, case in enumerate(_de_cases(doc)):
        if not _obj(case):
            raise ValueError("test case %d is not an object" % k)
        if not _text(case.get("name")):
            raise ValueError("test case %d has no name" % k)
        q = case["name"]
        seen[q] = seen.get(q, 0) + 1
        if seen[q] > 1:
            q = "%s#%d" % (q, seen[q])
        occur = {}

        def source(e):
            b = "%s (%s)" % (e["name"], e["evaluationModel"])
            occur[b] = occur.get(b, 0) + 1
            s = (b, occur[b])
            if s not in base:
                base[s] = b
                sources.append(s)
            return s
        for e in _de_entries(case, "metricsData"):
            s = source(e)
            if isinstance(e.get("success"), bool) and not _text(e.get("error")):
                cells.append((s, q, "pass" if e["success"] else "fail"))
        groups, order, last = {}, [], None
        xs = case.get("classifications")
        for e in xs if isinstance(xs, list) else []:
            if not (_obj(e) and _text(e.get("name"))):
                last = None
            elif _text(e.get("evaluationModel")):
                b = "%s (%s)" % (e["name"], e["evaluationModel"])
                if b not in groups:
                    groups[b] = []
                    order.append(b)
                groups[b].append(e)
                last = b
            elif last is not None and groups[last][0]["name"] == e["name"]:
                # A further label of the classifier just named: DeepEval writes the evaluation model on the first only.
                groups[last].append(e)
            else:
                last = None
        for b in order:
            s = source(groups[b][0])
            labelled = [e for e in groups[b] if _text(e.get("label"))]
            if len(labelled) == 1 and not any(_text(e.get("error")) for e in groups[b]):
                cells.append((s, q, labelled[0]["label"]))
    return _votes(sources, base, cells, "the test run holds no metric or classifier with an evaluation model and a verdict")


def _votes(sources, base, cells, empty):
    names = _number_names(sources, base)
    votes = {}
    for s in sources:
        votes.setdefault(names[s], {})
    for s, q, lb in cells:
        votes[names[s]][q] = lb
    votes = {v: row for v, row in votes.items() if row}
    if not votes:
        raise ValueError("no judges: " + empty)
    return {"votes": votes}


def main(argv):
    if len(argv) < 2 or argv[0] not in ("promptfoo", "inspect", "deepeval"):
        print(__doc__.strip())
        return 2
    doc = json.load(open(argv[1], encoding="utf-8-sig"))
    opts = dict(zip(argv[2::2], argv[3::2]))
    try:
        if argv[0] == "promptfoo":
            out = from_promptfoo(doc, opts.get("--question-var"))
        elif argv[0] == "deepeval":
            out = from_deepeval(doc)
        else:
            sc = opts.get("--scorers")
            out = from_inspect(doc, [x for x in sc.split(",") if x] if sc else None)
    except ValueError as e:
        print("CONVERT_ERROR " + str(e))
        return 1
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
