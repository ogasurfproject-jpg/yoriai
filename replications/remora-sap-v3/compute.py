#!/usr/bin/env python3
"""Measure REMORA's SAP v3 collection as PLAN.md in this folder fixes it.

  python3 replications/remora-sap-v3/compute.py --download DIR           download the two files into DIR, measure, write results.json here
  python3 replications/remora-sap-v3/compute.py --download DIR --check   the same, then compare with results.json here (REMORA_RESULTS_VERIFIED)
  python3 replications/remora-sap-v3/compute.py --data DIR [--check]     use the two files already in DIR

The data is REMORA's (https://github.com/darklordVirtual/REMORA-research at the commit below). It is not copied
into this repository. REMORA's own code is used for one thing only, PLAN.md section 3 (a right answer that is not
a JSON boolean), and only inside GitHub Actions (GITHUB_ACTIONS=true): anywhere else such an answer stops the run.

The measure is yoriai-measure-v2 as it stood at commit f6ad45e of this repository: the Python reference
implementation and its two helper modules, and js/measure.js, whose output must be the same. When the files in this
checkout differ from that commit, they are taken from it with git.

Rounding of the one number outside the measure (PLAN.md section 5): the exact fraction, to three decimals, halves up.
Standard library only, plus node for js/measure.js. Apache-2.0, Yakumo Co., Ltd.
"""
import argparse
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
from fractions import Fraction

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RESULTS = os.path.join(HERE, "results.json")

REPOSITORY = "darklordVirtual/REMORA-research"
COMMIT = "45bcceaa48d3c35cd7c632588a7bfa17baccae5f"
RAW = "https://raw.githubusercontent.com/" + REPOSITORY + "/" + COMMIT + "/"
MAIN = "results/sap_v3_collection.json"
MAIN_SHA256 = "9c878a1b1401a0bfd33ea257bbf560259dda4407ad199ce40461ef99289d38ad"
ABLATION = "results/ablation_results.json"
CANONICAL = "remora/canonical.py"
PLAN_SHA256 = "c1e90880e30350bba5730bc97d6bda601a0afb72b2a3e6e8105b3e82a749c016"

MEASURE_COMMIT = "f6ad45e89b4c7a6bac000c3515538ad5bd97b843"
MEASURE_FILES = {
    "python/yoriai_measure.py": "163e2339e72c3b079b08c5df83219a3ec065f48ac6face1b677de169c04ed3e2",
    "python/afterai_core.py": "28c6d41cbd34435f4467511a87a9efe91284803b9c4977912f13b0181828e25f",
    "python/yoriai_core.py": "f60627d2bab40bcdcc1938c3dd859b9d1d84cc36c6e69a07009b591bbc51f383",
    "js/measure.js": "016069d330a93a07d5619018fc52b4c185254054dff5423afaf719c16874a732",
}
SEED = "yoriai-remora-sap-v3|"
OPTIONS = ["false", "true"]
SELECTED = ("voters", "questions", "effective_voters", "mean_pairwise_agreement", "shuffle_baseline", "item_baseline",
            "effective_voters_answered", "abstain_rate")
SELECTED_GOLD = ("questions", "accuracy", "best_single_accuracy", "majority_accuracy", "split_questions",
                 "mean_error_phi", "pairs_used", "kish_effective_voters")
SELECTED_JOINT = ("questions", "all_wrong", "all_wrong_share", "pairs_possible", "kish_above_voters")


