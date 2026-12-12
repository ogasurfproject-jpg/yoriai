"""Run the Python witness checker against vectors/witness-v1.json. Prints 'witness: n of n vectors match'."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_witness as yw  # noqa: E402


def run():
    doc = json.load(open(os.path.join(HERE, "witness-v1.json"), encoding="utf-8"))
    total, bad = 0, []
    p = doc["primitives"]
    for k, (inp, out) in enumerate(p["keccak256"]):
        total += 1
        if "0x" + yw.keccak256(bytes.fromhex(inp[2:])).hex() != out:
            bad.append("keccak %d" % k)
    for k, c in enumerate(p["recover"]):
        total += 1
        try:
            got = yw.recover_address(yw.eip191_digest(c["message"]), bytes.fromhex(c["signature"][2:]))
        except Exception:
            got = None
        if got != c["address"]:
            bad.append("recover %d" % k)
    for k, c in enumerate(p["jcs"]):
        total += 1
        if yw.jcs(c["value"]) != c["canonical"]:
            bad.append("jcs %d" % k)
    real = None
    for k, c in enumerate(doc["cases"]):
        total += 1
        if c["attestors"] == "real":
            if real is None:
                real = yw.load_attestors(os.path.join(HERE, "..", doc["real_attestors_file"]))
            att = real
        else:
            att = [doc["test_attestor"]]
        res = yw.check_witness(c["record"], att, c["expect"], c["endpoints"])
        if [[n, ok] for n, ok, _ in res["checks"]] != c["checks"]:
            bad.append("case %d" % k)
    for k, c in enumerate(doc.get("reports", [])):
        total += 1
        att = [doc["test_attestor"]] if c["attestors"] == "test" else (real if c["attestors"] == "real" else c["attestors"])
        if c["attestors"] == "real" and att is None:
            att = real = yw.load_attestors(os.path.join(HERE, "..", doc["real_attestors_file"]))
        wit = {v: [doc["cases"][r["case"]]["record"] if isinstance(r, dict) and "case" in r else r for r in lst] if isinstance(lst, list) else lst
               for v, lst in c["witnesses"].items()}
        if json.dumps(yw.witness_report(wit, c["votes"], att, c["endpoints"]), sort_keys=True) != json.dumps(c["expected"], sort_keys=True):
            bad.append("report %d" % k)
    # the service witnessed (WITNESS.md, section 12): the checks, and what the service did
    for k, c in enumerate(doc.get("service", {}).get("cases", [])):
        total += 1
        res = yw.check_service_witness(c["record"], c["attestors"], endpoint=c.get("endpoint"))
        if [[n, ok] for n, ok, _ in res["checks"]] != c["checks"] or res["finding"] != c["finding"]:
            bad.append("service %d" % k)
    # attestors in an enclave (WITNESS.md, section 13): SHA-2 known answers, then the records
    enc = doc.get("enclave")
    if enc:
        import hashlib
        for k, (alg, inp, out) in enumerate(enc["sha2"]):
            total += 1
            if hashlib.new(alg, bytes.fromhex(inp)).hexdigest() != out:
                bad.append("sha2 %d" % k)
        import yoriai_enclave as ye
        for k, (alg, n, e, m, sg, salt, ok) in enumerate(enc.get("pss", [])):
            total += 1
            if ye.rsa_pss_verify(int(n, 16), int(e, 16), alg, bytes.fromhex(m), bytes.fromhex(sg), salt) != ok:
                bad.append("pss %d" % k)
        for k, c in enumerate(enc["cases"]):
            total += 1
            enclaves = ([enc["enclave_ita"]] if c["enclaves"] == "ita" else [enc["enclave_ita_only"]] if c["enclaves"] == "ita_only" else c["enclaves"]) if "enclaves" in c else [enc["enclave"]]
            att = [doc["test_attestor"]] if c["attestors"] == "test" else c["attestors"]
            if c["kind"] == "service":
                res = yw.check_service_witness(c["record"], att, endpoint=c.get("endpoint"), enclaves=enclaves)
                same = [[n, ok] for n, ok, _ in res["checks"]] == c["checks"] and res["finding"] == c["finding"]
            else:
                res = yw.check_witness(c["record"], att, c["expect"], c["endpoints"], enclaves=enclaves)
                same = [[n, ok] for n, ok, _ in res["checks"]] == c["checks"]
            if not same:
                bad.append("enclave %d" % k)
    return total, bad


if __name__ == "__main__":
    t, b = run()
    print("witness: %d of %d vectors match" % (t - len(b), t))
    sys.exit(1 if b else 0)
