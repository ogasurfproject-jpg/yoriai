"""Run the Python checker of enclave-fetch records (python/yoriai_enclave_fetch.py, ENCLAVE_FETCH.md) against
vectors/enclave-fetch-v1.json: bundles of a made-up run (throwaway keys, a throwaway Intel-shaped root), and real
certificate chains, Certificate Transparency timestamps and Bitcoin headers read from their public sources."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
sys.path.insert(0, HERE)
import yoriai_enclave_fetch as F  # noqa: E402
import x509ct as X  # noqa: E402
import tdx_shared_python as S  # noqa: E402


def run():
    doc, _ = S.load("enclave-fetch-v1.json")
    total, bad = 0, []
    for c in doc["cases"]:
        total += 1
        pol = dict(doc["policy"])
        pol.update(c.get("policy_patch") or {})  # cases of a later provider carry their own test roots
        r = F.check_bundle(c["bundle"], pol)
        if {"verdict": r["verdict"], "checks": [[a, b] for a, b, _ in r["checks"]]} != c["expect"]:
            bad.append(c["name"])
    for c in doc["real"]["sct"]:
        total += 1
        certs = [X.Cert(X.unb64(x)) for x in c["chain_der_b64"]]
        with open(os.path.join(HERE, "..", c["log_list_file"]), encoding="utf-8") as f:
            logs = X.log_index(json.load(f))
        s = X.check_scts(certs[0], certs[1], logs)
        got = {"host_matches": X.host_matches(certs[0].san, c["host"]),
               "chain_signed": all(X.verify_with_spki(certs[k + 1].spki, x.sig_oid, x.tbs_bytes, x.signature) for k, x in enumerate(certs[:-1])),
               "valid_logs": [v["log"] for v in s["valid"]], "problems": s["problems"]}
        if got != c["expect"]:
            bad.append(c["name"])
    for c in doc["real"]["block"]:
        total += 1
        h = X.check_header(c["block"])
        if h["ok"] != c["expect"]["ok"] or h.get("time") != c["expect"]["time"]:
            bad.append(c["name"])
    return total, bad


if __name__ == "__main__":
    n, b = run()
    print("python enclave fetch: %d of %d vectors match" % (n - len(b), n))
    sys.exit(1 if b else 0)
