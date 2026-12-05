// Run the JavaScript select implementation against vectors/select-v1.json (yoriai-select-v1): node vectors/check_select_js.mjs
import { readFileSync } from "node:fs";
import { select } from "../js/select.js";

const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./select-v1.json", import.meta.url), "utf8"));
  const bad = [];
  doc.cases.forEach((c, k) => {
    const got = select(c.input);
    delete got.tool; delete got.reading;
    const want = { ...c.expected };
    delete want.reading;
    if (canon(got) !== canon(want)) bad.push(k);
  });
  return [doc.cases.length, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [total, bad] = await run();
  console.log(`javascript select: ${total - bad.length} of ${total} vectors match`);
  console.log(bad.length ? "SELECT_VECTORS_FAIL " + bad.slice(0, 10).join(", ") : "SELECT_VECTORS_PASS");
  process.exit(bad.length ? 1 : 0);
}
