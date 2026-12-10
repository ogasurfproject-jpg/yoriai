"""Run the Python log implementation against vectors/log-entries-v1.json (LOG.md section 12: the entries the log takes
besides receipts, their canonical bytes and leaf hashes)."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_log as yl  # noqa: E402


def run():
    doc = json.load(open(os.path.join(HERE, "log-entries-v1.json"), encoding="utf-8"))
    total, bad = 0, []
    for c in doc["cases"]:
        total += 1
        lh = yl.leaf_hash(c["entry"])
        lh = lh.hex() if isinstance(lh, (bytes, bytearray)) else lh
        if yl.canonical(c["entry"]).hex() != c["canonical_hex"] or lh != c["leaf_hash"]:
            bad.append(c["name"])
    return total, bad


if __name__ == "__main__":
    n, b = run()
    print("python log entries: %d of %d vectors match" % (n - len(b), n))
    sys.exit(1 if b else 0)
