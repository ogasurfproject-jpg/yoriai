"""Run the Python checker of attested-judge records (python/yoriai_attested_judge.py, ATTESTED_JUDGE.md) against
vectors/attested-judge-v1.json: bundles of a made-up run with throwaway keys and a throwaway Intel-shaped root."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
sys.path.insert(0, HERE)
import yoriai_attested_judge as J  # noqa: E402
import tdx_shared_python as S  # noqa: E402


def run():
    doc, _ = S.load("attested-judge-v1.json")
    total, bad = 0, []
    for c in doc["cases"]:
        total += 1
        pol = dict(doc["policy"])
        pol.update(c.get("policy_patch") or {})
        r = J.check_bundle(c["bundle"], pol)
        if {"verdict": r["verdict"], "checks": [[a, b] for a, b, _ in r["checks"]]} != c["expect"]:
            bad.append(c["name"])
    return total, bad


if __name__ == "__main__":
    n, b = run()
    print("python attested judge: %d of %d vectors match" % (n - len(b), n))
    sys.exit(1 if b else 0)
