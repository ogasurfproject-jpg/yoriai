// Run the vote reading of js/enclave_answer.js (ENCLAVE_FETCH.md section 7, Counting the votes) against
// vectors/enclave-votes-v1.json: one item of a reply text, the first answers of a run, and whole bundles of
// vectors/enclave-fetch-v1.json checked first by js/enclave_fetch.js.
import { readFileSync } from "node:fs";
import { checkBundle } from "../js/enclave_fetch.js";
import { bundleVotes, runVotes, voteOfText } from "../js/enclave_answer.js";
import { load } from "./tdx_shared_js.mjs";

const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./enclave-votes-v1.json", import.meta.url), "utf8"));
  const { doc: ef } = load("enclave-fetch-v1.json");
  const policyOf = (c) => { const p = { ...ef.policy, ...(c.policy_patch || {}) }; return { ...p, max_target: BigInt(p.max_target) }; };
  let total = 0; const bad = [];
  for (const c of doc.text_cases) { total += 1; if (canon(voteOfText(c.text, doc.definition, c.qid)) !== canon(c.expect)) bad.push(c.name); }
  for (const c of doc.run_cases) { total += 1; if (canon(runVotes(c.calls, c.first_answers, c.selected, c.models, c.shape, doc.definition)) !== canon(c.expect)) bad.push(c.name); }
  for (const c of doc.bundle_cases) {
    total += 1;
    const src = ef.cases.find((x) => x.name === c.from);
    const got = bundleVotes(src.bundle, await checkBundle(src.bundle, policyOf(src)), c.definition);
    const want = c.expect.error ? c.expect : { ...c.expect, run: src.bundle.run };
    if (canon(got) !== canon(want)) bad.push(c.name);
  }
  total += 1;
  const f = doc.bundle_failed_case; const src = ef.cases.find((x) => x.name === f.from);
  const pol = policyOf(src); pol.enclave = { ...pol.enclave, image_digests: [] };
  const got = bundleVotes(src.bundle, await checkBundle(src.bundle, pol), doc.definition);
  if (!(typeof got.error === "string" && got.error.startsWith(f.expect_error_prefix) && Object.keys(got).length === 1)) bad.push("bundle_failed_case");
  return [total, bad];
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [t, b] = await run();
  console.log(`javascript enclave votes: ${t - b.length} of ${t} vectors match${b.length ? " (" + b.join(", ") + ")" : ""}`);
  process.exit(b.length ? 1 : 0);
}
