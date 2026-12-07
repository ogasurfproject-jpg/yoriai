#!/usr/bin/env python3
"""ADDENDUM-1.md: YORIAI's own part, and the comparison with what REMORA's code gave in the same run.

  python3 replications/remora-sap-v3/addendum1.py --collection FILE --run DIR             write addendum-1/results.json
  python3 replications/remora-sap-v3/addendum1.py --collection FILE --run DIR --check     compare with it instead
  python3 replications/remora-sap-v3/addendum1.py --collection FILE --check               the parts that need no run

FILE is REMORA's results/sap_v3_collection.json at commit A (its SHA-256 is checked). DIR is what
addendum1_remora.py wrote in the same GitHub Actions job. This script imports no REMORA code; where it computes what
REMORA's code also computes (section 2), it does so from the definitions, and every number must agree.

  section 1  REMORA's SAP v3 analysis under the stored tally (A) and the corrected one (B), side by side
  section 2  CorrelationMatrix fed the collected answers, windows 200, 500 and 1,231: REMORA's numbers and ours
  section 3  every accuracy on one footing: answered, coverage, accuracy over the answered, accuracy over all
  section 4  how far the term SAP v3 never fed could have moved it: item pairs whose order could change in each
             split, and REMORA's analysis at the far end of that range

Fractions are exact and rounded to three decimals, halves up, as in compute.py. Standard library only.
Apache-2.0, Yakumo Co., Ltd.
"""
import argparse
import hashlib
import json
import math
import os
import sys
from collections import deque
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DEFAULT = os.path.join(HERE, "addendum-1", "results.json")
ADDENDUM = os.path.join(HERE, "ADDENDUM-1.md")
PUBLISHED = os.path.join(HERE, "results.json")

A_COMMIT = "45bcceaa48d3c35cd7c632588a7bfa17baccae5f"
B_COMMIT = "9850de5bba50cef75717c8b4855ab35d52d2f670"
COLLECTION_SHA256 = "9c878a1b1401a0bfd33ea257bbf560259dda4407ad199ce40461ef99289d38ad"
WINDOWS = [200, 500, 1231]
UPPER_WINDOW = 500
RHO_WEIGHT = Fraction(8, 100)
Z = 1.6449  # remora/correlation.py: CorrelationMatrix.WILSON_Z, the one-sided 95% quantile
RUN_FILES = ["stored_A.json", "replay_A.json", "corrected_B.json", "upper_A.json", "upper_B.json"]


class Stop(Exception):
    pass


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def r3(fr):
    """An exact fraction to three decimals, halves up, as text."""
    fr = Fraction(fr)
    d = Decimal(fr.numerator) / Decimal(fr.denominator)
    return str(d.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP))


# ---- the collection ---------------------------------------------------------------------------------------------------

def read_collection(path):
    raw = open(path, "rb").read()
    if COLLECTION_SHA256 not in (sha256_bytes(raw), sha256_bytes(raw.replace(b"\r\n", b"\n"))):
        raise Stop("the collection's SHA-256 is not the one PLAN.md and ADDENDUM-1.md fix")
    doc = json.loads(raw.decode("utf-8"))
    oracles, items = doc["oracles"], doc["items"]
    for it in items:
        if len(it["votes"]) != len(oracles) or any(v not in (True, False, None) for v in it["votes"]):
            raise Stop("an item whose votes are not one true, false or null per oracle")
        if it["ground_truth"] not in (True, False):
            raise Stop("a right answer that is not a JSON boolean; the replication's compute.py handles that case")
        t = it["temperature"]
        if isinstance(t, bool) or not isinstance(t, (int, float)) or not math.isfinite(t):
            raise Stop("a temperature that is not a finite number")
    return oracles, items


# ---- section 2: the agreement matrix, from the definitions ----------------------------------------------------------

def wilson_upper(s, n):
    """CorrelationMatrix.rho's bound: the upper end of the one-sided Wilson interval at Z; 0.0 when n is 0."""
    if n <= 0:
        return 0.0
    p = s / n
    z2 = Z * Z
    denom = 1.0 + z2 / n
    centre = p + z2 / (2 * n)
    margin = Z * math.sqrt(p * (1.0 - p) / n + z2 / (4 * n * n))
    return min(1.0, (centre + margin) / denom)


def agreement(names, items, window):
    """Feed every item in file order; read the mean bound over the pairs before each item, then add the item."""
    keys = [((a, b) if a <= b else (b, a)) for i, a in enumerate(names) for b in names[i + 1:]]
    idx = [(i, j) for i in range(len(names)) for j in range(i + 1, len(names))]
    win = {k: deque(maxlen=window) for k in keys}

    def mean_bound():
        vals = [wilson_upper(sum(win[k]), len(win[k])) for k in keys]
        return sum(vals) / len(vals) if vals else 0.0

    series = []
    for it in items:
        series.append(mean_bound())
        for k, (i, j) in zip(keys, idx):
            win[k].append(1 if it["votes"][i] == it["votes"][j] else 0)
    pairs = [{"pair": list(k), "rho": wilson_upper(sum(win[k]), len(win[k])),
              "rho_observed": (sum(win[k]) / len(win[k]) if win[k] else 0.0), "n": len(win[k])} for k in keys]
    return {"pairs": pairs, "mean_rho_after_last": mean_bound(), "mean_rho_before_each_item": series}


