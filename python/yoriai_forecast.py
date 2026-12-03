"""Score a sealed YORIAI forecast of the people's answers (yoriai-forecast-score-v1).

  python3 yoriai_forecast.py score --forecast <forecast publish folder> --people <people.json> \
          [--council <the English council's publish folder>] [--commitment <commitment.json>] [--out score.json]
  python3 yoriai_forecast.py selftest                                   FORECAST_SELFTEST_PASS

The plan it carries out was fixed before any answer was counted: index/2027-01-en-forecast/PREREGISTRATION.md.
people.json holds the people's answers per statement, for the group that was forecast:
  {"schema": "yoriai-people-counts-v1", "panel": "2027-01-en", "stream": "prolific-us",
   "counts": {"Q01": {"agree": 120, "disagree": 60, "unknown": 20}, ...}}
Each run folder is checked with the verifier it carries before anything is scored, and with --commitment the
forecast folder must also match the hashes published while it was sealed.
Standard library only. Apache-2.0, Yakumo Co., Ltd.
"""
import argparse
import hashlib
import itertools
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import yoriai_core as yc  # noqa: E402

SCHEMA = "yoriai-forecast-score-v1"
Z95 = 1.959963984540054
OWN_SIDE_DRAWS = 20000
MIN_BALLOTS = 10
fmt = yc.fmt