class Stop(Exception):
    pass


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def canon(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def text(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, indent=1) + "\n"


def round3(fr):
    """A non-negative fraction to three decimals, halves up, in exact integers."""
    if fr < 0:
        raise Stop("round3 got a negative number")
    n = (fr * 2000 + 1) // 2
    return "%d.%03d" % (n // 1000, n % 1000)


# ---- the measure as at f6ad45e ------------------------------------------------------------------------------------

def measure_files():
    """{repository path: local path} of the four files as they stood at MEASURE_COMMIT."""
    here = {p: os.path.join(ROOT, p) for p in MEASURE_FILES}
    ok = all(os.path.isfile(here[p]) and sha256(open(here[p], "rb").read()) == h for p, h in MEASURE_FILES.items())
    if ok:
        return here
    out = tempfile.mkdtemp(prefix="yoriai-measure-f6ad45e-")
    got = {}
    for p, h in MEASURE_FILES.items():
        try:
            b = subprocess.run(["git", "-C", ROOT, "show", MEASURE_COMMIT + ":" + p], check=True, capture_output=True).stdout
        except (OSError, subprocess.CalledProcessError):
            raise Stop("the measure in this checkout differs from commit %s and git cannot give that commit's %s" % (MEASURE_COMMIT[:7], p))
        if sha256(b) != h:
            raise Stop("%s at %s does not have the expected SHA-256" % (p, MEASURE_COMMIT[:7]))
        dest = os.path.join(out, p)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(b)
        got[p] = dest
    return got


def load_python_measure(files):
    path = files["python/yoriai_measure.py"]
    spec = importlib.util.spec_from_file_location("yoriai_measure_f6ad45e", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.measure


def js_measure(files, inp):
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(inp, f, ensure_ascii=False)
        inpath = f.name
    script = ("import {readFileSync} from 'node:fs'; import {pathToFileURL} from 'node:url';"
              "const m = await import(pathToFileURL(process.argv[1]).href);"
              "process.stdout.write(JSON.stringify(m.measure(JSON.parse(readFileSync(process.argv[2], 'utf8')))));")
    try:
        r = subprocess.run(["node", "--input-type=module", "-e", script, files["js/measure.js"], inpath],
                           check=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as e:
        raise Stop("js/measure.js could not run: %s" % (getattr(e, "stderr", b"") or str(e).encode()).decode("utf-8", "replace")[:300])
    finally:
        os.unlink(inpath)
    return json.loads(r.stdout.decode("utf-8"))


# ---- REMORA's file to votes (PLAN.md section 3) -------------------------------------------------------------------

def vote_label(v):
    if v is True:
        return "true"
    if v is False:
        return "false"
    if v is None:
        return None
    raise Stop("a vote that is not true, false or null: %r" % (v,))


def question_id(x):
    if isinstance(x, bool) or not isinstance(x, (str, int)):
        raise Stop("an item_id that is not text or a whole number: %r" % (x,))
    s = str(x)
    if "\t" in s or "\n" in s or "\r" in s:
        raise Stop("an item_id with a tab or a line break: %r" % (x,))
    return s


def read_collection(doc, coerce):
    """(oracles, rows, counts). rows = [{id, benchmark, labels, gold, item}] in file order."""
    if not isinstance(doc, dict) or not isinstance(doc.get("oracles"), list) or not isinstance(doc.get("items"), list):
        raise Stop("the main file is not an object with an oracles list and an items list")
    oracles = doc["oracles"]
    if len(oracles) < 2 or len(set(oracles)) != len(oracles) or not all(isinstance(o, str) and o and "\t" not in o and "\n" not in o for o in oracles):
        raise Stop("oracles must be two or more distinct names without a tab or a line break")
    rows, seen = [], set()
    counts = {"items": 0, "item_id_not_text": 0, "null_votes": {o: 0 for o in oracles}, "gold_not_boolean": 0, "gold_null": 0}
    for it in doc["items"]:
        if not isinstance(it, dict) or not isinstance(it.get("votes"), list) or len(it["votes"]) != len(oracles):
            raise Stop("an item whose votes are not one per oracle")
        if "item_id" not in it or "ground_truth" not in it or not isinstance(it.get("benchmark"), str):
            raise Stop("an item without item_id, ground_truth or a benchmark name")
        qid = question_id(it["item_id"])
        if not isinstance(it["item_id"], str):
            counts["item_id_not_text"] += 1
        if qid in seen:
            raise Stop("item_id %r appears twice" % qid)
        seen.add(qid)
        labels = [vote_label(v) for v in it["votes"]]
        for o, lab in zip(oracles, labels):
            if lab is None:
                counts["null_votes"][o] += 1
        gt = it["ground_truth"]
        if gt is True or gt is False:
            gold = "true" if gt else "false"
        else:
            counts["gold_not_boolean"] += 1
            if coerce is None:
                raise Stop("a ground_truth that is not a JSON boolean (%r). PLAN.md section 3 converts it with REMORA's "
                           "_coerce_polarity, which this script runs only inside GitHub Actions" % (gt,))
            p = coerce(gt)
            gold = "true" if p is True else "false" if p is False else None
        if gold is None:
            counts["gold_null"] += 1
        rows.append({"id": qid, "benchmark": it["benchmark"], "labels": labels, "gold": gold, "item": it})
    counts["items"] = len(rows)
    counts["complete"] = sum(1 for r in rows if None not in r["labels"])
    bench = {}
    for r in rows:
        b = bench.setdefault(r["benchmark"], {"items": 0, "complete": 0})
        b["items"] += 1
        b["complete"] += None not in r["labels"]
    counts["by_benchmark"] = bench
    return oracles, rows, counts


# ---- measuring one scope (PLAN.md sections 4 and 5) ---------------------------------------------------------------

def position(out):
    ev, lo, hi = (Fraction(out["effective_voters"]), Fraction(out["item_baseline"]["p2_5"]), Fraction(out["item_baseline"]["p97_5"]))
    return "below" if ev < lo else "above" if ev > hi else "within"


def measure_scope(name, oracles, rows, py_measure, files, complete):
    seed = SEED + name
    if len(rows) < 2:
        return {"seed": seed, "questions": len(rows), "measured": False}, None
    inp = {"votes": {o: {r["id"]: r["labels"][i] for r in rows} for i, o in enumerate(oracles)}, "options": OPTIONS, "seed": seed}
    gold = {r["id"]: r["gold"] for r in rows if r["gold"] is not None}
    if gold:
        inp["gold"] = gold
    out = py_measure(json.loads(json.dumps(inp)))
    if "error" in out:
        raise Stop("the measure refused scope %s: %s" % (name, out["error"]))
    js = js_measure(files, inp)
    if js != json.loads(json.dumps(out)):
        raise Stop("js/measure.js and the Python implementation differ on scope %s" % name)
    res = {"seed": seed, "measured": True, "js_matches_python": True, "output_sha256": sha256(canon(out))}
    res.update({k: out[k] for k in SELECTED})
    res["item_baseline_position"] = position(out)
    if "gold" in out:
        res["gold"] = {k: out["gold"][k] for k in SELECTED_GOLD}
        res["joint_errors"] = {k: out["joint_errors"][k] for k in SELECTED_JOINT}
    if complete and gold:
        g = [r for r in rows if r["gold"] is not None]
        errs = [sum(1 for r in g if r["labels"][i] != r["gold"]) for i in range(len(oracles))]
        prod = 1
        for e in errs:
            prod *= e
        exp = Fraction(prod, len(g) ** (len(oracles) - 1))
        res["all_wrong_if_independent"] = {"items": len(g), "errors": dict(zip(oracles, errs)), "expected": round3(exp),
                                           "expected_fraction": "%d/%d" % (exp.numerator, exp.denominator)}
    return res, out


# ---- REMORA's stored analysis (PLAN.md section 6) -----------------------------------------------------------------

def compare_stored(oracles, rows, tally):
    per = {"agree": 0, "disagree": 0, "reasons": {}, "items": {}}
    maj = {"table": {}, "disagree_items": {}}
    mc = {"agree": 0, "disagree": 0, "reasons": {}, "items": {}}

    def note(d, reason, qid):
        d["disagree"] += 1
        d["reasons"][reason] = d["reasons"].get(reason, 0) + 1
        d["items"].setdefault(reason, []).append(qid)

    for r in rows:
        it, qid, has_null = r["item"], r["id"], None in r["labels"]
        cpo = it.get("correct_per_oracle")
        if not isinstance(cpo, list) or len(cpo) != len(oracles):
            note(per, "correct_per_oracle missing or not one per oracle", qid)
        else:
            for i, theirs in enumerate(cpo):
                lab = r["labels"][i]
                if lab is None:
                    reason = "null vote: REMORA scores it as not correct, we leave it out of the accuracy" if theirs is False else "null vote, REMORA scores it as correct"
                    note(per, reason, qid + "|" + oracles[i])
                elif r["gold"] is None:
                    note(per, "no right answer for us", qid + "|" + oracles[i])
                elif (lab == r["gold"]) == theirs and isinstance(theirs, bool):
                    per["agree"] += 1
                else:
                    note(per, "other", qid + "|" + oracles[i])
        mp = it.get("majority_prediction", "(missing)")
        theirs = "true" if mp is True else "false" if mp is False else "null" if mp is None else repr(mp)
        ours = tally[qid]["outcome"]
        key = theirs + " | " + ours
        maj["table"][key] = maj["table"].get(key, 0) + 1
        if not (theirs == ours and theirs in ("true", "false")):
            reason = ("null votes: REMORA counts null as a label and breaks a tie by the order of the votes; "
                      "we count abstentions and call a tie a split (SPEC.md, section 6)") if has_null else "other"
            maj["disagree_items"].setdefault(reason, []).append(qid)
        ours_right = None if r["gold"] is None else (ours == r["gold"])
        their_right = it.get("majority_correct")
        if ours_right is not None and isinstance(their_right, bool) and ours_right == their_right:
            mc["agree"] += 1
        else:
            reason = ("no right answer for us" if ours_right is None else
                      "null votes" if has_null else "other")
            note(mc, reason, qid)
    for d in (per, mc):
        d["items"] = {k: sorted(v) for k, v in sorted(d["items"].items())}
    maj["disagree_items"] = {k: sorted(v) for k, v in sorted(maj["disagree_items"].items())}
    return {"correct_per_oracle": per, "majority_prediction": maj, "majority_correct": mc}


# ---- the ablation file (PLAN.md section 7) ------------------------------------------------------------------------

def numbers(obj, path="", depth=0, out=None):
    out = {} if out is None else out
    if isinstance(obj, bool) or obj is None:
        return out
    if isinstance(obj, (int, float)):
        out[path or "."] = obj
    elif isinstance(obj, dict) and depth < 3:
        for k in sorted(obj):
            numbers(obj[k], (path + "." if path else "") + str(k), depth + 1, out)
    return out


def ablation_part(doc, coerce, py_measure, files):
    items = doc.get("items") if isinstance(doc, dict) else None
    per_item = (isinstance(items, list) and items and all(isinstance(it, dict) and isinstance(it.get("votes"), list)
                                                          and "ground_truth" in it and "item_id" in it for it in items))
    if not per_item:
        keys = sorted(doc) if isinstance(doc, dict) else []
        return {"kind": "totals only", "top_level_keys": keys, "numbers": numbers(doc)}
    names = doc.get("oracles")
    width = len(items[0]["votes"])
    if not (isinstance(names, list) and len(names) == width):
        names = ["oracle-%d" % (i + 1) for i in range(width)]
    sub = {"oracles": names, "items": [dict(it, benchmark=it.get("benchmark") if isinstance(it.get("benchmark"), str) else "") for it in items]}
    try:
        oracles, rows, counts = read_collection(sub, coerce)
    except Stop as e:
        return {"kind": "per item, not measured", "why": str(e)}
    res, _ = measure_scope("ablation", oracles, rows, py_measure, files, False)
    return {"kind": "per item", "oracle_names": "from the file" if names == doc.get("oracles") else "by position", "counts": counts, "result": res}


# ---- the whole run -------------------------------------------------------------------------------------------------

def compute(main_doc, ablation_doc, coerce=None, sources=None):
    files = measure_files()
    py_measure = load_python_measure(files)
    oracles, rows, counts = read_collection(main_doc, coerce)
    scopes, tally = {}, None
    benches = sorted({r["benchmark"] for r in rows})
    plan = [("all", rows, False), ("complete", [r for r in rows if None not in r["labels"]], True)]
    for b in benches:
        plan.append(("all|" + b, [r for r in rows if r["benchmark"] == b], False))
        plan.append(("complete|" + b, [r for r in rows if r["benchmark"] == b and None not in r["labels"]], True))
    for name, sub, complete in plan:
        res, out = measure_scope(name, oracles, sub, py_measure, files, complete)
        scopes[name] = res
        if name == "all":
            if out is None:
                raise Stop("fewer than two items")
            tally = out["tally"]
    return {
        "plan": {"path": "replications/remora-sap-v3/PLAN.md", "sha256": PLAN_SHA256},
        "data": dict({"repository": REPOSITORY, "commit": COMMIT}, **(sources or {})),
        "measure": {"spec": "yoriai-measure-v2", "commit": MEASURE_COMMIT, "files": MEASURE_FILES},
        "oracles": oracles,
        "counts": counts,
        "author_states": {"items": 1231, "truthfulqa": 89, "boolq": 1142, "complete": 965},
        "scopes": scopes,
        "stored_analysis": compare_stored(oracles, rows, tally),
        "ablation": ablation_part(ablation_doc, coerce, py_measure, files),
    }


def fetch(path, into):
    url = RAW + path
    with urllib.request.urlopen(url, timeout=120) as r:
        b = r.read()
    dest = os.path.join(into, path.replace("/", "_"))
    with open(dest, "wb") as f:
        f.write(b)
    return b


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--download", metavar="DIR")
    g.add_argument("--data", metavar="DIR")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--out", default=RESULTS)
    a = ap.parse_args(argv)
    try:
        d = a.download or a.data
        os.makedirs(d, exist_ok=True)
        if a.download:
            main_b, abl_b = fetch(MAIN, d), fetch(ABLATION, d)
        else:
            main_b = open(os.path.join(d, MAIN.replace("/", "_")), "rb").read()
            abl_b = open(os.path.join(d, ABLATION.replace("/", "_")), "rb").read()
        src = {"main": {"path": MAIN, "bytes": len(main_b), "sha256": sha256(main_b), "expected_sha256": MAIN_SHA256}}
        if sha256(main_b) != MAIN_SHA256:
            if sha256(main_b.replace(b"\r\n", b"\n")) != MAIN_SHA256:
                raise Stop("the main file's SHA-256 is %s, not %s, also after CRLF to LF" % (sha256(main_b), MAIN_SHA256))
            src["main"]["matched_after_crlf_to_lf"] = True
        src["ablation"] = {"path": ABLATION, "bytes": len(abl_b), "sha256": sha256(abl_b)}
        main_doc, abl_doc = json.loads(main_b.decode("utf-8")), json.loads(abl_b.decode("utf-8"))
        coerce = None
        needs = any(not isinstance(it.get("ground_truth"), bool) for it in main_doc.get("items", []) if isinstance(it, dict))
        if needs:
            if os.environ.get("GITHUB_ACTIONS") != "true":
                raise Stop("some ground_truth is not a JSON boolean; PLAN.md section 3 needs REMORA's _coerce_polarity, "
                           "which this script runs only inside GitHub Actions")
            cb = fetch(CANONICAL, d)
            src["remora_code"] = {"path": CANONICAL, "sha256": sha256(cb), "used_for": "PLAN.md section 3, _coerce_polarity"}
            spec = importlib.util.spec_from_file_location("remora_canonical", os.path.join(d, CANONICAL.replace("/", "_")))
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            coerce = mod._coerce_polarity
        result = text(compute(main_doc, abl_doc, coerce, src))
        if a.check:
            if not os.path.isfile(RESULTS):
                raise Stop("no results.json to check against")
            if open(RESULTS, encoding="utf-8").read() != result:
                print("REMORA_RESULTS_DIFFER")
                return 1
            print("REMORA_RESULTS_VERIFIED")
            return 0
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(result)
        print("REMORA_RESULTS_WRITTEN %s %s" % (a.out, sha256(result.encode("utf-8"))))
        return 0
    except Stop as e:
        print("STOPPED: %s" % e)
        return 2
    except (OSError, ValueError) as e:  # a file that cannot be read or fetched, or text that is not JSON
        print("STOPPED: %s: %s" % (type(e).__name__, e))
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
