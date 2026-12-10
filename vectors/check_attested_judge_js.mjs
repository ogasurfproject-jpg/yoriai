// Run the JavaScript checker of attested-judge records (js/attested_judge.js, ATTESTED_JUDGE.md) against
// vectors/attested-judge-v1.json: bundles of a made-up run with throwaway keys and a throwaway Intel-shaped root.
import { checkBundle } from "../js/attested_judge.js";
import { load } from "./tdx_shared_js.mjs";

export async function run() {
  const { doc } = load("attested-judge-v1.json");
  let total = 0;
  const bad = [];
  for (const c of doc.cases) {
    total++;
    const r = await checkBundle(c.bundle, { ...doc.policy, ...(c.policy_patch || {}) });
    if (JSON.stringify({ verdict: r.verdict, checks: r.checks.map(([a, b]) => [a, b]) }) !== JSON.stringify(c.expect)) bad.push(c.name);
  }
  return [total, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [n, b] = await run();
  console.log(`javascript attested judge: ${n - b.length} of ${n} vectors match`);
  process.exit(b.length ? 1 : 0);
}