def summary(series):
    return {"items": len(series), "smallest": min(series), "largest": max(series), "mean": sum(series) / len(series)}


def section2(names, items, remora):
    ours = {str(w): agreement(names, items, w) for w in WINDOWS}
    out = {"names": names, "yoriai": {}, "remora": None, "agree": None, "largest_difference": None}
    for w, r in ours.items():
        out["yoriai"][w] = {"pairs": r["pairs"], "mean_rho_after_last": r["mean_rho_after_last"],
                            "mean_rho_before_each_item": summary(r["mean_rho_before_each_item"])}
    if remora is not None:
        if remora["names"] != names:
            raise Stop("REMORA's run fed other oracle names than this script")
        diff, same = 0.0, True
        out["remora"] = {}
        for w in ours:
            rw = remora["windows"][w]
            out["remora"][w] = {"pairs": rw["pairs"], "mean_rho_after_last": rw["mean_rho_after_last"],
                                "mean_rho_before_each_item": summary(rw["mean_rho_before_each_item"])}
            a = [x for p in ours[w]["pairs"] for x in (p["rho"], p["rho_observed"], p["n"])] + \
                [ours[w]["mean_rho_after_last"]] + ours[w]["mean_rho_before_each_item"]
            b = [x for p in rw["pairs"] for x in (p["rho"], p["rho_observed"], p["n"])] + \
                [rw["mean_rho_after_last"]] + rw["mean_rho_before_each_item"]
            if [p["pair"] for p in ours[w]["pairs"]] != [p["pair"] for p in rw["pairs"]] or len(a) != len(b):
                raise Stop("REMORA's matrix and ours do not list the same pairs or the same items")
            for x, y in zip(a, b):
                same = same and x == y
                diff = max(diff, abs(x - y))
        out["agree"], out["largest_difference"] = same, diff
    return out, ours


# ---- section 3: one footing -------------------------------------------------------------------------------------------

def yoriai_outcome(votes):
    """The replication's tally (PLAN.md section 6, SPEC.md section 6): abstention is an option; a tie for the most is a split."""
    counts = {"true": sum(v is True for v in votes), "false": sum(v is False for v in votes),
              "abstain": sum(v is None for v in votes)}
    top = max(counts.values())
    winners = [k for k, c in counts.items() if c == top]
    return winners[0] if len(winners) == 1 else "split"


def corrected_b(votes):
    """The corrected tally of B (#1301): a winner needs more votes than the other answer and than the abstentions."""
    yes, no, ab = sum(v is True for v in votes), sum(v is False for v in votes), sum(v is None for v in votes)
    if yes > max(no, ab):
        return True
    if no > max(yes, ab):
        return False
    return None


def footing(answered, correct, items):
    return {"items": items, "answered": answered, "correct": correct,
            "coverage": r3(Fraction(answered, items)),
            "accuracy_over_answered": r3(Fraction(correct, answered)) if answered else None,
            "accuracy_over_all": r3(Fraction(correct, items))}


def section3(oracles, items):
    scopes = {"all": items, "complete": [it for it in items if None not in it["votes"]]}
    out = {}
    for name, rows in scopes.items():
        n = len(rows)
        block = {}
        for k, o in enumerate(oracles):
            ans = [it for it in rows if it["votes"][k] is not None]
            block[o] = footing(len(ans), sum(it["votes"][k] == it["ground_truth"] for it in ans), n)
        yo = [yoriai_outcome(it["votes"]) for it in rows]
        ya = [(o, it) for o, it in zip(yo, rows) if o in ("true", "false")]
        block["majority, YORIAI's tally"] = footing(len(ya), sum((o == "true") == it["ground_truth"] for o, it in ya), n)
        block["majority, YORIAI's tally"]["splits"] = yo.count("split")
        block["majority, YORIAI's tally"]["abstentions"] = yo.count("abstain")
        sa = [it for it in rows if it["majority_prediction"] in (True, False)]
        block["majority, stored"] = footing(len(sa), sum(bool(it["majority_correct"]) for it in sa), n)
        cb = [(corrected_b(it["votes"]), it) for it in rows]
        cba = [(p, it) for p, it in cb if p is not None]
        block["majority, corrected tally of B"] = footing(len(cba), sum(p == it["ground_truth"] for p, it in cba), n)
        out[name] = block
    # The published replication must be what this script counts.
    pub = json.load(open(PUBLISHED, encoding="utf-8"))["scopes"]["all"]["gold"]
    mine = out["all"]["majority, YORIAI's tally"]
    if r3(Fraction(mine["correct"], mine["items"])) != pub["majority_accuracy"] or mine["splits"] != pub["split_questions"]:
        raise Stop("this script's tally does not give the published majority accuracy and splits")
    return out


# ---- section 4: how far the missing term could have moved SAP v3 -----------------------------------------------------

