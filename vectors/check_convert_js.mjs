// Run the JavaScript conversion against vectors/convert-v1.json (yoriai-convert-v1): node vectors/check_convert_js.mjs
import { readFileSync } from "node:fs";
import { fromPromptfoo, fromInspect, fromDeepeval } from "../js/convert.js";

const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./convert-v1.json", import.meta.url), "utf8"));
  const bad = [];
  doc.cases.forEach((c, k) => {
    const o = c.options || {};
    let ok;
    try {
      const got = c.format === "promptfoo" ? fromPromptfoo(c.input, { questionVar: o.question_var ?? null })
        : c.format === "deepeval" ? fromDeepeval(c.input) : fromInspect(c.input, { scorers: o.scorers ?? null });
      ok = "expected" in c && canon(got) === canon(c.expected);
    } catch (e) { ok = "error" in c && e.message === c.error; }
    if (!ok) bad.push(k);
  });
  return [doc.cases.length, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [total, bad] = await run();
  console.log(`javascript convert: ${total - bad.length} of ${total} vectors match`);
  console.log(bad.length ? "CONVERT_VECTORS_FAIL " + bad.slice(0, 10).join(", ") : "CONVERT_VECTORS_PASS");
  process.exit(bad.length ? 1 : 0);
}
