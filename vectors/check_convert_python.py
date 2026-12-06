"""Run the Python conversion against vectors/convert-v1.json (yoriai-convert-v1): python3 vectors/check_convert_python.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_convert as yc  # noqa: E402


def run():
    doc = json.load(open(os.path.join(HERE, "convert-v1.json"), encoding="utf-8"))
    bad = []
    for k, c in enumerate(doc["cases"]):
        o = c.get("options") or {}
        try:
            if c["format"] == "promptfoo":
                got = yc.from_promptfoo(c["input"], o.get("question_var"))
            elif c["format"] == "deepeval":
                got = yc.from_deepeval(c["input"])
            else:
                got = yc.from_inspect(c["input"], o.get("scorers"))
            ok = "expected" in c and got == c["expected"]
        except ValueError as e:
            ok = "error" in c and str(e) == c["error"]
        if not ok:
            bad.append(k)
    return len(doc["cases"]), bad


if __name__ == "__main__":
    total, bad = run()
    print("python convert: %d of %d vectors match" % (total - len(bad), total))
    print("CONVERT_VECTORS_FAIL %s" % bad[:10] if bad else "CONVERT_VECTORS_PASS")
    sys.exit(1 if bad else 0)
