"""Run the Python implementation against the conformance vectors: python3 vectors/check_python.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_measure as ym  # noqa: E402

doc = json.load(open(os.path.join(HERE, "measure-v2.json"), encoding="utf-8"))
bad = []
for k, c in enumerate(doc["cases"]):
    got = ym.measure(c["input"])
    got.pop("tool", None)
    got.pop("reading", None)
    want = dict(c["expected"])
    want.pop("reading", None)
    if got != want:
        bad.append(k)
print("python: %d of %d vectors match" % (len(doc["cases"]) - len(bad), len(doc["cases"])))
print("VECTORS_PASS" if not bad else "VECTORS_FAIL %s" % bad[:10])
sys.exit(1 if bad else 0)
