"""Run the Python log implementation against vectors/log-witness-v1.json (LOG.md, section 11: checkpoints, witness
cosignatures and the "witnessed" check). Prints 'log witness: n of n vectors match'; exit 0 when all match. Test keys only."""
import base64, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_log as yl  # noqa: E402
import afterai_core as ac  # noqa: E402


def run():
    doc = json.load(open(os.path.join(HERE, "log-witness-v1.json"), encoding="utf-8"))
    total, bad = 0, []

    def item(name, fn):
        nonlocal total
        total += 1
        try:
            if not fn():
                bad.append(name)
        except Exception as e:  # an implementation without these functions fails every vector
            bad.append("%s (%s)" % (name, type(e).__name__))
    for v in doc["vkeys"]:
        item("vkey " + v["vkey"], lambda v=v: yl.vkey_of(v["name"], base64.b64decode(v["public_key"]), v["type"]) == v["vkey"]
             and yl.parse_vkey(v["vkey"])["pub"] == base64.b64decode(v["public_key"]))
    s, k = doc["signing"], doc["test_keys"]
    seed = bytes.fromhex(k["log_seed_hex"])
    item("checkpoint signed", lambda: yl.checkpoint_text(doc["origin"], s["size"], bytes.fromhex(s["root"])) == s["checkpoint_text"]
         and yl.sign_checkpoint(seed, doc["origin"], s["size"], bytes.fromhex(s["root"])) == s["checkpoint"])
    for i, line in enumerate(s["cosignature_lines"]):
        w = k["witnesses"][i]
        item("cosignature %d" % i, lambda w=w, line=line: yl.cosign_line(bytes.fromhex(w["seed_hex"]), w["name"], s["checkpoint_text"], s["time"]) == line)
    item("add-checkpoint body", lambda: s["add_checkpoint_body"].startswith("old 5\n") and s["add_checkpoint_body"].endswith("\n\n" + s["checkpoint"])
         and yl.check_checkpoint(s["checkpoint"] + "".join(s["cosignature_lines"]), doc["log_vkey"], doc["pinned"])["ok"])
    for c in doc["cases"]:
        def one(c=c):
            got = yl.check_witnessed(c["head"], c["witnessed"], doc["log_vkey"], doc["pinned"])
            return got["status"] == c["expect"]["status"] and [x["name"] for x in got["cosigners"]] == c["expect"]["cosigners"]
        item("case: " + c["name"], one)
    for c in doc["split_views"]:
        item("split view: " + c["name"], lambda c=c: yl.split_view(c["a"], c["b"], doc["log_vkey"]) == c["split"])
    for c in doc["receipts"]:
        item("receipt: " + c["name"], lambda c=c: [[n, ok] for n, ok, _ in yl.check_receipt(c["receipt"], c["key"], None, None, None, None, (), doc["pinned"], doc["log_vkey"])] == c["expect"])
    return total, bad


if __name__ == "__main__":
    total, bad = run()
    print("python log witness: %d of %d vectors match" % (total - len(bad), total))
    print("LOG_WITNESS_VECTORS_PASS" if not bad else "LOG_WITNESS_VECTORS_FAIL %s" % bad[:10])
    sys.exit(1 if bad else 0)
