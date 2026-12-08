#!/usr/bin/env python3
"""Which model did the provider say answered each witnessed call?

    python3 python/yoriai_served.py datasets/grounding-60-en/record
    python3 python/yoriai_served.py RECORD --json served.json    # also write the table

For every witness record in RECORD/witness/ it runs the witness check of yoriai_witness.py (signature by a pinned
attestor, identifier, endpoint, hidden key, request and reply read), then compares the model the request asked for
with the model the provider names inside its own signed reply (Anthropic and OpenAI: "model", Gemini: "modelVersion",
xAI: "model"). They match when they are equal, when Gemini's request path "models/X" names X, or when OpenAI names the
dated snapshot of the alias asked for ("gpt-5.5" answered as "gpt-5.5-2026-04-23"). Anything else is listed as a
mismatch. Exit 0 and SERVED_MODELS_MATCH only when every record verifies and every call matches.

What this shows, and what it cannot (WITNESS.md, section 8): the provider's own statement of the model, in bytes a
third party signed. That the provider ran the weights it names would take proofs from the provider itself.
Standard library only. Apache-2.0.
"""
import collections
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yoriai_witness as yw  # noqa: E402

DATED = re.compile(r"^(?P<alias>.+)-(?P<date>\d{4}-\d{2}-\d{2})$")


def served_matches(provider, requested, reported):
    if not isinstance(requested, str) or not isinstance(reported, str) or not reported:
        return False, "missing"
    if requested == reported:
        return True, "same name"
    if provider == "gemini" and requested.startswith("models/") and requested[len("models/"):] == reported:
        return True, "Gemini request path names it"
    m = DATED.match(reported)
    if provider == "openai" and m and m.group("alias") == requested:
        return True, "dated snapshot of the alias asked for"
    return False, "different model"


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    rec = args[0]
    out_json = args[args.index("--json") + 1] if "--json" in args else None
    att_file = os.path.join(rec, "witness", "attestors.json")
    pinned = json.load(open(att_file, encoding="utf-8"))["attestors"]
    pinned = [a["address"] if isinstance(a, dict) else a for a in pinned]
    enclaves = yw.load_enclaves(att_file)
    rows = collections.Counter()
    failed, mismatched, total = [], [], 0
    for path in sorted(glob.glob(os.path.join(rec, "witness", "*.json"))):
        w = json.load(open(path, encoding="utf-8"))
        if "claim" not in w:
            continue
        total += 1
        o = yw.check_witness(w, attestors=pinned, time=False, enclaves=enclaves)
        bad = [c[0] for c in o["checks"] if not c[1]]
        if bad:
            failed.append({"record": os.path.basename(path), "failed_checks": bad})
            continue
        req, rep = o["request"]["model"], o["reply"]["model"]
        ok, why = served_matches(w["provider"], req, rep)
        rows[(w["provider"], req, rep, why)] += 1
        if not ok:
            mismatched.append({"record": os.path.basename(path), "provider": w["provider"], "requested": req, "reported": rep})
    table = [{"provider": p, "requested": q, "reported": r, "rule": why, "calls": n} for (p, q, r, why), n in sorted(rows.items(), key=str)]
    for t in table:
        print("%5d  %-9s requested %-32s reported %-28s %s" % (t["calls"], t["provider"], t["requested"], t["reported"], t["rule"]))
    res = {"schema": "yoriai-served-v1", "record": rec.rstrip("/"), "witness_records": total, "verified": total - len(failed),
           "matched": total - len(failed) - len(mismatched), "failed": failed, "mismatched": mismatched, "table": table}
    if out_json:
        with open(out_json, "w", encoding="utf-8") as f:
            f.write(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    if failed or mismatched or not total:
        print("SERVED_MODELS_FAIL %d records, %d failed the witness check, %d named another model" % (total, len(failed), len(mismatched)))
        sys.exit(1)
    print("SERVED_MODELS_MATCH %d of %d witnessed calls: the provider named the model asked for" % (res["matched"], total))


if __name__ == "__main__":
    main()
