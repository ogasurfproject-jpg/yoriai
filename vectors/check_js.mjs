// Run the JavaScript implementation against the conformance vectors: node vectors/check_js.mjs
import { readFileSync } from "node:fs";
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
const { run: runWitness } = await import("./check_witness_js.mjs"); // which model answered (yoriai-witness-v1)
const [witTotal, witBad] = await runWitness();
console.log(`javascript witness: ${witTotal - witBad.length} of ${witTotal} vectors match`);
const { run: runSelect } = await import("./check_select_js.mjs"); // which judges to keep (yoriai-select-v1)
const [selTotal, selBad] = await runSelect();
console.log(`javascript select: ${selTotal - selBad.length} of ${selTotal} vectors match`);
const failed = bad.length || logBad.length || witBad.length || selBad.length;
console.log(failed ? "VECTORS_FAIL " + [...bad.slice(0, 10), ...logBad.slice(0, 10), ...witBad.slice(0, 10), ...selBad.map((k) => "select " + k).slice(0, 10)].join(" ") : "VECTORS_PASS");
process.exit(failed ? 1 : 0);
