"""Run the vote reading of python/yoriai_enclave_answer.py (ENCLAVE_FETCH.md section 7, Counting the votes) against
vectors/enclave-votes-v1.json: one item of a reply text, the first answers of a run, and whole bundles of
vectors/enclave-fetch-v1.json checked first by python/yoriai_enclave_fetch.py."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
sys.path.insert(0, HERE)
import yoriai_enclave_answer as A  # noqa: E402
import yoriai_enclave_fetch as F  # noqa: E402
import tdx_shared_python as S  # noqa: E402


def run():
    with open(os.path.join(HERE, "enclave-votes-v1.json"), encoding="utf-8") as f:
        doc = json.load(f)
    ef, _ = S.load("enclave-fetch-v1.json")

    def policy_of(c):
        p = dict(ef["policy"])
        p.update(c.get("policy_patch") or {})
        return p
    total, bad = 0, []
    for c in doc["text_cases"]:
        total += 1
        if list(A.vote_of_text(c["text"], doc["definition"], c["qid"])) != c["expect"]:
            bad.append(c["name"])
    for c in doc["run_cases"]:
        total += 1
        if A.run_votes(c["calls"], c["first_answers"], c["selected"], c["models"], c["shape"], doc["definition"]) != c["expect"]:
            bad.append(c["name"])
    for c in doc["bundle_cases"]:
        total += 1
        src = next(x for x in ef["cases"] if x["name"] == c["from"])
        got = A.bundle_votes(src["bundle"], F.check_bundle(src["bundle"], policy_of(src)), c["definition"])
        want = c["expect"] if "error" in c["expect"] else dict(c["expect"], run=src["bundle"]["run"])
        if got != want:
            bad.append(c["name"])
    total += 1
    fc = doc["bundle_failed_case"]
    src = next(x for x in ef["cases"] if x["name"] == fc["from"])
    pol = policy_of(src)
    pol["enclave"] = dict(pol["enclave"], image_digests=[])
    got = A.bundle_votes(src["bundle"], F.check_bundle(src["bundle"], pol), doc["definition"])
    if not (isinstance(got.get("error"), str) and got["error"].startswith(fc["expect_error_prefix"]) and len(got) == 1):
        bad.append("bundle_failed_case")
    return total, bad


if __name__ == "__main__":
    t, b = run()
    print("python enclave votes: %d of %d vectors match%s" % (t - len(b), t, " (%s)" % ", ".join(b) if b else ""))
    sys.exit(1 if b else 0)
