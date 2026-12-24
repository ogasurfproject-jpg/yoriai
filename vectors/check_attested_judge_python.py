"""Run the Python checker of attested-judge records (python/yoriai_attested_judge.py, ATTESTED_JUDGE.md) against
vectors/attested-judge-v1.json: bundles of a made-up run with throwaway keys and a throwaway Intel-shaped root. Then the
replay of a run (python/yoriai_judge_replay.py) against a stand-in for llama-server on this machine, which gives back the
recorded answers, one of them changed, or a server on another file, and against weights that are not the run's."""
import base64, contextlib, hashlib, http.server, io, json, os, sys, tempfile, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
sys.path.insert(0, HERE)
import yoriai_attested_judge as J  # noqa: E402
import tdx_shared_python as S  # noqa: E402
import yoriai_judge_replay as R  # noqa: E402

# the made-up run's "weights": 1 MiB that starts like a GGUF file, not a model
WEIGHTS = b"GGUF" + b"\x07" * (1024 * 1024 - 4)


def replay_cases(bundle):
    """(name, held) for each way a replay can end; the stand-in answers by the SHA-256 of the request bytes."""
    answers = {hashlib.sha256(base64.b64decode(e["request_b64"])).hexdigest(): base64.b64decode(e["response_b64"]) for e in bundle["exchanges"]}
    state = {"change": None, "model": None}

    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, status, body):
            self.send_response(status)
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            self.send(200, json.dumps({"model_path": state["model"], "build_info": "stand-in"}).encode())

        def do_POST(self):
            h = hashlib.sha256(self.rfile.read(int(self.headers["content-length"]))).hexdigest()
            body = answers.get(h)
            if body is not None and h == state["change"]:
                j = json.loads(body.decode("utf-8"))
                j["choices"][0]["message"]["content"] += " "
                body = json.dumps(j).encode()
            self.send(200 if body is not None else 404, body or b"{}")

    srv = http.server.HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = []
    try:
        with tempfile.TemporaryDirectory() as d:
            bp, wp, op = (os.path.join(d, n) for n in ("bundle.json", "model.gguf", "other.gguf"))
            with open(bp, "w", encoding="utf-8") as f:
                json.dump(bundle, f)
            with open(wp, "wb") as f:
                f.write(WEIGHTS)
            with open(op, "wb") as f:
                f.write(WEIGHTS[:-1] + b"\x08")
            n = len(bundle["exchanges"])
            first = hashlib.sha256(base64.b64decode(bundle["exchanges"][0]["request_b64"])).hexdigest()
            for name, weights, model, change, code, last in (
                    ("replay_same", wp, wp, None, 0, "REPLAY_SAME %d of %d" % (n, n)),
                    ("replay_one_text_differs", wp, wp, first, 1, "REPLAY_DIFFERS: the same text for %d of %d" % (n - 1, n)),
                    ("replay_other_weights", op, op, None, "SHA-256", None),
                    ("replay_server_on_other_file", wp, op, None, "the server serves", None)):
                state.update(change=change, model=model)
                buf = io.StringIO()
                try:
                    with contextlib.redirect_stdout(buf):
                        got = R.main(["replay", "run", bp, weights, "--port", str(srv.server_port)])
                except SystemExit as e:
                    got = str(e.code)
                text = buf.getvalue().rstrip("\n").split("\n")[-1]
                out.append((name, got == code and text == last if last else isinstance(got, str) and code in got))
    finally:
        srv.shutdown()
        srv.server_close()
    return out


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
        if c["name"] == "ok_batch":
            for name, held in replay_cases(c["bundle"]):
                total += 1
                if not held:
                    bad.append(name)
    return total, bad


if __name__ == "__main__":
    n, b = run()
    print("python attested judge: %d of %d vectors match" % (n - len(b), n))
    sys.exit(1 if b else 0)
