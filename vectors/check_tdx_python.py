"""Run the Python checker of raw TDX evidence (python/yoriai_tdx.py, WITNESS.md section 13) against
vectors/tdx-evidence-v1.json, with the roots and collateral of vectors/tdx-collateral-v1.json, and the P-256 answers
of its member ecdsa_p256. Throwaway test keys and roots only, apart from Intel's root."""
import base64, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
sys.path.insert(0, HERE)
import yoriai_tdx as t  # noqa: E402
import tdx_shared_python as S  # noqa: E402

FACTS = ("fmspc", "tcb_status", "qe_tcb_status", "tdx_module_tcb_status", "kernel_cmdline")


def run():
    v, shared = S.load("tdx-evidence-v1.json")
    total, bad = 0, []
    for c in v["cases"]:
        total += 1
        root = base64.b64decode(shared["roots"][c["root"]]["der_b64"])
        col = shared["collaterals"][c["collateral"]]
        accept = tuple(c.get("accept", ["UpToDate"]))
        if c["kind"] == "quote":
            rd = bytes.fromhex(c["report_data"]) if c.get("report_data") else None
            r = t.verify_quote(base64.b64decode(c["quote"]), col, root, c["now"], accept, rd)
        else:
            r = t.verify_evidence(c["evidence"], col, root, c["now"], c.get("expected_nonces"), c.get("expected_image_digest"), accept, c.get("reference"))
        keep = {k: r["facts"].get(k) for k in FACTS}
        if "container" in r["facts"]:
            keep["container"] = {"image_digest": r["facts"]["container"]["image_digest"]}
        if {"ok": r["ok"], "reasons": r["reasons"]} != {"ok": c["want"]["ok"], "reasons": c["want"]["reasons"]} or keep != c["want"].get("facts"):
            bad.append(c["name"])
    for k, x in enumerate(v["ecdsa_p256"]):
        total += 1
        if t.verify_raw_sig(bytes.fromhex(x["pub"]), bytes.fromhex(x["msg"]), bytes.fromhex(x["sig"])) != x["want"]:
            bad.append("ecdsa %d" % k)
    return total, bad


if __name__ == "__main__":
    n, b = run()
    print("python tdx: %d of %d vectors match" % (n - len(b), n))
    sys.exit(1 if b else 0)
