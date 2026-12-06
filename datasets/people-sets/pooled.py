#!/usr/bin/env python3
"""YORIAI's three people sets read together, as datasets/people-sets/PREREGISTRATION.md fixed on 2026-12-06.

    python3 datasets/people-sets/pooled.py           # recompute each set, print the table and the verdict
    python3 datasets/people-sets/pooled.py --write   # the same, and write pooled_results.json (all three sets needed)
    python3 datasets/people-sets/pooled.py --check   # the same, and stop unless pooled_results.json holds exactly that

Each set's results.json is read only after that set's own compute.py --check has recomputed it from its signed record.
A set whose results.json is not published yet is listed as waiting. Standard library only. Apache-2.0.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATASETS = os.path.abspath(os.path.join(HERE, ".."))
SETS = ["grounding-60-en", "following-60-en", "scope-60-en"]
ROUNDS = ["1", "2", "3"]


def stop(msg):
    print("STOP: " + msg)
    sys.exit(1)


def num(x):
    return None if x is None else float(x)


def read_set(name):
    folder = os.path.join(DATASETS, name)
    res_path = os.path.join(folder, "results.json")
    if not os.path.exists(res_path):
        return None
    r = subprocess.run([sys.executable, os.path.join(folder, "compute.py"), "--check"], capture_output=True, text=True)
    if r.returncode != 0:
        stop("%s: compute.py --check did not pass, so its results.json is not read\n%s" % (name, (r.stdout + r.stderr)[-800:]))
    res = json.load(open(res_path, encoding="utf-8"))
    models = None
    cpath = os.path.join(folder, "commitment.json")
    if os.path.exists(cpath):
        agents = json.load(open(cpath, encoding="utf-8")).get("agents")
        if agents:
            models = {a["agent_id"]: a["model_requested"] for a in agents}
    out = {"models": models, "rounds": {}}
    for rd in ROUNDS:
        b = res["rounds"][rd]["brief"]
        pss = b.get("people_same_size") or {}
        bd = (b.get("beyond_difficulty") or {}).get("mean_error_phi") or {}
        je = b.get("joint_errors") or {}
        e, p_lo = num(b.get("effective_voters")), num(pss.get("p2_5"))
        phi, phi_hi = num(bd.get("observed")), num(bd.get("p97_5"))
        out["rounds"][rd] = {
            "E": b.get("effective_voters"), "P": {k: pss.get(k) for k in ("mean", "p2_5", "p97_5")},
            "phi": bd.get("observed"), "phi_explained": {k: bd.get(k) for k in ("mean", "p2_5", "p97_5")},
            "J": {"all_wrong": je.get("all_wrong"), "items_with_gold": je.get("questions")},
            "C1": None if e is None or p_lo is None else e < p_lo,
            "C2": None if phi is None or phi_hi is None else phi > phi_hi}
    return out


def verdict(sets, rd):
    present = [s for s in SETS if sets.get(s)]
    c1 = [sets[s]["rounds"][rd]["C1"] for s in present]
    c2 = [sets[s]["rounds"][rd]["C2"] for s in present]
    m1, m2 = [x for x in c1 if x is not None], [x for x in c2 if x is not None]
    out = {"sets_published": len(present), "C1_held": sum(m1), "C1_measurable": len(m1), "C2_held": sum(m2), "C2_measurable": len(m2),
           "C1_not_held_in": [s for s in present if sets[s]["rounds"][rd]["C1"] is False],
           "C2_not_held_in": [s for s in present if sets[s]["rounds"][rd]["C2"] is False],
           "not_measurable": [s for s in present if None in (sets[s]["rounds"][rd]["C1"], sets[s]["rounds"][rd]["C2"])]}
    if len(present) < len(SETS):
        out["text"] = "waiting for %s" % ", ".join(s for s in SETS if not sets.get(s))
    elif len(m1) == len(m2) == len(SETS) and all(m1) and all(m2):
        out["text"] = "The pattern held in all three sets."
    else:
        out["text"] = "C1 held in %d of %d measurable sets and C2 in %d of %d." % (sum(m1), len(m1), sum(m2), len(m2))
    return out


def main():
    write, check = "--write" in sys.argv[1:], "--check" in sys.argv[1:]
    sets = {s: read_set(s) for s in SETS}
    res = {"schema": "yoriai-people-sets-pooled-v1", "preregistration": "datasets/people-sets/PREREGISTRATION.md",
           "note": "No pooled p-value: the sets differ in task, gold rule and panel. Three of three in one direction would happen one time in eight if each set were a coin flip.",
           "sets": sets, "verdict": {rd: verdict(sets, rd) for rd in ROUNDS}}
    for s in SETS:
        x = sets[s]
        if not x:
            print("%-16s waiting for its results.json" % s)
            continue
        r = x["rounds"]["1"]
        print("%-16s E %s  P %s (95%% %s to %s)  phi %s (explained %s to %s)  all wrong %s of %s  C1 %s  C2 %s" % (
            s, r["E"], r["P"]["mean"], r["P"]["p2_5"], r["P"]["p97_5"], r["phi"], r["phi_explained"]["p2_5"], r["phi_explained"]["p97_5"],
            r["J"]["all_wrong"], r["J"]["items_with_gold"], r["C1"], r["C2"]))
    print("Round 1: " + res["verdict"]["1"]["text"])
    text = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    path = os.path.join(HERE, "pooled_results.json")
    complete = all(sets.values())
    if check:
        if not complete:
            stop("not all three sets are published yet")
        if open(path, encoding="utf-8").read() != text:
            stop("pooled_results.json differs from what the three sets give")
        print("POOLED_RESULTS_VERIFIED")
    elif write:
        if not complete:
            stop("pooled_results.json is written only once all three sets are published")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print("POOLED_RESULTS_WRITTEN pooled_results.json")
    else:
        print("POOLED_READ %d of 3 sets" % sum(1 for v in sets.values() if v))


if __name__ == "__main__":
    main()
