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
# The enclave programs under enclave/ (core, fetch, judge) are not packaged: they are the sources of images, not
# checkers. Their checkers, vectors and the CT log list the vectors read are.
COMMON = ["log/key.json", "log/witnesses.json", "witness/attestors.json", "witness/confidential_space_root.crt", "witness/intel_trust_authority_root.crt", "witness/intel_sgx_root_ca.der", "SPEC.md", "LOG.md", "WITNESS.md", "SELECT.md", "CONVERT.md", "DETAILS.md", "COUNCIL.md", "ENCLAVE_FETCH.md", "ATTESTED_JUDGE.md", "LICENSE",
          "vectors/measure-v2.json", "vectors/log-v1.json", "vectors/log-witness-v1.json", "vectors/witness-v1.json", "vectors/select-v1.json", "vectors/convert-v1.json", "vectors/details-v1.json",
          "vectors/tdx-collateral-v1.json", "vectors/tdx-evidence-v1.json", "vectors/enclave-fetch-v1.json", "vectors/attested-judge-v1.json", "vectors/log-entries-v1.json", "vectors/enclave-answer-v1.json", "vectors/enclave-votes-v1.json", "vectors/log-cosign-v1.json", "vectors/snp-v1.json", "vectors/council-v1.json", "vectors/clause-v1.json", "enclave/ct/log_list.json"]
PYTHON = (sorted("python/" + os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "python", "*.py")))
          + ["vectors/check_python.py", "vectors/check_log_python.py", "vectors/check_log_witness_python.py", "vectors/check_witness_python.py", "vectors/check_select_python.py",
             "vectors/check_convert_python.py", "vectors/check_details_python.py", "vectors/check_tdx_python.py", "vectors/check_enclave_fetch_python.py", "vectors/check_attested_judge_python.py", "vectors/check_log_entries_python.py", "vectors/check_enclave_answer_python.py", "vectors/check_enclave_votes_python.py", "vectors/check_log_cosign_python.py", "vectors/check_snp_python.py", "vectors/check_council_python.py", "vectors/check_clause_python.py",
             "vectors/tdx_shared_python.py", "portable/models.json", "portable/larger.json", "portable/signed_answers.json"]
          + sorted(os.path.relpath(p, ROOT).replace(os.sep, "/")
                   for p in glob.glob(os.path.join(ROOT, "records", "witnessed-council-20261204", "**", "*"), recursive=True)
                   if os.path.isfile(p)))
NPM = ["CLAUSE.md", "js/measure.js", "js/log.js", "js/witness.js", "js/enclave.js", "js/select.js", "js/convert.js", "js/details.js", "js/yoriai_tdx.js", "js/yoriai_snp.js", "js/x509ct.js", "js/enclave_fetch.js", "js/enclave_answer.js", "js/attested_judge.js", "js/package.json",
       "portable/judge.mjs", "portable/council.mjs", "portable/clause.mjs", "portable/clause_lint.mjs", "portable/council_example.json", "portable/models.json", "portable/larger.json", "portable/weights.mjs", "portable/repeat.mjs", "portable/signed_answers.json", "portable/vouchers.mjs", "portable/two_vouchers.json", "portable/chain.mjs",
       "pieces/pieces.mjs", "pieces/marks.mjs", "pieces/remote.mjs", "pieces/any.mjs", "pieces/shelf.mjs", "pieces/modules/yoriai-piece.mjs", "pieces/modules/yoriai-piece.wasm",
       "records/pieces-1/answer.json", "records/pieces-1/plan.json", "records/pieces-1/leaves.bin", "records/pieces-2/council.json",
       "records/chain-1/chain.json", "records/chain-1/request.json", "records/chain-1/answer.json", "records/chain-1/proof.ots",
       "vectors/check_js.mjs", "vectors/check_log_js.mjs", "vectors/check_log_witness_js.mjs", "vectors/check_witness_js.mjs", "vectors/check_select_js.mjs",
       "vectors/check_convert_js.mjs", "vectors/check_details_js.mjs", "vectors/check_tdx_js.mjs", "vectors/check_enclave_fetch_js.mjs", "vectors/check_attested_judge_js.mjs", "vectors/check_log_entries_js.mjs", "vectors/check_enclave_answer_js.mjs", "vectors/check_enclave_votes_js.mjs", "vectors/check_log_cosign_js.mjs", "vectors/check_snp_js.mjs", "vectors/check_council_js.mjs", "vectors/check_clause_js.mjs", "vectors/tdx_shared_js.mjs"]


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
