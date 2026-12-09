// Run the JavaScript log implementation against vectors/log-witness-v1.json (LOG.md, section 11: checkpoints, witness
// cosignatures and the "witnessed" check). Test keys only.
import { readFileSync } from "node:fs";
import * as L from "../js/log.js";

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./log-witness-v1.json", import.meta.url), "utf8"));
  let total = 0;
  const bad = [];
  const item = async (name, fn) => { total += 1; try { if (!(await fn())) bad.push(name); } catch (e) { bad.push(`${name} (${e.name})`); } };
  const unb64 = (s) => Uint8Array.from(Buffer.from(s, "base64"));
  for (const v of doc.vkeys) await item("vkey " + v.vkey, () => L.vkeyOf(v.name, unb64(v.public_key), v.type) === v.vkey && L.hex(L.parseVkey(v.vkey).pub) === L.hex(unb64(v.public_key)));
  const s = doc.signing, k = doc.test_keys, seed = L.unhex(k.log_seed_hex), pub = unb64(doc.vkeys[1].public_key);
  await item("checkpoint signed", async () => L.checkpointText(doc.origin, s.size, L.unhex(s.root)) === s.checkpoint_text
    && (await L.signCheckpoint(seed, pub, doc.origin, s.size, L.unhex(s.root))) === s.checkpoint);
  for (const [i, line] of s.cosignature_lines.entries()) {
    const w = k.witnesses[i];
    await item("cosignature " + i, async () => (await L.cosignLine(L.unhex(w.seed_hex), unb64(doc.vkeys[2 + i].public_key), w.name, s.checkpoint_text, s.time)) === line);
  }
  await item("add-checkpoint body", async () => s.add_checkpoint_body.startsWith("old 5\n") && s.add_checkpoint_body.endsWith("\n\n" + s.checkpoint)
    && (await L.checkCheckpoint(s.checkpoint + s.cosignature_lines.join(""), { logVkey: doc.log_vkey, witnesses: doc.pinned })).ok);
  for (const c of doc.cases) {
    await item("case: " + c.name, async () => {
      const got = await L.checkWitnessed(c.head, c.witnessed, { logVkey: doc.log_vkey, witnesses: doc.pinned });
      return got.status === c.expect.status && JSON.stringify(got.cosigners.map((x) => x.name)) === JSON.stringify(c.expect.cosigners);
    });
  }
  for (const c of doc.split_views) await item("split view: " + c.name, async () => (await L.splitView(c.a, c.b, { logVkey: doc.log_vkey })) === c.split);
  for (const c of doc.receipts) {
    await item("receipt: " + c.name, async () => JSON.stringify((await L.checkReceipt(c.receipt, { key: c.key, witnesses: doc.pinned, logVkey: doc.log_vkey })).map(([n, ok]) => [n, ok])) === JSON.stringify(c.expect));
  }
  return [total, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [total, bad] = await run();
  console.log(`javascript log witness: ${total - bad.length} of ${total} vectors match`);
  console.log(bad.length ? "LOG_WITNESS_VECTORS_FAIL " + JSON.stringify(bad.slice(0, 10)) : "LOG_WITNESS_VECTORS_PASS");
  process.exit(bad.length ? 1 : 0);
}
