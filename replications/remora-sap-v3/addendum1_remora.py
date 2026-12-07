#!/usr/bin/env python3
"""ADDENDUM-1.md, the parts that run REMORA's own code: run only inside this repository's GitHub Actions.

  python3 replications/remora-sap-v3/addendum1_remora.py --a REMORA_AT_A --b REMORA_AT_B --out DIR

REMORA's public repository is checked out twice, at the two commits ADDENDUM-1.md pins. Everything is written into
DIR, never into this repository:

  part2_remora.json      section 2: CorrelationMatrix for windows 200, 500 and 1,231, fed as ADDENDUM-1.md says
  splits_A.json          SAP v3's three splits by item id, from REMORA's own split function at A (and B, which must agree)
  stored_A.json          results/sap_v3_round_results.json as committed at A
  replay_A.json          section 1: REMORA's `analyze` at A (the stored tally)
  corrected_B.json       section 1: REMORA's `analyze-corrected` at B (the corrected tally)
  upper_A.json           section 4: `analyze` at A on a copy of the collection with every temperature raised by
                         0.08 times the window-500 upper bound of mean_rho
  upper_B.json           section 4: the same with `analyze-corrected` at B
  inputs_outputs.json    the commits and the SHA-256 of every file read and written

Each step that imports REMORA's code runs in its own process, inside the checkout it belongs to, so the two
checkouts never meet in one interpreter. The copy with raised temperatures is made in a git worktree inside DIR and
is never stored anywhere else. Ends with REMORA_ADDENDUM_RAN. Standard library only. Apache-2.0, Yakumo Co., Ltd.
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys

A_COMMIT = "45bcceaa48d3c35cd7c632588a7bfa17baccae5f"
B_COMMIT = "9850de5bba50cef75717c8b4855ab35d52d2f670"
COLLECTION = "results/sap_v3_collection.json"
COLLECTION_SHA256 = "9c878a1b1401a0bfd33ea257bbf560259dda4407ad199ce40461ef99289d38ad"
STORED_RESULTS = "results/sap_v3_round_results.json"
CORRECTED_RESULTS = "results/sap_v3_round_results_corrected.json"
WINDOWS = [200, 500, 1231]
UPPER_WINDOW = 500
RHO_WEIGHT = 0.08  # remora/thermodynamics.py at A: estimate_temperature's only term in rho_bar
HERE = os.path.abspath(__file__)


class Stop(Exception):
    pass


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def collection_sha256(path):
    """The SHA-256 PLAN.md checks: of the bytes as they are, or with CRLF read as LF."""
    raw = open(path, "rb").read()
    return hashlib.sha256(raw).hexdigest(), hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()


def git_head(repo):
    return subprocess.run(["git", "-C", repo, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()


def run(cmd, cwd):
    print("+ (%s) %s" % (os.path.basename(cwd), " ".join(cmd)), flush=True)
    r = subprocess.run(cmd, cwd=cwd)
    if r.returncode != 0:
        raise Stop("%s exited %d in %s" % (" ".join(cmd), r.returncode, cwd))


def sub(step, repo, *args):
    """Run one of this file's steps in a fresh interpreter whose REMORA is the one in repo."""
    run([sys.executable, HERE, "--step", step, "--repo", os.path.abspath(repo)] + list(args), cwd=repo)


# ---- steps that import REMORA's code (each in its own process) -----------------------------------------------------

def step_part2(repo, collection, out):
    sys.path[:0] = [repo, os.path.join(repo, "scripts")]
    from remora.canonical import CanonicalVerdict
    from remora.correlation import CorrelationMatrix
    from experiments.thermodynamic_eval import mean_rho
    data = json.load(open(collection, encoding="utf-8"))
    # The provider name each SAP v3 oracle answered under: CloudflareOracle.name, "cf/" + the model's last part.
    names = ["cf/" + m.split("/")[-1] for m in data["oracles"]]
    result = {"names": names, "windows": {}}
    for w in WINDOWS:
        cm = CorrelationMatrix(window_size=w)
        series = []
        for item in data["items"]:
            series.append(mean_rho(cm, names))
            cm.observe([(names[k], CanonicalVerdict(polarity=v, claim_hash="empty", magnitude=None, tags=()))
                        for k, v in enumerate(item["votes"])])
        pairs = []
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                a, b = names[i], names[j]
                key = cm._pair_key(a, b)
                pairs.append({"pair": list(key), "rho": cm.rho(a, b), "rho_observed": cm.rho_observed(a, b),
                              "n": len(cm._samples.get(key) or ())})
        result["windows"][str(w)] = {"pairs": pairs, "mean_rho_after_last": mean_rho(cm, names),
                                     "mean_rho_before_each_item": series}
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=1)


def step_splits(repo, collection, out, corrected):
    sys.path[:0] = [repo, os.path.join(repo, "scripts")]
    import experiments.sap_v3_round as s
    rows = json.load(open(collection, encoding="utf-8"))["items"]
    if corrected:
        rows = [s.corrected_majority_row(r) for r in rows]
    dev, riskcal, test = s.three_way_split(rows)
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"dev": [r["item_id"] for r in dev], "riskcal": [r["item_id"] for r in riskcal],
                   "test": [r["item_id"] for r in test]}, f, indent=1)


# ---- the run --------------------------------------------------------------------------------------------------------

