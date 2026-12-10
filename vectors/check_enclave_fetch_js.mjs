// Run the JavaScript checker of enclave-fetch records (js/enclave_fetch.js, ENCLAVE_FETCH.md) against
// vectors/enclave-fetch-v1.json: bundles of a made-up run (throwaway keys, a throwaway Intel-shaped root), and real
// certificate chains, Certificate Transparency timestamps and Bitcoin headers read from their public sources.
import { readFileSync } from "node:fs";
import { checkBundle } from "../js/enclave_fetch.js";
import { checkHeader, checkScts, hostMatches, logIndex, parseCert, unb64, verifyWithSpki } from "../js/x509ct.js";
import { load } from "./tdx_shared_js.mjs";

export async function run() {
  const { doc } = load("enclave-fetch-v1.json");
  const policyOf = (c) => { const p = { ...doc.policy, ...(c.policy_patch || {}) }; return { ...p, max_target: BigInt(p.max_target) }; }; // cases of a later provider carry their own test roots
  let total = 0;
  const bad = [];
  for (const c of doc.cases) {
    total++;
    const r = await checkBundle(c.bundle, policyOf(c));
    if (JSON.stringify({ verdict: r.verdict, checks: r.checks.map(([a, b]) => [a, b]) }) !== JSON.stringify(c.expect)) bad.push(c.name);
  }
  for (const c of doc.real.sct) {
    total++;
    const certs = c.chain_der_b64.map((x) => parseCert(unb64(x)));
    const s = checkScts(certs[0], certs[1], logIndex(JSON.parse(readFileSync(new URL("../" + c.log_list_file, import.meta.url), "utf8"))));
    const got = { host_matches: hostMatches(certs[0].san, c.host), chain_signed: certs.slice(0, -1).every((x, k) => verifyWithSpki(certs[k + 1].spki, x.sigOid, x.tbsBytes, x.signature)), valid_logs: s.valid.map((v) => v.log), problems: s.problems };
    if (JSON.stringify(got) !== JSON.stringify(c.expect)) bad.push(c.name);
  }
  for (const c of doc.real.block) {
    total++;
    const h = checkHeader(c.block);
    if (h.ok !== c.expect.ok || h.time !== c.expect.time) bad.push(c.name);
  }
  return [total, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [n, b] = await run();
  console.log(`javascript enclave fetch: ${n - b.length} of ${n} vectors match`);
  process.exit(b.length ? 1 : 0);
}
