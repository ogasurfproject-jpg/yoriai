// Run the JavaScript implementation against the conformance vectors: node vectors/check_js.mjs
import { readFileSync } from "node:fs";
import { measure } from "../js/measure.js";
const doc = JSON.parse(readFileSync(new URL("./measure-v2.json", import.meta.url), "utf8"));
const bad = [];
doc.cases.forEach((c, k) => {
  const got = measure(c.input);
  delete got.tool;
  const want = c.expected;
  const keys = new Set([...Object.keys(got), ...Object.keys(want)]);
  for (const key of keys) if (JSON.stringify(got[key]) !== JSON.stringify(want[key])) { bad.push(k + ":" + key); break; }
});
console.log(`javascript: ${doc.cases.length - bad.length} of ${doc.cases.length} vectors match`);
console.log(bad.length ? "VECTORS_FAIL " + bad.slice(0, 10).join(" ") : "VECTORS_PASS");
process.exit(bad.length ? 1 : 0);
