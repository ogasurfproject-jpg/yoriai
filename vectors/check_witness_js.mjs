// Run the JavaScript witness checker against vectors/witness-v1.json: node vectors/check_witness_js.mjs
import { readFileSync } from "node:fs";
import * as W from "../js/witness.js";
import { measure } from "../js/measure.js";

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./witness-v1.json", import.meta.url), "utf8"));
  let total = 0; const bad = [];
  const p = doc.primitives;
  p.keccak256.forEach(([inp, out], k) => { total++; if ("0x" + W.bytesToHex(W.keccak256(W.hexToBytes(inp))) !== out) bad.push("keccak " + k); });
  p.recover.forEach((c, k) => {
    total++;
    let got = null;
    try { got = W.recoverAddress(W.eip191Digest(c.message), W.hexToBytes(c.signature)); } catch { got = null; }
    if (got !== c.address) bad.push("recover " + k);
  });
  p.jcs.forEach((c, k) => { total++; if (W.jcs(c.value) !== c.canonical) bad.push("jcs " + k); });
  let real = null;
  doc.cases.forEach((c, k) => {
    total++;
    let att;
    if (c.attestors === "real") {
      real ??= JSON.parse(readFileSync(new URL("../" + doc.real_attestors_file, import.meta.url), "utf8")).attestors.map((a) => a.address.toLowerCase());
      att = real;
    } else att = [doc.test_attestor];
    const res = W.checkWitness(c.record, { attestors: att, expect: c.expect, endpoints: c.endpoints });
    if (JSON.stringify(res.checks.map(([n, ok]) => [n, ok])) !== JSON.stringify(c.checks)) bad.push("case " + k);
  });
  (doc.reports || []).forEach((c, k) => {
    total++;
    let att = c.attestors;
    if (att === "test") att = [doc.test_attestor];
    else if (att === "real") att = real ??= JSON.parse(readFileSync(new URL("../" + doc.real_attestors_file, import.meta.url), "utf8")).attestors.map((a) => a.address.toLowerCase());
    const wit = Object.fromEntries(Object.entries(c.witnesses).map(([v, lst]) => [v, Array.isArray(lst) ? lst.map((r) => (r && typeof r === "object" && "case" in r ? doc.cases[r.case].record : r)) : lst]));
    if (W.jcs(W.witnessReport(wit, c.votes, att, c.endpoints)) !== W.jcs(c.expected)) bad.push("report " + k);
  });
  // the service witnessed (WITNESS.md, section 12): the checks, and what the service did
  ((doc.service && doc.service.cases) || []).forEach((c, k) => {
    total++;
    const res = W.checkServiceWitness(c.record, { attestors: c.attestors, endpoint: c.endpoint || null, measure });
    if (JSON.stringify(res.checks.map(([n, ok]) => [n, ok])) !== JSON.stringify(c.checks) || res.finding !== c.finding) bad.push("service " + k);
  });
  return [total, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [t, b] = await run();
  console.log(`witness: ${t - b.length} of ${t} vectors match`);
  process.exit(b.length ? 1 : 0);
}
