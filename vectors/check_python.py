"""Run the Python implementation against the conformance vectors: python3 vectors/check_python.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
sys.path.insert(0, HERE)
import yoriai_measure as ym  # noqa: E402

doc = json.load(open(os.path.join(HERE, "measure-v2.json"), encoding="utf-8"))
bad = []
for k, c in enumerate(doc["cases"]):
    got = ym.measure(c["input"])
    got.pop("tool", None)
    got.pop("reading", None)
    want = dict(c["expected"])
    want.pop("reading", None)
    if got != want:
        bad.append(k)
print("python: %d of %d vectors match" % (len(doc["cases"]) - len(bad), len(doc["cases"])))
import check_log_python  # noqa: E402  the measurement log (yoriai-log-v1)
log_total, log_bad = check_log_python.run()
print("python log: %d of %d vectors match" % (log_total - len(log_bad), log_total))
import check_log_witness_python  # noqa: E402  the log's checkpoints and witness cosignatures (LOG.md section 11)
lw_total, lw_bad = check_log_witness_python.run()
print("python log witness: %d of %d vectors match" % (lw_total - len(lw_bad), lw_total))
import check_witness_python  # noqa: E402  which model answered (yoriai-witness-v1)
wit_total, wit_bad = check_witness_python.run()
print("python witness: %d of %d vectors match" % (wit_total - len(wit_bad), wit_total))
import check_select_python  # noqa: E402  which judges to keep (yoriai-select-v1)
sel_total, sel_bad = check_select_python.run()
print("python select: %d of %d vectors match" % (sel_total - len(sel_bad), sel_total))
import check_convert_python  # noqa: E402  the votes from promptfoo, Inspect AI and DeepEval (yoriai-convert-v1)
con_total, con_bad = check_convert_python.run()
print("python convert: %d of %d vectors match" % (con_total - len(con_bad), con_total))
import check_log_entries_python  # noqa: E402  the entries the log takes besides receipts (LOG.md section 12)
le_total, le_bad = check_log_entries_python.run()
print("python log entries: %d of %d vectors match" % (le_total - len(le_bad), le_total))
import check_tdx_python  # noqa: E402  raw TDX evidence checked against Intel's root (WITNESS.md section 13)
tdx_total, tdx_bad = check_tdx_python.run()
print("python tdx: %d of %d vectors match" % (tdx_total - len(tdx_bad), tdx_total))
import check_enclave_fetch_python  # noqa: E402  calls made by an enclave (yoriai-enclave-fetch-v1)
ef_total, ef_bad = check_enclave_fetch_python.run()
print("python enclave fetch: %d of %d vectors match" % (ef_total - len(ef_bad), ef_total))
import check_attested_judge_python  # noqa: E402  a judge with attested weights (yoriai-attested-judge-v1)
aj_total, aj_bad = check_attested_judge_python.run()
print("python attested judge: %d of %d vectors match" % (aj_total - len(aj_bad), aj_total))
import yoriai_verify  # noqa: E402  the witnessed council record, checked from end to end
rec_ok = yoriai_verify.verify_dir(os.path.join(HERE, "..", "records", "witnessed-council-20261204", "publish"), quiet=True,
                                  attestors_file=os.path.join(HERE, "..", "witness", "attestors.json"))
print("python record: records/witnessed-council-20261204 %s" % ("verifies" if rec_ok else "DOES NOT VERIFY"))
failed = bad or log_bad or lw_bad or wit_bad or sel_bad or con_bad or le_bad or tdx_bad or ef_bad or aj_bad or not rec_ok
print("VECTORS_PASS" if not failed else "VECTORS_FAIL %s %s %s %s %s %s %s %s %s %s %s" % (bad[:10], log_bad[:10], lw_bad[:10], wit_bad[:10], sel_bad[:10], con_bad[:10], le_bad[:10], tdx_bad[:10], ef_bad[:10], aj_bad[:10], "" if rec_ok else "record"))
sys.exit(1 if failed else 0)
