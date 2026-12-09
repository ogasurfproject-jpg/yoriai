"""Build the yoriai packages for PyPI and npm from this repository, its files copied byte for byte.

  python3 packages/build.py [--out DIR]     writes DIR/python and DIR/npm (default packages/build), each with
                                            VENDORED.json naming the commit and every copied file's SHA-256

The copied files must be the committed ones: the build stops when any of them differs from HEAD, so the commit in
VENDORED.json is the source of every byte. Standard library only.
"""
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPOSITORY = "https://github.com/ogasurfproject-jpg/yoriai"
COMMON = ["log/key.json", "log/witnesses.json", "witness/attestors.json", "witness/confidential_space_root.crt", "witness/intel_trust_authority_root.crt", "SPEC.md", "LOG.md", "WITNESS.md", "SELECT.md", "CONVERT.md", "LICENSE",
          "vectors/measure-v2.json", "vectors/log-v1.json", "vectors/log-witness-v1.json", "vectors/witness-v1.json", "vectors/select-v1.json", "vectors/convert-v1.json"]
PYTHON = (sorted("python/" + os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "python", "*.py")))
          + ["vectors/check_python.py", "vectors/check_log_python.py", "vectors/check_log_witness_python.py", "vectors/check_witness_python.py", "vectors/check_select_python.py",
             "vectors/check_convert_python.py"]
          + sorted(os.path.relpath(p, ROOT).replace(os.sep, "/")
                   for p in glob.glob(os.path.join(ROOT, "records", "witnessed-council-20261204", "**", "*"), recursive=True)
                   if os.path.isfile(p)))
NPM = ["js/measure.js", "js/log.js", "js/witness.js", "js/enclave.js", "js/select.js", "js/convert.js", "js/package.json",
       "vectors/check_js.mjs", "vectors/check_log_js.mjs", "vectors/check_log_witness_js.mjs", "vectors/check_witness_js.mjs", "vectors/check_select_js.mjs",
       "vectors/check_convert_js.mjs"]


def git(*args):
    return subprocess.run(["git", "-C", ROOT] + list(args), capture_output=True, check=True).stdout


def sha(b):
    return hashlib.sha256(b).hexdigest()


def vendor(files, dest, commit):
    """Copies each file at its repository path under dest, after checking its bytes are the committed ones."""
    record = {}
    for rel in files:
        data = open(os.path.join(ROOT, *rel.split("/")), "rb").read()
        if data != git("show", "%s:%s" % (commit, rel)):
            raise SystemExit("STOP: %s differs from %s; commit it first" % (rel, commit[:12]))
        out = os.path.join(dest, *rel.split("/"))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "wb") as f:
            f.write(data)
        record[rel] = sha(data)
    with open(os.path.join(dest, "VENDORED.json"), "w", encoding="utf-8") as f:
        json.dump({"repository": REPOSITORY, "commit": commit, "files": record}, f, indent=1, sort_keys=True)
        f.write("\n")
    return record


def main(argv):
    out = os.path.abspath(argv[argv.index("--out") + 1]) if "--out" in argv else os.path.join(ROOT, "packages", "build")
    commit = git("rev-parse", "HEAD").decode().strip()
    for name in ("python", "npm"):
        shutil.rmtree(os.path.join(out, name), ignore_errors=True)
    py = os.path.join(out, "python")
    shutil.copytree(os.path.join(ROOT, "packages", "python"), py, ignore=shutil.ignore_patterns("__pycache__", "*.egg-info"))
    shutil.copyfile(os.path.join(ROOT, "LICENSE"), os.path.join(py, "LICENSE"))
    n_py = len(vendor(COMMON + PYTHON, os.path.join(py, "src", "yoriai", "_repo"), commit))
    js = os.path.join(out, "npm")
    shutil.copytree(os.path.join(ROOT, "packages", "npm"), js)
    shutil.copyfile(os.path.join(ROOT, "LICENSE"), os.path.join(js, "LICENSE"))
    n_js = len(vendor(COMMON + NPM, os.path.join(js, "ref"), commit))
    v_py = [l for l in open(os.path.join(py, "pyproject.toml"), encoding="utf-8") if l.startswith("version")][0].split('"')[1]
    v_js = json.load(open(os.path.join(js, "package.json"), encoding="utf-8"))["version"]
    v_init = [l for l in open(os.path.join(py, "src", "yoriai", "__init__.py"), encoding="utf-8") if l.startswith("__version__")][0].split('"')[1]
    if not v_py == v_js == v_init:
        raise SystemExit("STOP: the versions differ: pyproject %s, package.json %s, __init__ %s" % (v_py, v_js, v_init))
    print("PACKAGES_BUILT %s: python %d files, npm %d files, from %s" % (v_py, n_py, n_js, commit))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