def worktree_with_raised_temperatures(repo, path, series):
    """A git worktree of repo at HEAD whose collection has every temperature raised by RHO_WEIGHT * bounded rho."""
    run(["git", "worktree", "add", "--detach", "-q", path, "HEAD"], cwd=repo)
    target = os.path.join(path, COLLECTION)
    data = json.load(open(target, encoding="utf-8"))
    if len(series) != len(data["items"]):
        raise Stop("the mean_rho series and the collection differ in length")
    for item, rho in zip(data["items"], series):
        t = item["temperature"]
        if not isinstance(t, (int, float)) or isinstance(t, bool):
            raise Stop("a temperature that is not a number: %r" % (t,))
        item["temperature"] = t + RHO_WEIGHT * max(0.0, min(rho, 1.0))
    with open(target, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--a")
    ap.add_argument("--b")
    ap.add_argument("--out")
    ap.add_argument("--step", help=argparse.SUPPRESS)
    ap.add_argument("--repo", help=argparse.SUPPRESS)
    ap.add_argument("--collection", help=argparse.SUPPRESS)
    ap.add_argument("--to", help=argparse.SUPPRESS)
    ap.add_argument("--corrected", action="store_true", help=argparse.SUPPRESS)
    a = ap.parse_args(argv)
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise Stop("this script runs REMORA's code, which ADDENDUM-1.md allows only inside GitHub Actions")
    if a.step == "part2":
        return step_part2(a.repo, a.collection, a.to)
    if a.step == "splits":
        return step_splits(a.repo, a.collection, a.to, a.corrected)
    if not (a.a and a.b and a.out):
        raise Stop("--a, --b and --out are needed")
    A, B, OUT = os.path.abspath(a.a), os.path.abspath(a.b), os.path.abspath(a.out)
    os.makedirs(OUT, exist_ok=True)
    if git_head(A) != A_COMMIT or git_head(B) != B_COMMIT:
        raise Stop("the checkouts are not at the commits ADDENDUM-1.md pins: %s, %s" % (git_head(A), git_head(B)))
    io = {"schema": "yoriai-remora-addendum1-io-v1", "A": A_COMMIT, "B": B_COMMIT, "read": {}, "written": {}}
    for name, repo in (("A", A), ("B", B)):
        raw, lf = collection_sha256(os.path.join(repo, COLLECTION))
        if COLLECTION_SHA256 not in (raw, lf):
            raise Stop("the collection at %s has SHA-256 %s (%s with LF), not %s" % (name, raw, lf, COLLECTION_SHA256))
        io["read"]["%s:%s" % (name, COLLECTION)] = raw
    stored = os.path.join(A, STORED_RESULTS)
    io["read"]["A:" + STORED_RESULTS] = sha256_file(stored)
    shutil.copyfile(stored, os.path.join(OUT, "stored_A.json"))
    collection_a = os.path.join(A, COLLECTION)

    # Section 2, with REMORA's own CorrelationMatrix, and the splits from REMORA's own split function.
    sub("part2", A, "--collection", collection_a, "--to", os.path.join(OUT, "part2_remora.json"))
    sub("splits", A, "--collection", collection_a, "--to", os.path.join(OUT, "splits_A.json"))
    sub("splits", B, "--collection", os.path.join(B, COLLECTION), "--to", os.path.join(OUT, "splits_B.json"), "--corrected")
    if json.load(open(os.path.join(OUT, "splits_A.json"))) != json.load(open(os.path.join(OUT, "splits_B.json"))):
        raise Stop("REMORA's split differs between A and B")

    # Section 1: the stored tally at A, the corrected tally at B.
    run([sys.executable, "experiments/sap_v3_round.py", "analyze"], cwd=A)
    shutil.copyfile(os.path.join(A, STORED_RESULTS), os.path.join(OUT, "replay_A.json"))
    run([sys.executable, "experiments/sap_v3_round.py", "analyze-corrected"], cwd=B)
    shutil.copyfile(os.path.join(B, CORRECTED_RESULTS), os.path.join(OUT, "corrected_B.json"))

    # Section 4: the far end of what the term SAP v3 never fed could have done.
    series = json.load(open(os.path.join(OUT, "part2_remora.json")))["windows"][str(UPPER_WINDOW)]["mean_rho_before_each_item"]
    for name, repo, stage, produced, out_name in (("A", A, "analyze", STORED_RESULTS, "upper_A.json"),
                                                  ("B", B, "analyze-corrected", CORRECTED_RESULTS, "upper_B.json")):
        wt = os.path.join(OUT, "worktree-upper-" + name)
        worktree_with_raised_temperatures(repo, wt, series)
        run([sys.executable, "experiments/sap_v3_round.py", stage], cwd=wt)
        shutil.copyfile(os.path.join(wt, produced), os.path.join(OUT, out_name))
        io["read"]["%s-upper:%s" % (name, COLLECTION)] = sha256_file(os.path.join(wt, COLLECTION))

    for f in sorted(os.listdir(OUT)):
        p = os.path.join(OUT, f)
        if os.path.isfile(p) and f.endswith(".json") and f != "inputs_outputs.json":
            io["written"][f] = sha256_file(p)
    with open(os.path.join(OUT, "inputs_outputs.json"), "w", encoding="utf-8") as f:
        json.dump(io, f, indent=1, sort_keys=True)
    print(json.dumps(io, indent=1, sort_keys=True))
    print("REMORA_ADDENDUM_RAN")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Stop as e:
        print("STOP: " + str(e))
        sys.exit(1)
