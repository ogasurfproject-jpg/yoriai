"""Run the Python select implementation against vectors/select-v1.json (yoriai-select-v1): python3 vectors/check_select_python.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_select as ys  # noqa: E402


def run():
    doc = json.load(open(os.path.join(HERE, "select-v1.json"), encoding="utf-8"))
    bad = []
    for k, c in enumerate(doc["cases"]):
        got = ys.select(c["input"])
        got.pop("tool", None)
        got.pop("reading", None)
        want = dict(c["expected"])
        want.pop("reading", None)
        if got != want:
            bad.append(k)
    return len(doc["cases"]), bad


if __name__ == "__main__":
    total, bad = run()
    print("python select: %d of %d vectors match" % (total - len(bad), total))
    print("SELECT_VECTORS_FAIL %s" % bad[:10] if bad else "SELECT_VECTORS_PASS")
    sys.exit(1 if bad else 0)
