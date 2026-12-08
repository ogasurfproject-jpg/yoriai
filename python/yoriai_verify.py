"""YORIAI verifier. Recomputes every claim in result.json from the published folder only.
  python3 yoriai_verify.py <publish folder> [--attestors witness/attestors.json]
Standard library only. Exits 0 only when every check passes.

A witnessed run (result "witness": "yoriai-witness-v1", see WITNESS.md) also has every counted reply checked
against the attestor's signed record of the provider's own TLS answer. The attestors accepted are read from
--attestors, else from witness/attestors.json beside this file's folder (the public repository's pinned list),
else from the run's own witness/attestors.json, which then should be compared with the public list.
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


# the notes yoriai.py adds to the question when it asks again after a reply that did not parse
RETRY_NOTES = ("\n\n注意: 前の返事は形式に合いませんでした。JSON だけを、すべての議題の票を入れて返してください。",
               "\n\nNote: your previous reply did not match the format. Reply with the JSON only, with a vote for every key.")


def _attestors(pub, given=None):
    """(addresses, the file they came from)."""
    here = os.path.dirname(os.path.abspath(__file__))
    for path in ([given] if given else []) + [os.path.join(here, "..", "witness", "attestors.json"), os.path.join(pub, "witness", "attestors.json")]:
        if path and os.path.exists(path):
            return [a["address"].lower() for a in _load(path)["attestors"]], os.path.abspath(path)
    return [], None


def check_witnesses(pub, jid, raw, check, attestors, times=None, ballot=None, enclaves=()):
    """Checks every attempt that names a witness record. Returns True when the reply each call ended with,
    the one the ballot counts, is witnessed and holds. times, when given, collects for the counted replies the
    Bitcoin blocks their records name (WITNESS.md, section 11). A ballot that names witness_sha256 must name the
    SHA-256 of the record of each call it counts, in the order of the calls."""
    import yoriai_witness as yw
    calls = [(None, raw)] if not raw.get("item_calls") else [(c.get("item"), c) for c in raw["item_calls"]]
    all_final = True
    final_sha = []
    for item, c in calls:
        label = jid if item is None else "%s item %s" % (jid, item)
        base_sha = raw.get("user_prompt_sha256") if item is None else c.get("user_prompt_sha256")
        attempts = c.get("attempts") or []
        if not attempts or not attempts[-1].get("witness"):
            all_final = False
        for k, a in enumerate(attempts):
            if not a.get("witness"):
                continue
            name = "%s attempt %d witness" % (label, k + 1)
            try:
                with open(os.path.join(pub, "witness", os.path.basename(a["witness"])), "rb") as f:
                    wb = f.read()
                w = json.loads(wb.decode("utf-8"))
            except Exception as e:
                check(name + " is published", False, repr(e)[:80])
                all_final = False
                continue
            r = yw.check_witness(w, attestors, {"provider": raw.get("provider"), "model": raw.get("model_requested"), "system": raw.get("system_prompt")}, enclaves=enclaves)
            bad = [n for n, ok, _ in r["checks"] if not ok]
            if k == len(attempts) - 1:
                final_sha.append(ac.sha256_hex(wb))
                if times is not None:
                    ab = r.get("after_block")
                    if isinstance(ab, dict):
                        times["blocks"].append(ab["height"])
                    else:
                        times["unnamed"] += 1
            u = (r["request"] or {}).get("user") or ""
            ush = ac.sha256_hex(u.encode("utf-8"))
            if k == 0:
                same_q = ush == base_sha
            else:
                same_q = any(u.endswith(n) and ac.sha256_hex(u[:-len(n)].encode("utf-8")) == base_sha for n in RETRY_NOTES)
            if ush != a.get("user_sha256") or not same_q:
                bad.append("the question")
            reply = r["reply"] or {}
            if ac.sha256_hex((reply.get("text") or "").encode("utf-8")) != a.get("text_sha256"):
                bad.append("the reply's hash")
            if k == len(attempts) - 1 and c.get("final_text") is not None:
                if reply.get("text") != c.get("final_text") or reply.get("model") != c.get("model_reported"):
                    bad.append("the reply counted")
            check(name, not bad, "; ".join(bad))
            if bad and k == len(attempts) - 1:
                all_final = False
    named = (ballot or {}).get("witness_sha256")
    if named is not None:
        check("%s ballot names the SHA-256 of each counted witness record" % jid, named == final_sha,
              "the ballot names %s, the records hash to %s" % (named, final_sha))
        if times is not None:
            times["bound"] += 1
    elif times is not None:
        times["unbound"] += 1
    return all_final


def verify_dir(pub, quiet=False, attestors_file=None):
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
    witnessed = R.get("witness") == "yoriai-witness-v1"
    attestors, att_src = _attestors(pub, attestors_file)
    enclaves = []
    if att_src:
        import yoriai_witness as yw_att
        enclaves = yw_att.load_enclaves(att_src)
    if witnessed:
        check("the run is witnessed, and the attestors to accept are known", bool(attestors), "no attestors.json found")
        if not quiet and att_src:
            print("attestors accepted: %s (from %s)" % (", ".join(attestors), att_src))
    bal_all, counted = [], set()
    times = {"blocks": [], "unnamed": 0, "bound": 0, "unbound": 0}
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
            if witnessed or any(a.get("witness") for c in [raw] + list(raw.get("item_calls") or []) for a in c.get("attempts") or []):
                held = check_witnesses(pub, jid, raw, check, attestors, times, b, enclaves)
                if witnessed:
                    check("%s counted reply is witnessed" % jid, held)
            bal_all.append(bal)
            counted.add((aid, rnd))
    check("every attested agent and round is either counted or listed as failed, and nothing else",
          counted | failed == set((a, r) for a in agents for r in range(1, rounds + 1)) and not (counted & failed))
    if R.get("witness_blocks") is not None:
        wb = R["witness_blocks"]
        check("the result's witness_blocks are the lowest and highest block the counted records name",
              bool(times["blocks"]) and not times["unnamed"] and not times["unbound"] and wb == [min(times["blocks"]), max(times["blocks"])],
              "the result says %s" % (wb,))
    if not quiet and (times["blocks"] or times["unnamed"]):
        n = len(times["blocks"]) + times["unnamed"]
        if times["blocks"]:
            print("witness time: %d of %d counted replies were signed after the Bitcoin block their record names (blocks %d to %d; "
                  "yoriai_witness.py check --live asks the explorers)" % (len(times["blocks"]), n, min(times["blocks"]), max(times["blocks"])))
        else:
            print("witness time: no record names a Bitcoin block, so when each call was made is the caller's word")
        if times["bound"] and not times["unbound"]:
            print("witness binding: every ballot names the SHA-256 of the witness records it counts, so a Bitcoin timestamp of the signed result bounds the records from above")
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
    args = sys.argv[1:]
    att = None
    if "--attestors" in args:
        i = args.index("--attestors")
        att = args[i + 1]
        args = args[:i] + args[i + 2:]
    d = args[0] if args else os.path.dirname(os.path.abspath(__file__))
    sys.exit(0 if verify_dir(d, attestors_file=att) else 1)
