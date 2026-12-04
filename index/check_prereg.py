"""Every issue's and every dataset's questions.json must still have the canonical SHA-256 that its PREREGISTRATION.md fixed.

  python3 index/check_prereg.py        PREREGISTRATION_PASS

Standard library only. Apache-2.0, Yakumo Co., Ltd.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "python"))
import afterai_core as ac  # noqa: E402


def main():
    seen = bad = 0
    folders = [os.path.join(top, d) for top in (os.path.join(ROOT, "index"), os.path.join(ROOT, "datasets"))
               if os.path.isdir(top) for d in sorted(os.listdir(top))]
    for folder in folders:
        d = os.path.relpath(folder, ROOT)
        pre = os.path.join(folder, "PREREGISTRATION.md")
        qs = os.path.join(folder, "questions.json")
        if not (os.path.isfile(pre) and os.path.isfile(qs)):
            continue
        seen += 1
        with open(pre, encoding="utf-8") as f:
            fixed = re.search(r"^```\n([0-9a-f]{64})\n```$", f.read(), re.M)
        with open(qs, encoding="utf-8") as f:
            now = ac.sha256_hex(ac.canonical(json.load(f)))
        ok = bool(fixed) and fixed.group(1) == now
        bad += 0 if ok else 1
        print("%s: %s %s" % (d, now, "matches the preregistration" if ok else "DOES NOT MATCH the preregistration"))
    ok = seen > 0 and bad == 0
    print("PREREGISTRATION_PASS" if ok else "PREREGISTRATION_FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