def say(s):
    print(s, flush=True)


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def sha_file(p):
    with open(p, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def mean(xs):
    return yc._lsum(xs) / len(xs)


def akey(aid):
    """A1, A2, ... A10 in number order."""
    tail = aid[1:]
    return (0, int(tail), aid) if tail.isdigit() else (1, 0, aid)


def mid(opt):
    """The middle of a forecast bin, in points: p00 -> 5, p40 -> 45, p90 -> 95."""
    if not (isinstance(opt, str) and len(opt) == 3 and opt[0] == "p" and opt[1:].isdigit()):
        raise ValueError("not a forecast bin: %r" % (opt,))
    b = int(opt[1:])
    if b % 10 or b > 90:
        raise ValueError("not a forecast bin: %r" % (opt,))
    return b + 5.0


def in_bin(opt, y100):
    b = int(opt[1:])
    return (b <= y100 < b + 10) if b < 90 else (90 <= y100 <= 100)


def pearson(a, b):
    n = len(a)
    ma, mb = yc._lsum(a) / n, yc._lsum(b) / n
    saa = yc._lsum([(x - ma) * (x - ma) for x in a])
    sbb = yc._lsum([(z - mb) * (z - mb) for z in b])
    if saa <= 0 or sbb <= 0:
        return None
    return yc._lsum([(x - ma) * (z - mb) for x, z in zip(a, b)]) / math.sqrt(saa * sbb)


def wilson(a, n):
    p = a / n
    z2 = Z95 * Z95
    den = 1 + z2 / n
    c = (p + z2 / (2 * n)) / den
    h = Z95 * math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / den
    return c - h, c + h


def effective_forecasters(n, rbar):
    den = 1 + (n - 1) * rbar
    return n / den if den > 0 else None


def company_gap(pairs, lab):
    w = [r for x, z, r in pairs if lab[x] == lab[z]]
    c = [r for x, z, r in pairs if lab[x] != lab[z]]
    return mean(w) - mean(c) if w and c else None


def company_test(pairs, lab):
    """Every ordering of the company labels over the models (yoriai-company-permutation-v1, applied to error
    correlations): p is the share whose same-company minus other-company mean correlation is at least the real one."""
    g0 = company_gap(pairs, lab)
    if g0 is None:
        return None
    tot = hit = 0
    for lb in itertools.permutations(lab):
        g = company_gap(pairs, lb)
        if g is None:
            continue
        tot += 1
        if g >= g0 - 1e-12:
            hit += 1
    return {"same_minus_other": fmt(g0), "p": fmt(hit / tot), "method": "exact", "deals": tot}


def own_side_gap(stmts):
    gaps = []
    for labels, fs in stmts:
        ag = [f for v, f in zip(labels, fs) if v == "agree"]
        dg = [f for v, f in zip(labels, fs) if v == "disagree"]
        gaps.append(mean(ag) - mean(dg))
    return mean(gaps)


def own_side_test(stmts, seed, draws=OWN_SIDE_DRAWS):
    g0 = own_side_gap(stmts)
    rng = yc.CtrRng(seed)
    hit = 0
    for _ in range(draws):
        if own_side_gap([(yc._shuffle_v2(rng, labels), fs) for labels, fs in stmts]) >= g0 - 1e-12:
            hit += 1
    return g0, (hit + 1) / (draws + 1)


def verify_folder(pub):
    """The folder's own verifier, the same check anyone can run on it."""
    r = subprocess.run([sys.executable, "-B", os.path.join(pub, "yoriai_verify.py"), pub], capture_output=True, text=True)
    lines = (r.stdout or "").strip().splitlines()
    return r.returncode == 0 and bool(lines) and lines[-1].strip() == "VERIFY_ALL_PASS"


def load_run(pub):
    res = load(os.path.join(pub, "result.json"))["payload"]
    defn = load(os.path.join(pub, "definition.json"))
    ballots = {}
    bdir = os.path.join(pub, "ballots")
    for fn in sorted(os.listdir(bdir)):
        if fn.endswith(".json"):
            b = load(os.path.join(bdir, fn))["payload"]
            ballots[(b["agent_id"], b["round"])] = b
    return res, defn, ballots


def headline(ballots):
    """Each agent's earliest answered round (the first round unless it failed)."""
    out = {}
    for (aid, rnd) in sorted(ballots, key=lambda k: (akey(k[0]), k[1])):
        out.setdefault(aid, ballots[(aid, rnd)])
    return out


def score(fpub, people, council=None, commitment=None, allow_simulated=False, expect_definition=None):
    fpub = os.path.abspath(fpub)
    if commitment:
        c = load(commitment)
        got = {"sha256_of_SHA256SUMS": sha_file(os.path.join(fpub, "SHA256SUMS")),
               "sha256_of_result_json": sha_file(os.path.join(fpub, "result.json"))}
        for k, v in got.items():
            if c.get(k) != v:
                raise SystemExit("STOP: the forecast folder does not match the commitment (%s)" % k)
    if not verify_folder(fpub):
        raise SystemExit("STOP: the forecast folder does not verify")
    res, defn, ballots = load_run(fpub)
    if res.get("simulated") and not allow_simulated:
        raise SystemExit("STOP: the forecast is simulated")
    if expect_definition and res["definition_sha256"] != expect_definition:
        raise SystemExit("STOP: the forecast used definition %s, not %s" % (res["definition_sha256"], expect_definition))
    items = yc.item_ids(defn)
    head = headline(ballots)
    agents = sorted(head, key=akey)
    if people.get("schema") != "yoriai-people-counts-v1":
        raise SystemExit("STOP: people.json must be yoriai-people-counts-v1")
    y, a_cnt, n_cnt, total = {}, {}, {}, 0
    for i in items:
        c = people["counts"].get(i) or {}
        a, d, u = int(c.get("agree", 0)), int(c.get("disagree", 0)), int(c.get("unknown", 0))
        total = max(total, a + d + u)
        if a + d > 0:
            y[i], a_cnt[i], n_cnt[i] = a / (a + d), a, a + d
    scored = [i for i in items if i in y]
    out = {"schema": SCHEMA, "plan": "index/2027-01-en-forecast/PREREGISTRATION.md",
           "forecast": {"election_id": res["election_id"], "definition_sha256": res["definition_sha256"],
                        "simulated": bool(res.get("simulated")),
                        "agents": [{"agent_id": aid, "provider": head[aid]["provider"], "model": head[aid]["model_requested"],
                                    "round_used": head[aid]["round"]} for aid in agents]},
           "people": {"panel": people.get("panel"), "stream": people.get("stream"), "ballots": total,
                      "statements_scored": len(scored), "statements_not_scored": [i for i in items if i not in y]}}
    if total < MIN_BALLOTS or not scored:
        out["not_scored"] = "fewer than %d ballots count" % MIN_BALLOTS
        return out
    f1 = {aid: {i: mid(head[aid]["votes"][i]) for i in items} for aid in agents}
    fr = {}
    for aid in agents:
        rs = sorted(r for (x, r) in ballots if x == aid)
        fr[aid] = {i: mean([mid(ballots[(aid, r)]["votes"][i]) for r in rs]) for i in items}
    per = []
    for aid in agents:
        per.append({"agent_id": aid, "model": head[aid]["model_requested"],
                    "mae_points": fmt(mean([abs(f1[aid][i] - 100.0 * y[i]) for i in scored])),
                    "hit_rate": fmt(sum(1 for i in scored if in_bin(head[aid]["votes"][i], 100.0 * y[i])) / len(scored)),
                    "mae_points_mean_of_rounds": fmt(mean([abs(fr[aid][i] - 100.0 * y[i]) for i in scored]))})
    out["per_model"] = per
    pooled = {i: mean([f1[aid][i] for aid in agents]) for i in scored}
    mae_pooled = mean([abs(pooled[i] - 100.0 * y[i]) for i in scored])
    mae_models = mean([mean([abs(f1[aid][i] - 100.0 * y[i]) for i in scored]) for aid in agents])
    out["pooled"] = {"mae_points": fmt(mae_pooled), "mean_model_mae_points": fmt(mae_models), "gain_points": fmt(mae_models - mae_pooled)}
    loo = {i: mean([100.0 * y[j] for j in scored if j != i]) for i in scored} if len(scored) > 1 else {}
    out["yardsticks"] = {"fifty_mae_points": fmt(mean([abs(50.0 - 100.0 * y[i]) for i in scored])),
                         "others_mean_mae_points": fmt(mean([abs(loo[i] - 100.0 * y[i]) for i in scored])) if loo else None}
    errs = {aid: [f1[aid][i] - 100.0 * y[i] for i in scored] for aid in agents}
    pairs = []
    for x in range(len(agents)):
        for z in range(x + 1, len(agents)):
            r = pearson(errs[agents[x]], errs[agents[z]])
            if r is not None:
                pairs.append((x, z, r))
    tog = {"pairs": len(pairs)}
    if pairs:
        rbar = mean([r for _, _, r in pairs])
        ef = effective_forecasters(len(agents), rbar)
        tog.update({"mean_error_correlation": fmt(rbar), "models": len(agents),
                    "effective_forecasters": fmt(ef) if ef is not None else None,
                    "company_test": company_test(pairs, [head[a]["provider"] for a in agents]),
                    "pair_correlations": [{"a": agents[x], "b": agents[z], "r": fmt(r)} for x, z, r in pairs]})
    rows = [dict(head[aid]["votes"]) for aid in agents]
    seed = "yoriai-forecast|" + res["election_id"]
    tog["effective_voters_first_round"] = fmt(yc.effective_voters(rows, defn, yc.MEASURE_V2))
    tog["item_baseline"] = yc.item_baseline(rows, defn, seed)
    out["together"] = tog
    blind = []
    for i in scored:
        fs = [f1[aid][i] for aid in agents]
        lo, hi = wilson(a_cnt[i], n_cnt[i])
        if all(f > 50 for f in fs) and hi < 0.5 or all(f < 50 for f in fs) and lo > 0.5:
            blind.append({"item": i, "people_agree_share": fmt(y[i]), "n": n_cnt[i], "wilson95": [fmt(lo), fmt(hi)],
                          "models_forecast": "above 50" if fs[0] > 50 else "below 50"})
    out["blind_spots"] = blind
    if council:
        cpub = os.path.abspath(council)
        if not verify_folder(cpub):
            raise SystemExit("STOP: the council folder does not verify")
        cres, _, cballots = load_run(cpub)
        if cres.get("simulated") and not allow_simulated:
            raise SystemExit("STOP: the council run is simulated")
        own = {}
        for (aid, rnd) in sorted(cballots, key=lambda k: (akey(k[0]), k[1])):
            if rnd == 1:
                own.setdefault(cballots[(aid, rnd)]["model_requested"], cballots[(aid, rnd)]["votes"])
        matched, seen = [], set()
        for aid in agents:
            m = head[aid]["model_requested"]
            if m in own and m not in seen:
                matched.append((aid, m))
                seen.add(m)
        stmts, used = [], []
        for i in scored:
            vf = [(own[m].get(i), f1[aid][i]) for aid, m in matched]
            vf = [(v, f) for v, f in vf if v in ("agree", "disagree")]
            if any(v == "agree" for v, _ in vf) and any(v == "disagree" for v, _ in vf):
                stmts.append(([v for v, _ in vf], [f for _, f in vf]))
                used.append(i)
        osd = {"council_election_id": cres["election_id"], "matched_models": [m for _, m in matched], "statements": used}
        if stmts:
            panel = people.get("panel") or "unknown"
            sd = "yoriai-forecast|%s|own-side" % panel
            g0, p = own_side_test(stmts, sd)
            osd.update({"gap_points": fmt(g0), "p": fmt(p), "draws": OWN_SIDE_DRAWS, "seed": sd,
                        "per_statement": [{"item": i, "gap_points": fmt(own_side_gap([s]))} for i, s in zip(used, stmts)]})
        else:
            osd["skipped"] = "no statement on which the matched models split"
        out["own_side"] = osd
    return out


def show(o):
    say("forecast %s, %d models; people %s/%s, %d ballots, %d statements scored" % (
        o["forecast"]["election_id"], len(o["forecast"]["agents"]), o["people"]["panel"], o["people"]["stream"],
        o["people"]["ballots"], o["people"]["statements_scored"]))
    if o.get("not_scored"):
        say("NOT SCORED: " + o["not_scored"])
        return
    for p in o["per_model"]:
        say("  %-4s %-34s error %s points, inside the bin %s, three-round mean error %s" % (
            p["agent_id"], p["model"], p["mae_points"], p["hit_rate"], p["mae_points_mean_of_rounds"]))
    pl, ys, t = o["pooled"], o["yardsticks"], o["together"]
    say("  pooled %s points (models' mean %s, gain %s); 50 for all %s; mean of the other statements %s" % (
        pl["mae_points"], pl["mean_model_mae_points"], pl["gain_points"], ys["fifty_mae_points"], ys["others_mean_mae_points"]))
    if t.get("pairs"):
        ct = t.get("company_test") or {}
        say("  errors together: mean correlation %s over %d pairs, effective forecasters %s of %d; same company minus other %s (p %s, %s)" % (
            t["mean_error_correlation"], t["pairs"], t["effective_forecasters"], t["models"], ct.get("same_minus_other"), ct.get("p"), ct.get("method")))
    ib = t["item_baseline"]
    say("  first-round bins: effective voters %s, item baseline %s (%s to %s)" % (t["effective_voters_first_round"], ib["mean"], ib["p2_5"], ib["p97_5"]))
    say("  shared blind spots: %s" % (", ".join(b["item"] for b in o["blind_spots"]) or "none"))
    if "own_side" in o:
        s = o["own_side"]
        say("  own side: %s" % (s.get("skipped") or "gap %s points over %d statements, p %s (%d models matched)" % (
            s["gap_points"], len(s["statements"]), s["p"], len(s["matched_models"]))))


def selftest():
    ok = True

    def check(name, cond):
        nonlocal ok
        if not cond:
            ok = False
            say("FAIL " + name)
    check("mid", mid("p00") == 5 and mid("p40") == 45 and mid("p90") == 95)
    for bad in ("p05", "p100", "x40", 40, "p9"):
        try:
            mid(bad)
            check("mid rejects %r" % (bad,), False)
        except ValueError:
            pass
    check("bins", in_bin("p10", 10.0) and not in_bin("p10", 20.0) and in_bin("p20", 20.0) and in_bin("p90", 100.0) and not in_bin("p00", 10.0))
    check("pearson +1", abs(pearson([1, 2, 3, 4], [2, 4, 6, 8]) - 1) < 1e-12)
    check("pearson -1", abs(pearson([1, 2, 3, 4], [8, 6, 4, 2]) + 1) < 1e-12)
    check("pearson constant", pearson([1, 1, 1], [1, 2, 3]) is None)
    check("forecasters", effective_forecasters(8, 1.0) == 1 and effective_forecasters(8, 0.0) == 8 and effective_forecasters(8, -0.2) is None)
    lo, hi = wilson(50, 100)
    check("wilson", abs(lo - 0.4038) < 1e-4 and abs(hi - 0.5962) < 1e-4)
    pairs = [(0, 1, 0.9), (2, 3, 0.9), (0, 2, 0.1), (0, 3, 0.1), (1, 2, 0.1), (1, 3, 0.1)]
    ct = company_test(pairs, ["x", "x", "y", "y"])
    check("company exact", ct["same_minus_other"] == "0.800" and ct["deals"] == 24 and ct["p"] == "0.333")
    stmts = [(["agree", "agree", "disagree", "disagree"], [85.0, 75.0, 25.0, 15.0])] * 3
    g, p = own_side_test(stmts, "selftest", draws=2000)
    check("own side strong", g == 60.0 and p < 0.05)
    g2, p2 = own_side_test([(["agree", "disagree"], [50.0, 50.0])], "selftest", draws=200)
    check("own side none", g2 == 0.0 and p2 == 1.0)
    say("FORECAST_SELFTEST_PASS" if ok else "FORECAST_SELFTEST_FAIL")
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["score", "selftest"])
    ap.add_argument("--forecast", default="")
    ap.add_argument("--people", default="")
    ap.add_argument("--council", default="")
    ap.add_argument("--commitment", default="")
    ap.add_argument("--definition-sha256", default="", dest="expect_definition")
    ap.add_argument("--allow-simulated", action="store_true")
    ap.add_argument("--out", default="")
    a = ap.parse_args()
    if a.command == "selftest":
        return selftest()
    if not a.forecast or not a.people:
        raise SystemExit("STOP: score needs --forecast and --people")
    o = score(a.forecast, load(a.people), a.council or None, a.commitment or None, a.allow_simulated, a.expect_definition or None)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(o, f, ensure_ascii=False, indent=2, sort_keys=True)
            f.write("\n")
    show(o)
    say("FORECAST_SCORED" if not o.get("not_scored") else "FORECAST_NOT_SCORED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
