"""Run the Python log implementation against vectors/log-v1.json. Prints 'log: n of n vectors match'; exit 0 when all match."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import yoriai_log as yl  # noqa: E402
import afterai_core as ac  # noqa: E402


def run():
    doc = json.load(open(os.path.join(HERE, "log-v1.json"), encoding="utf-8"))
    total, bad = 0, []
    for k, c in enumerate(doc["canonical"]):
        total += 1
        b = yl.canonical(c["value"])
        if b.decode("utf-8") != c["canonical"] or yl.sha256(b).hex() != c["sha256"]:
            bad.append("canonical %d" % k)
    cm = doc["commitment"]
    total += 1
    if yl.normalized_input(cm["input"]) != cm["normalized"] or yl.commitment(cm["salt"], yl.normalized_input(cm["input"])) != cm["input_commitment"]:
        bad.append("commitment")
    t = doc["tree"]
    leaves = [yl.leaf_hash(b) for b in t["bodies"]]
    total += 1
    if [x.hex() for x in leaves] != t["leaf_hashes"]:
        bad.append("leaf hashes")
    for n, root in enumerate(t["roots"]):
        total += 1
        if yl.mth(leaves[:n]).hex() != root:
            bad.append("root %d" % n)
    for c in t["inclusion"]:
        total += 1
        path = [x.hex() for x in yl.inclusion_path(c["index"], leaves[:c["size"]])]
        if path != c["path"] or not yl.verify_inclusion(c["index"], c["size"], leaves[c["index"]], [bytes.fromhex(x) for x in c["path"]], bytes.fromhex(t["roots"][c["size"]])):
            bad.append("inclusion %d/%d" % (c["index"], c["size"]))
    for c in t["consistency"]:
        total += 1
        proof = [x.hex() for x in yl.consistency_proof(c["first"], leaves[:c["second"]])]
        if proof != c["proof"] or not yl.verify_consistency(c["first"], c["second"], bytes.fromhex(t["roots"][c["first"]]), bytes.fromhex(t["roots"][c["second"]]), [bytes.fromhex(x) for x in c["proof"]]):
            bad.append("consistency %d/%d" % (c["first"], c["second"]))
    # the same tree over stored nodes, built one leaf at a time as the service builds it
    nodes = {}
    get = lambda lv, i: nodes[(lv, i)]  # noqa: E731
    for pos, leaf in enumerate(leaves):
        for level, idx, h in yl.appended_nodes(pos, leaf, get):
            nodes[(level, idx)] = h
        total += 1
        if yl.root_at(pos + 1, get).hex() != t["roots"][pos + 1]:
            bad.append("nodes root %d" % (pos + 1))
    for c in t["inclusion"]:
        total += 1
        if [x.hex() for x in yl.inclusion_path_at(c["index"], c["size"], get)] != c["path"]:
            bad.append("nodes inclusion %d/%d" % (c["index"], c["size"]))
    for c in t["consistency"]:
        total += 1
        if [x.hex() for x in yl.consistency_proof_at(c["first"], c["second"], get)] != c["proof"]:
            bad.append("nodes consistency %d/%d" % (c["first"], c["second"]))
    for c in doc["receipts"]:
        total += 1
        att, enc = c.get("attestors"), ()
        if att == "real":
            import yoriai_witness as yw
            att = yw.load_attestors(os.path.join(HERE, "..", "witness", "attestors.json"))
        if c.get("enclaves") == "real":  # the enclaves listed in witness/attestors.json, with their roots (WITNESS.md section 13)
            import yoriai_witness as yw
            enc = yw.load_enclaves(os.path.join(HERE, "..", "witness", "attestors.json"))
        got = [[n, ok] for n, ok, _ in yl.check_receipt(c["receipt"], c["key"], c["request"], c["answer"], None, att, enc)]
        if got != c["expect"]:
            bad.append("receipt: " + c["name"])
    # published answers (LOG.md, section 9): the entry in a signed head, and the answer and salt it committed to
    for c in doc["publications"]:
        total += 1
        got = [[n, ok] for n, ok, _ in yl.check_publication(c["publication"], c["proof"], c["key"])]
        if got != c["expect"]:
            bad.append("publication: " + c["name"])
    # OpenTimestamps: real proofs read and written again, calendars' answers joined, a proof completed by the calendars
    o = doc["ots"]
    for c in o["real"]:
        total += 1
        data = ac.unb64(c["ots"])
        d, n = yl.ots_parse_file(data)
        if d.hex() != c["digest"] or [[k, w, m.hex()] for k, w, m in yl.ots_walk(n)] != c["walk"] or yl.ots_file(d, n) != data:
            bad.append("ots " + c["name"])
    total += 1
    cal = o["calendar"]
    dig = bytes.fromhex(cal["digest"])
    joined = yl.ots_new(dig)
    for a in cal["answers"]:
        yl.ots_merge(joined, yl.ots_calendar_answer(ac.unb64(a["answer"]), dig))
    if ac.b64(yl.ots_file(dig, joined)) != cal["ots"]:
        bad.append("ots calendar answers joined")
    total += 1
    up = o["upgrade"]
    d, n = yl.ots_parse_file(ac.unb64(up["pending"]))
    yl.ots_upgrade(n, lambda url: ac.unb64(up["calendars_answer"][url]) if url in up["calendars_answer"] else None)
    if ac.b64(yl.ots_file(d, n)) != up["ots"] or [[k, w, m.hex()] for k, w, m in yl.ots_walk(n)] != up["walk"]:
        bad.append("ots upgrade")
    s = doc["signatures"]
    seed = bytes.fromhex(s["seed_hex"])
    total += 2
    if ac.b64(ac.ed25519_public(seed)) != s["public_key"] or yl.sign(seed, yl.head_payload(s["head"])) != s["head_sig"] or not yl.check_sig(yl.head_payload(s["head"]), s["head_sig"], s["public_key"])[0]:
        bad.append("head signature")
    if yl.sign(seed, yl.receipt_payload(s["receipt"])) != s["receipt_sig"] or not yl.check_sig(yl.receipt_payload(s["receipt"]), s["receipt_sig"], s["public_key"])[0]:
        bad.append("receipt signature")
    return total, bad


if __name__ == "__main__":
    total, bad = run()
    print("python log: %d of %d vectors match" % (total - len(bad), total))
    print("LOG_VECTORS_PASS" if not bad else "LOG_VECTORS_FAIL %s" % bad[:10])
    sys.exit(1 if bad else 0)
