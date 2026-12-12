"""Run python/yoriai_enclave_answer.py (ENCLAVE_FETCH.md section 7, Reading the answers) against
vectors/enclave-answer-v1.json: made-up answers of enclave fetch calls in the three ways a body's length is given,
and answers it must not read."""
import base64, hashlib, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_enclave_answer as A  # noqa: E402


def run():
    with open(os.path.join(HERE, "enclave-answer-v1.json"), encoding="utf-8") as f:
        doc = json.load(f)
    total, bad = 0, []
    for c in doc["cases"]:
        total += 1
        raw = base64.b64decode(c["raw_b64"])
        a = A.read_answer(raw, c["shape"])
        h = A.http_body(raw)
        got = {"status": a["status"], "framing": a["framing"], "problem": a["problem"],
               "body_sha256": None if a["problem"] else hashlib.sha256(h["body"]).hexdigest(), "text": a["text"], "votes": a["votes"]}
        if got != c["expect"]:
            bad.append(c["name"])
    return total, bad


if __name__ == "__main__":
    t, b = run()
    print("python enclave answer: %d of %d vectors match%s" % (t - len(b), t, " (%s)" % ", ".join(b) if b else ""))
    sys.exit(1 if b else 0)
