"""YORIAI verifier. Recomputes every claim in result.json from the published folder only.
  python3 yoriai_verify.py <publish folder>
Standard library only. Exits 0 only when every check passes.
"""
import csv
import io
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import afterai_core as ac  # noqa: E402
import yoriai_core as yc  # noqa: E402


def _load(p):
    with open(p, "r", encoding="utf-8") as f:
        return json.load(f)


def verify_dir(pub, quiet=False):
    res = []

    def check(name, ok, detail=""):
        res.append((name, bool(ok), detail))

    try:
        keys = _load(os.path.join(pub, "keys.json"))
        defn = _load(os.path.join(pub, "definition.json"))
        roster = _load(os.path.join(pub, "roster.json"))
        result = _load(os.path.join(pub, "result.json"))
    except Exception as e:
        check("load published files", False, repr(e)[:120])
        return _finish(res, quiet)
    ok, why = ac.open_envelope(result, keys["officer"]["public_key"])
    check("result signed by the officer key", ok, why)
    R = result["payload"]
    eid, rounds = R["election_id"], R["rounds"]
    dsha = ac.sha256_hex(ac.canonical(defn))
    check("definition hash matches the result", dsha == R["definition_sha256"])
    check("definition is well formed", not yc.check_definition(defn), "; ".join(yc.check_definition(defn)))
    check("critical elections stay awaiting a human decision", (R.get("status") == "awaiting_human_decision") == bool(defn.get("critical")))
    agents = {}
    for att in roster:
        ok, why = ac.open_envelope(att, keys["owner"]["public_key"])
        p = att["payload"]
        check("attestation %s signed by the owner key" % p.get("agent_id"), ok, why)
        check("attestation %s belongs to this election" % p.get("agent_id"), p.get("election_id") == eid and p.get("rounds") == rounds)
        if p.get("agent_id") in agents:
            check("attestation %s is not duplicated" % p.get("agent_id"), False)
        agents[p["agent_id"]] = p
    failed = set((f["agent_id"], f["round"]) for f in R.get("failed", []))
    bal_all, counted = [], set()
    rc = defn.get("reason_chars", 60) * 2
    for aid, att in sorted(agents.items()):
        for rnd in range(1, rounds + 1):
            jid = "%s.r%d" % (aid, rnd)
            bp = os.path.join(pub, "ballots", jid + ".json")
            if not os.path.exists(bp):
                check("%s has a ballot or is listed as failed" % jid, (aid, rnd) in failed)
                continue
            check("%s is not both counted and listed as failed" % jid, (aid, rnd) not in failed)
            bal = _load(bp)
            ok, why = ac.open_envelope(bal, att["agent_public_key"])
            check("%s signed by its attested agent key" % jid, ok, why)
            b = bal["payload"]
            same = all(b.get(k) == att.get(k) for k in ("election_id", "agent_id", "panel", "provider", "model_requested"))
            check("%s matches its attestation and round" % jid, same and b.get("round") == rnd)
            check("%s refers to this definition" % jid, b.get("definition_sha256") == dsha)
            try:
                raw = _load(os.path.join(pub, "raw", jid + ".json"))
            except Exception as e:
                check("%s has its raw reply record" % jid, False, repr(e)[:80])
                continue
            txt = raw.get("final_text") or ""
            check("%s raw reply hash" % jid, ac.sha256_hex(txt.encode("utf-8")) == b.get("raw_response_sha256"))
            check("%s model_reported matches the raw record" % jid, raw.get("model_reported") == b.get("model_reported"))
            parsed, perr = yc.parse_choice_text(txt, defn, rc)
            check("%s votes re-read from the raw reply" % jid, parsed is not None and parsed["votes"] == b.get("votes")
                  and parsed["reasons"] == b.get("reasons") and parsed["note"] == b.get("note"), perr or "")
            if defn.get("ask") == "each_item":
                calls = {c.get("item"): c for c in raw.get("item_calls") or []}
                good = parsed is not None and sorted(calls) == sorted(yc.item_ids(defn))
                for it in defn["items"] if good else []:
                    c = calls[it["id"]]
                    one = dict(defn)
                    one["items"] = [it]
                    cp, ce = yc.parse_choice_text(c.get("final_text") or "", one, rc)
                    good = good and ce is None and cp["votes"][it["id"]] == b["votes"].get(it["id"]) and cp["reasons"][it["id"]] == b["reasons"].get(it["id"])
                    good = good and ac.sha256_hex((c.get("final_text") or "").encode("utf-8")) == (c.get("attempts") or [{}])[-1].get("text_sha256")
                check("%s each item's own reply gives the ballot's vote and reason" % jid, good)
            bal_all.append(bal)
            counted.add((aid, rnd))
    check("every attested agent and round is either counted or listed as failed, and nothing else",
          counted | failed == set((a, r) for a in agents for r in range(1, rounds + 1)) and not (counted & failed))
    bl = sorted(bal_all, key=lambda x: (x["payload"]["agent_id"], x["payload"]["round"]))
    P = R["panels"]["panel"]
    method = R.get("measure_method")
    check("measure method is known", method in (None, yc.MEASURE_V2), str(method))
    mine = yc.compute_panel(eid, "panel", bl, rounds, defn, method)
    mine["models"] = sorted(set(x["payload"]["model_requested"] for x in bl))
    for key in ("agents", "rounds_answered", "ballots_merkle_root", "consistency", "mean_consistency", "models", "majority_votes"):
        check("panel %s" % key, mine[key] == P.get(key))
    for r in sorted(mine["rounds"], key=int):
        check("round %s tally and effective voters" % r, mine["rounds"][r] == P["rounds"].get(r))
    check("majority tally and effective voters", mine["majority"] == P["majority"])
    rows = [["agent_id", "panel", "round", "provider", "model_requested", "item", "vote"]]
    for b in bl:
        p = b["payload"]
        for i in sorted(p["votes"]):
            rows.append([p["agent_id"], p["panel"], str(p["round"]), p["provider"], p["model_requested"], i, p["votes"][i]])
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    for r in rows:
        w.writerow(r)
    try:
        with open(os.path.join(pub, "votes.csv"), "r", encoding="utf-8", newline="") as f:
            check("votes.csv matches the signed ballots", f.read() == buf.getvalue())
    except OSError:
        check("votes.csv is present", False)
    bp = os.path.join(pub, "badge.svg")
    if os.path.exists(bp):
        import yoriai_report  # noqa: E402
        with open(bp, "r", encoding="utf-8") as f:
            check("badge.svg shows the signed result", f.read() == yoriai_report.badge_svg(R))
    sums = os.path.join(pub, "SHA256SUMS")
    if os.path.exists(sums):
        bad = []
        with open(sums) as f:
            for line in f:
                line = line.rstrip("\n")
                if not line:
                    continue
                h, rel = line.split("  ", 1)
                try:
                    with open(os.path.join(pub, rel), "rb") as g:
                        if ac.sha256_hex(g.read()) != h:
                            bad.append(rel)
                except OSError:
                    bad.append(rel)
        check("SHA256SUMS", not bad, ", ".join(bad))
    return _finish(res, quiet)


def _finish(res, quiet):
    ok = all(x for _, x, _ in res) and len(res) > 0
    if not quiet:
        for name, x, d in res:
            print("%s  %s%s" % ("PASS" if x else "FAIL", name, ("  (" + d + ")") if d and not x else ""))
        print("VERIFY_ALL_PASS" if ok else "VERIFY_FAILED (%d of %d checks failed)" % (sum(1 for _, x, _ in res if not x), len(res)))
    return ok


if __name__ == "__main__":
    d = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
    sys.exit(0 if verify_dir(d) else 1)