def could_change(temps, bounds):
    """Pairs whose order by temperature could change when each temperature may rise by anything up to its bound."""
    n, changeable = len(temps), 0
    for i in range(n):
        ti, ui = temps[i], bounds[i]
        for j in range(i + 1, n):
            d, uj = ti - temps[j], bounds[j]
            if d > 0:
                changeable += d - uj <= 0
            elif d < 0:
                changeable += d + ui >= 0
            else:
                changeable += ui > 0 or uj > 0
    return {"items": n, "pairs": n * (n - 1) // 2, "could_change": changeable,
            "share": r3(Fraction(changeable, max(n * (n - 1) // 2, 1)))}


def section4(items, series500, splits):
    temps = {it["item_id"]: Fraction(it["temperature"]) for it in items}
    bound = {it["item_id"]: RHO_WEIGHT * Fraction(max(0.0, min(r, 1.0))) for it, r in zip(items, series500)}
    out = {"pairs_whose_order_could_change": {}}
    for name in ("dev", "riskcal", "test"):
        ids = splits[name]
        out["pairs_whose_order_could_change"][name] = could_change([temps[i] for i in ids], [bound[i] for i in ids])
    return out


# ---- sections 1 and 4: REMORA's analysis files, side by side ----------------------------------------------------------

def leaves(obj, path="", out=None):
    out = {} if out is None else out
    if isinstance(obj, dict):
        for k, v in obj.items():
            leaves(v, path + "." + k if path else k, out)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            leaves(v, "%s[%d]" % (path, i), out)
    elif isinstance(obj, str):
        if len(obj) <= 80:
            out[path] = obj
    else:
        out[path] = obj
    return out


def side_by_side(run):
    files = {f[:-5]: leaves(json.load(open(os.path.join(run, f), encoding="utf-8"))) for f in RUN_FILES}
    paths = sorted(set().union(*[set(v) for v in files.values()]))
    table = {p: {k: files[k].get(p) for k in files} for p in paths}
    differs = [p for p in paths if files["stored_A"].get(p) != files["replay_A"].get(p)]
    return table, differs


# ---- the whole --------------------------------------------------------------------------------------------------------

def compute(collection, run):
    oracles, items = read_collection(collection)
    names = ["cf/" + m.split("/")[-1] for m in oracles]
    remora2 = json.load(open(os.path.join(run, "part2_remora.json"), encoding="utf-8")) if run else None
    sec2, ours = section2(names, items, remora2)
    res = {"schema": "yoriai-remora-addendum1-results-v1",
           "addendum_sha256": sha256_bytes(open(ADDENDUM, "rb").read()),
           "commits": {"A": A_COMMIT, "B": B_COMMIT}, "collection_sha256": COLLECTION_SHA256,
           "section_2": sec2, "section_3": section3(oracles, items)}
    if run:
        if sec2["agree"] is not True:
            raise Stop("REMORA's CorrelationMatrix and YORIAI's computation differ (largest difference %r)" % sec2["largest_difference"])
        io = json.load(open(os.path.join(run, "inputs_outputs.json"), encoding="utf-8"))
        if io["A"] != A_COMMIT or io["B"] != B_COMMIT:
            raise Stop("the run was not at the commits ADDENDUM-1.md pins")
        splits = json.load(open(os.path.join(run, "splits_A.json"), encoding="utf-8"))
        table, differs = side_by_side(run)
        res["run"] = {"inputs_outputs": io}
        res["splits"] = splits
        res["section_1"] = {"replay_A_differs_from_stored_A_at": differs, "table": table}
    else:
        prev = json.load(open(OUT_DEFAULT, encoding="utf-8")) if os.path.exists(OUT_DEFAULT) else None
        splits = prev["splits"] if prev else None
    if splits:
        res["section_4"] = section4(items, ours[str(UPPER_WINDOW)]["mean_rho_before_each_item"], splits)
    return res


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--collection", required=True)
    ap.add_argument("--run", default="")
    ap.add_argument("--out", default=OUT_DEFAULT)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args(argv)
    res = compute(a.collection, a.run or None)
    text = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    if a.check:
        old = json.load(open(a.out, encoding="utf-8"))
        keys = [k for k in res if a.run or k not in ("run", "section_1")]

        def part(doc, k):
            # Without a run, section 2 holds only YORIAI's own numbers, which must equal the published ones.
            v = doc.get(k)
            return {"names": v.get("names"), "yoriai": v.get("yoriai")} if k == "section_2" and not a.run and v else v
        bad = [k for k in keys if part(res, k) != part(old, k)]
        if bad:
            raise Stop("these parts differ from %s: %s" % (a.out, ", ".join(bad)))
        print("REMORA_ADDENDUM1_VERIFIED %s (%s)" % (a.out, ", ".join(sorted(keys))))
        return 0
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(text)
    print("REMORA_ADDENDUM1_WRITTEN %s sha256 %s" % (a.out, sha256_bytes(text.encode("utf-8"))))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Stop as e:
        print("STOP: " + str(e))
        sys.exit(1)
