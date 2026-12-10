// Run the JavaScript log implementation against vectors/log-entries-v1.json (LOG.md section 12: the entries the log
// takes besides receipts, their canonical bytes and leaf hashes).
import { readFileSync } from "node:fs";
import * as L from "../js/log.js";

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./log-entries-v1.json", import.meta.url), "utf8"));
  const bad = [];
  for (const c of doc.cases) if (L.hex(L.canonical(c.entry)) !== c.canonical_hex || L.hex(L.leafHash(c.entry)) !== c.leaf_hash) bad.push(c.name);
  return [doc.cases.length, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [n, b] = await run();
  console.log(`javascript log entries: ${n - b.length} of ${n} vectors match`);
  process.exit(b.length ? 1 : 0);
}
