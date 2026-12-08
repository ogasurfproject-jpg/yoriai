// Run the JavaScript log implementation against vectors/log-v1.json: node vectors/check_log_js.mjs
import { readFileSync } from "node:fs";
import * as L from "../js/log.js";

export async function run() {
  const doc = JSON.parse(readFileSync(new URL("./log-v1.json", import.meta.url), "utf8"));
  const td = new TextDecoder();
  let total = 0; const bad = [];
  doc.canonical.forEach((c, k) => {
    total++;
    const b = L.canonical(c.value);
    if (td.decode(b) !== c.canonical) bad.push("canonical " + k);
  });
  const { sha256 } = await import("../js/measure.js");
  doc.canonical.forEach((c, k) => { if (L.hex(sha256(L.canonical(c.value))) !== c.sha256) bad.push("canonical hash " + k); });
  const cm = doc.commitment;
  total++;
  const norm = L.normalizedInput(cm.input);
  if (JSON.stringify(L.canonical(norm)) !== JSON.stringify(L.canonical(cm.normalized)) || L.commitment(cm.salt, norm) !== cm.input_commitment) bad.push("commitment");
  const t = doc.tree;
  const leaves = t.bodies.map(L.leafHash);
  total++;
  if (JSON.stringify(leaves.map(L.hex)) !== JSON.stringify(t.leaf_hashes)) bad.push("leaf hashes");
  t.roots.forEach((root, n) => { total++; if (L.hex(L.mth(leaves.slice(0, n))) !== root) bad.push("root " + n); });
  for (const c of t.inclusion) {
    total++;
    const path = L.inclusionPath(c.index, leaves.slice(0, c.size)).map(L.hex);
    if (JSON.stringify(path) !== JSON.stringify(c.path) || !L.verifyInclusion(c.index, c.size, leaves[c.index], c.path.map(L.unhex), L.unhex(t.roots[c.size]))) bad.push(`inclusion ${c.index}/${c.size}`);
  }
  for (const c of t.consistency) {
    total++;
    const proof = L.consistencyProof(c.first, leaves.slice(0, c.second)).map(L.hex);
    if (JSON.stringify(proof) !== JSON.stringify(c.proof) || !L.verifyConsistency(c.first, c.second, L.unhex(t.roots[c.first]), L.unhex(t.roots[c.second]), c.proof.map(L.unhex))) bad.push(`consistency ${c.first}/${c.second}`);
  }
  // the same tree over stored nodes, built one leaf at a time as the service builds it
  const nodes = new Map();
  const get = (lv, i) => { const h = nodes.get(lv + "/" + i); if (!h) throw new Error(`missing node ${lv}/${i}`); return h; };
  leaves.forEach((leaf, pos) => {
    for (const [lv, i, h] of L.appendedNodes(pos, leaf, get)) nodes.set(lv + "/" + i, h);
    total++;
    if (L.hex(L.rootAt(pos + 1, get)) !== t.roots[pos + 1]) bad.push("nodes root " + (pos + 1));
  });
  for (const c of t.inclusion) { total++; if (JSON.stringify(L.inclusionPathAt(c.index, c.size, get).map(L.hex)) !== JSON.stringify(c.path)) bad.push(`nodes inclusion ${c.index}/${c.size}`); }
  for (const c of t.consistency) { total++; if (JSON.stringify(L.consistencyProofAt(c.first, c.second, get).map(L.hex)) !== JSON.stringify(c.proof)) bad.push(`nodes consistency ${c.first}/${c.second}`); }
  for (const c of doc.receipts) {
    total++;
    const attestors = c.attestors === "real"
      ? JSON.parse(readFileSync(new URL("../witness/attestors.json", import.meta.url), "utf8")).attestors.map((a) => a.address)
      : (c.attestors ?? null);
    // the enclaves listed in witness/attestors.json, each with its root certificate as root_pem (WITNESS.md section 13)
    const enclaves = c.enclaves === "real"
      ? (JSON.parse(readFileSync(new URL("../witness/attestors.json", import.meta.url), "utf8")).enclaves || []).map((e) => ({
        ...e,
        root_pem: readFileSync(new URL("../witness/" + e.root, import.meta.url), "utf8"),
        ...(e.ita && typeof e.ita === "object" ? { ita: { ...e.ita, root_pem: readFileSync(new URL("../witness/" + e.ita.root, import.meta.url), "utf8") } } : {}),
      }))
      : [];
    const got = (await L.checkReceipt(c.receipt, { key: c.key, request: c.request, answer: c.answer, attestors, enclaves })).map(([n, ok]) => [n, ok]);
    if (JSON.stringify(got) !== JSON.stringify(c.expect)) bad.push("receipt: " + c.name);
  }
  // published answers (LOG.md, section 9): the entry in a signed head, and the answer and salt it committed to
  for (const c of doc.publications) {
    total++;
    const got = (await L.checkPublication(c.publication, c.proof, { key: c.key })).map(([n, ok]) => [n, ok]);
    if (JSON.stringify(got) !== JSON.stringify(c.expect)) bad.push("publication: " + c.name);
  }
  // OpenTimestamps: real proofs read and written again, calendars' answers joined, a proof completed by the calendars
  const o = doc.ots;
  const walk = (n) => JSON.stringify(L.otsWalk(n).map(([k, w, m]) => [k, w, L.hex(m)]));
  for (const c of o.real) {
    total++;
    const data = L.unb64(c.ots), [d, n] = L.otsParseFile(data);
    if (L.hex(d) !== c.digest || walk(n) !== JSON.stringify(c.walk) || L.hex(L.otsFile(d, n)) !== L.hex(data)) bad.push("ots " + c.name);
  }
  total++;
  const dig = L.unhex(o.calendar.digest), joined = L.otsNew(dig);
  for (const a of o.calendar.answers) L.otsMerge(joined, L.otsCalendarAnswer(L.unb64(a.answer), dig));
  if (L.b64(L.otsFile(dig, joined)) !== o.calendar.ots) bad.push("ots calendar answers joined");
  total++;
  const [ud, un] = L.otsParseFile(L.unb64(o.upgrade.pending));
  await L.otsUpgrade(un, async (url) => (url in o.upgrade.calendars_answer ? L.unb64(o.upgrade.calendars_answer[url]) : null));
  if (L.b64(L.otsFile(ud, un)) !== o.upgrade.ots || walk(un) !== JSON.stringify(o.upgrade.walk)) bad.push("ots upgrade");
  const s = doc.signatures;
  const seed = L.unhex(s.seed_hex), pub = L.unb64(s.public_key);
  total += 2;
  const hs = await L.sign(seed, pub, L.headPayload(s.head));
  if (JSON.stringify(hs) !== JSON.stringify(s.head_sig) || !(await L.checkSig(L.headPayload(s.head), s.head_sig, s.public_key))[0]) bad.push("head signature");
  const rs = await L.sign(seed, pub, L.receiptPayload(s.receipt));
  if (JSON.stringify(rs) !== JSON.stringify(s.receipt_sig) || !(await L.checkSig(L.receiptPayload(s.receipt), s.receipt_sig, s.public_key))[0]) bad.push("receipt signature");
  if ((await L.checkSig({ ...L.headPayload(s.head), size: 14 }, s.head_sig, s.public_key))[0]) bad.push("a changed head still verifies");
  return [total, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [total, bad] = await run();
  console.log(`javascript log: ${total - bad.length} of ${total} vectors match`);
  console.log(bad.length ? "LOG_VECTORS_FAIL " + bad.slice(0, 10).join(", ") : "LOG_VECTORS_PASS");
  process.exit(bad.length ? 1 : 0);
}
