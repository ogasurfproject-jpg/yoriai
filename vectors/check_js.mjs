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
console.log(bad.length ? "VECTORS_FAIL " + bad.slice(0, 10).join(" ") : "VECTORS_PASS");
process.exit(bad.length ? 1 : 0);
