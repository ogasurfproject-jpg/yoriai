// Run the JavaScript implementation against the conformance vectors: node vectors/check_js.mjs
import { existsSync, readFileSync } from "node:fs";
import { measure } from "../js/measure.js";
const doc = JSON.parse(readFileSync(new URL("./measure-v2.json", import.meta.url), "utf8"));
const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
const bad = [];
doc.cases.forEach((c, k) => {
  const got = measure(c.input);
  delete got.tool; delete got.reading;
  const want = { ...c.expected };
  delete want.reading;
  if (canon(got) !== canon(want)) bad.push(k);
});
console.log(`javascript: ${doc.cases.length - bad.length} of ${doc.cases.length} vectors match`);
const { run } = await import("./check_log_js.mjs"); // the measurement log (yoriai-log-v1)
const [logTotal, logBad] = await run();
console.log(`javascript log: ${logTotal - logBad.length} of ${logTotal} vectors match`);
const { run: runLogWitness } = await import("./check_log_witness_js.mjs"); // the log's checkpoints and witness cosignatures (LOG.md section 11)
const [lwTotal, lwBad] = await runLogWitness();
console.log(`javascript log witness: ${lwTotal - lwBad.length} of ${lwTotal} vectors match`);
const { run: runWitness } = await import("./check_witness_js.mjs"); // which model answered (yoriai-witness-v1)
const [witTotal, witBad] = await runWitness();
console.log(`javascript witness: ${witTotal - witBad.length} of ${witTotal} vectors match`);
const { run: runSelect } = await import("./check_select_js.mjs"); // which judges to keep (yoriai-select-v1)
const [selTotal, selBad] = await runSelect();
console.log(`javascript select: ${selTotal - selBad.length} of ${selTotal} vectors match`);
const { run: runConvert } = await import("./check_convert_js.mjs"); // the votes from promptfoo, Inspect AI and DeepEval (yoriai-convert-v1)
const [conTotal, conBad] = await runConvert();
console.log(`javascript convert: ${conTotal - conBad.length} of ${conTotal} vectors match`);
const { run: runLogEntries } = await import("./check_log_entries_js.mjs"); // the entries the log takes besides receipts (LOG.md section 12)
const [leTotal, leBad] = await runLogEntries();
console.log(`javascript log entries: ${leTotal - leBad.length} of ${leTotal} vectors match`);
const { run: runTdx } = await import("./check_tdx_js.mjs"); // raw TDX evidence checked against Intel's root (WITNESS.md section 13)
const [tdxTotal, tdxBad] = await runTdx();
console.log(`javascript tdx: ${tdxTotal - tdxBad.length} of ${tdxTotal} vectors match`);
const { run: runEnclaveFetch } = await import("./check_enclave_fetch_js.mjs"); // calls made by an enclave (yoriai-enclave-fetch-v1)
const [efTotal, efBad] = await runEnclaveFetch();
console.log(`javascript enclave fetch: ${efTotal - efBad.length} of ${efTotal} vectors match`);
const { run: runAttestedJudge } = await import("./check_attested_judge_js.mjs"); // a judge with attested weights (yoriai-attested-judge-v1)
const [ajTotal, ajBad] = await runAttestedJudge();
console.log(`javascript attested judge: ${ajTotal - ajBad.length} of ${ajTotal} vectors match`);
const { run: runEnclaveAnswer } = await import("./check_enclave_answer_js.mjs"); // reading the answers of enclave fetch calls (ENCLAVE_FETCH.md section 7)
const [eaTotal, eaBad] = await runEnclaveAnswer();
console.log(`javascript enclave answer: ${eaTotal - eaBad.length} of ${eaTotal} vectors match`);
const { run: runEnclaveVotes } = await import("./check_enclave_votes_js.mjs"); // the votes of enclave fetch runs (ENCLAVE_FETCH.md section 7)
const [evTotal, evBad] = await runEnclaveVotes();
console.log(`javascript enclave votes: ${evTotal - evBad.length} of ${evTotal} vectors match`);
const { run: runLogCosign } = await import("./check_log_cosign_js.mjs"); // a witness that cosigns by hand (LOG.md section 11)
const [lcTotal, lcBad] = await runLogCosign();
console.log(`javascript log cosign: ${lcTotal - lcBad.length} of ${lcTotal} vectors match`);
let offlineBad = 0; // the page that holds the counted enclave run (offline/README.md); in the repository only, not in the package
if (existsSync(new URL("../offline/build.mjs", import.meta.url))) {
  try { await (await import("../offline/build.mjs")).check(); } catch (e) { offlineBad = 1; console.log("offline page: " + String(e.message || e)); }
}
const failed = bad.length || logBad.length || lwBad.length || witBad.length || selBad.length || conBad.length || leBad.length || tdxBad.length || efBad.length || ajBad.length || eaBad.length || evBad.length || lcBad.length || offlineBad;
console.log(failed ? "VECTORS_FAIL " + [...bad.slice(0, 10), ...logBad.slice(0, 10), ...lwBad.slice(0, 10), ...witBad.slice(0, 10), ...selBad.map((k) => "select " + k).slice(0, 10), ...conBad.map((k) => "convert " + k).slice(0, 10), ...leBad.map((k) => "log entries " + k).slice(0, 10), ...tdxBad.map((k) => "tdx " + k).slice(0, 10), ...efBad.map((k) => "enclave fetch " + k).slice(0, 10), ...ajBad.map((k) => "attested judge " + k).slice(0, 10), ...eaBad.map((k) => "enclave answer " + k).slice(0, 10), ...evBad.map((k) => "enclave votes " + k).slice(0, 10), ...lcBad.map((k) => "log cosign " + k).slice(0, 10), ...(offlineBad ? ["offline page"] : [])].join(" ") : "VECTORS_PASS");
process.exit(failed ? 1 : 0);
