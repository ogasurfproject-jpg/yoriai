// YORIAI measurement log (yoriai-log-v1): canonical bytes, commitments, leaf hashes, the Merkle tree of RFC 9162 with its
// inclusion and consistency proofs, and Ed25519 signatures. Python: python/yoriai_log.py. Apache-2.0, Yakumo Co., Ltd.
import { sha256, cpCmp, measure as referenceMeasure } from "./measure.js";
import { witnessReport } from "./witness.js";

export const LOG = "yoriai-log-v1";
const enc = new TextEncoder();
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s) => Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16));
const cat = (...parts) => { const n = parts.reduce((t, p) => t + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
const b64 = (b) => btoa(String.fromCharCode(...b));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export { hex, unhex, b64, unb64 };

function check(obj, path) {
  if (obj === null || typeof obj === "boolean") return;
  if (typeof obj === "string") { if (/[\uD800-\uDFFF]/.test(obj.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ""))) throw new Error("lone surrogate at " + path); return; }
  if (typeof obj === "number") { if (!Number.isSafeInteger(obj)) throw new Error("numbers must be whole at " + path); return; }
  if (Array.isArray(obj)) { obj.forEach((v, i) => check(v, `${path}[${i}]`)); return; }
  if (typeof obj === "object") { for (const [k, v] of Object.entries(obj)) { check(k, path + ".<key>"); check(v, path + "." + k); } return; }
  throw new Error("unsupported value at " + path);
}

// JSON with keys sorted by code point, no spaces; strings, whole numbers, booleans and null. Returns UTF-8 bytes.
export function canonical(obj) { check(obj, "$"); return enc.encode(canon(obj)); }
function canon(obj) {
  if (obj === null || typeof obj === "boolean" || typeof obj === "string") return JSON.stringify(obj);
  if (typeof obj === "number") return String(obj);
  if (Array.isArray(obj)) return "[" + obj.map(canon).join(",") + "]";
  return "{" + Object.keys(obj).sort(cpCmp).map((k) => JSON.stringify(k) + ":" + canon(obj[k])).join(",") + "}";
}

// What a receipt commits to: the arguments the measurement reads, as sent; reference counts as whole numbers.
export function normalizedInput(args) {
  const out = { votes: args.votes };
  for (const key of ["options", "abstain_labels", "seed", "gold", "witnesses"]) if (args[key] !== undefined && args[key] !== null) out[key] = args[key];
  if (args.reference !== undefined && args.reference !== null) {
    out.reference = {};
    for (const [q, row] of Object.entries(args.reference)) { out.reference[q] = {}; for (const [lb, c] of Object.entries(row)) out.reference[q][lb] = Math.trunc(c); }
  }
  return out;
}
export const commitment = (saltHex, obj) => hex(sha256(cat(unhex(saltHex), canonical(obj))));
export const outputForCommitment = (out) => Object.fromEntries(Object.entries(out).filter(([k]) => k !== "tool" && k !== "receipt"));
// what measure() itself gives: the answer without the service's report on witness records (WITNESS.md, section 10)
const measured = (out) => Object.fromEntries(Object.entries(outputForCommitment(out)).filter(([k]) => k !== "witness"));
export const leafHash = (body) => sha256(cat(Uint8Array.of(0), canonical(body)));

// Merkle tree (RFC 9162, section 2.1). Leaves are leaf hashes (Uint8Array).
const split = (n) => { let k = 1; while (k * 2 < n) k *= 2; return k; };
const node = (a, b) => sha256(cat(Uint8Array.of(1), a, b));
export function mth(leaves) {
  const n = leaves.length;
  if (n === 0) return sha256(new Uint8Array(0));
  if (n === 1) return leaves[0];
  const k = split(n);
  return node(mth(leaves.slice(0, k)), mth(leaves.slice(k)));
}
export function inclusionPath(m, leaves) {
  const n = leaves.length;
  if (n <= 1) return [];
  const k = split(n);
  return m < k ? [...inclusionPath(m, leaves.slice(0, k)), mth(leaves.slice(k))] : [...inclusionPath(m - k, leaves.slice(k)), mth(leaves.slice(0, k))];
}
export function consistencyProof(m, leaves) {
  const sub = (m, d, b) => {
    const n = d.length;
    if (m === n) return b ? [] : [mth(d)];
    const k = split(n);
    return m <= k ? [...sub(m, d.slice(0, k), b), mth(d.slice(k))] : [...sub(m - k, d.slice(k), false), mth(d.slice(0, k))];
  };
  if (m === 0 || m === leaves.length) return [];
  return sub(m, leaves, true);
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export function verifyInclusion(index, size, leaf, path, root) {
  if (index >= size) return false;
  let fn = index, sn = size - 1, r = leaf;
  for (const p of path) {
    if (sn === 0) return false;
    if ((fn & 1) || fn === sn) {
      r = node(p, r);
      if (!(fn & 1)) { do { fn >>= 1; sn >>= 1; } while (!((fn & 1) || fn === 0)); }
    } else r = node(r, p);
    fn >>= 1; sn >>= 1;
  }
  return sn === 0 && same(r, root);
}
export function verifyConsistency(first, second, firstRoot, secondRoot, proof) {
  if (first === second) return proof.length === 0 && same(firstRoot, secondRoot);
  if (first === 0) return proof.length === 0;
  if (first > second || proof.length === 0) return false;
  const path = (first & (first - 1)) === 0 ? [firstRoot, ...proof] : [...proof];
  let fn = first - 1, sn = second - 1;
  while (fn & 1) { fn >>= 1; sn >>= 1; }
  let fr = path[0], sr = path[0];
  for (const c of path.slice(1)) {
    if (sn === 0) return false;
    if ((fn & 1) || fn === sn) {
      fr = node(c, fr); sr = node(c, sr);
      if (!(fn & 1)) { do { fn >>= 1; sn >>= 1; } while (!((fn & 1) || fn === 0)); }
    } else sr = node(sr, c);
    fn >>= 1; sn >>= 1;
  }
  return same(fr, firstRoot) && same(sr, secondRoot) && sn === 0;
}

// The same tree over stored nodes, as the service keeps it. get(level, idx) returns the hash of the complete subtree over
// leaves idx * 2^level .. (idx + 1) * 2^level - 1, which never changes once the last of its leaves is in. A head or a proof
// then reads O(log n) stored nodes instead of every leaf. vectors/check_log_js.mjs checks these against the functions above.
const lg = (n) => 31 - Math.clz32(n);
export function rangeHash(a, b, get) {
  const n = b - a;
  if ((n & (n - 1)) === 0 && a % n === 0) return get(lg(n), a / n);
  const k = split(n);
  return node(rangeHash(a, a + k, get), rangeHash(a + k, b, get));
}
export const rootAt = (size, get) => (size === 0 ? sha256(new Uint8Array(0)) : rangeHash(0, size, get));
export function inclusionPathAt(m, size, get) {
  const walk = (a, b) => {
    if (b - a <= 1) return [];
    const k = split(b - a);
    return m < a + k ? [...walk(a, a + k), rangeHash(a + k, b, get)] : [...walk(a + k, b), rangeHash(a, a + k, get)];
  };
  return walk(0, size);
}
export function consistencyProofAt(first, size, get) {
  const sub = (m, a, b, flag) => {
    if (m === b - a) return flag ? [] : [rangeHash(a, b, get)];
    const k = split(b - a);
    return m <= k ? [...sub(m, a, a + k, flag), rangeHash(a + k, b, get)] : [...sub(m - k, a + k, b, false), rangeHash(a, a + k, get)];
  };
  return first === 0 || first === size ? [] : sub(first, 0, size, true);
}
// The nodes that appending leaf number pos completes, as [level, idx, hash], the leaf itself first.
export function appendedNodes(pos, leaf, get) {
  const out = [[0, pos, leaf]];
  let h = leaf, idx = pos, level = 0;
  while (idx % 2 === 1) { h = node(get(level, idx - 1), h); idx = (idx - 1) / 2; level += 1; out.push([level, idx, h]); }
  return out;
}

// OpenTimestamps proofs (the .ots format of opentimestamps.org). A receipt's head is anchored in Bitcoin: its digest goes to
// public calendars, which put it in a Bitcoin transaction within hours; the proof is the chain of operations from the digest
// to a block's merkle root. python/yoriai_log.py has the same functions, and the vectors check that both write the same bytes.
export const OTS_MAGIC = unhex("004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294");
const OTS_PENDING = unhex("83dfe30d2ef90c8e"), OTS_BITCOIN = unhex("0588960d73d71901");
export const OTS_CALENDARS = ["https://a.pool.opentimestamps.org", "https://b.pool.opentimestamps.org", "https://a.pool.eternitywall.com", "https://ots.btc.catallaxy.com"];
const OTS_HOSTS = [".calendar.opentimestamps.org", ".calendar.eternitywall.com", ".calendar.catallaxy.com",
  "a.pool.opentimestamps.org", "b.pool.opentimestamps.org", "a.pool.eternitywall.com", "ots.btc.catallaxy.com"];
const bcmp = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
const keyOf = (op, arg) => op + ":" + hex(arg);
class OtsReader {
  constructor(data) { this.data = data; this.pos = 0; }
  byte() { if (this.pos >= this.data.length) throw new Error("the proof ends too early"); return this.data[this.pos++]; }
  bytes(n) { if (this.pos + n > this.data.length) throw new Error("the proof ends too early"); const b = this.data.slice(this.pos, this.pos + n); this.pos += n; return b; }
  varuint() { let v = 0, mul = 1; for (;;) { const b = this.byte(); v += (b & 0x7f) * mul; if (!(b & 0x80)) return v; mul *= 128; if (mul > 2 ** 49) throw new Error("number too long"); } }
  varbytes(limit = 8192) { const n = this.varuint(); if (n > limit) throw new Error("field too long"); return this.bytes(n); }
}
const wVaruint = (n) => { const out = []; for (;;) { const b = n % 128; n = Math.floor(n / 128); if (n) out.push(b | 0x80); else { out.push(b); return Uint8Array.from(out); } } };
const wVarbytes = (b) => cat(wVaruint(b.length), b);
export function otsApply(op, arg, msg) {
  if (op === 0x08) return sha256(msg);
  if (op === 0xf0) return cat(msg, arg);
  if (op === 0xf1) return cat(arg, msg);
  throw new Error("unsupported operation 0x" + op.toString(16));
}
export const otsNew = (msg) => ({ msg, att: [], ops: new Map() });
function readAttestation(r) {
  const tag = r.bytes(8), payload = r.varbytes();
  if (same(tag, OTS_PENDING)) { const uri = new OtsReader(payload).varbytes(1000); if (!uri.every((c) => c > 0x20 && c < 0x7f)) throw new Error("calendar address is not plain ASCII"); }
  else if (same(tag, OTS_BITCOIN)) new OtsReader(payload).varuint();
  return [tag, payload];
}
export function otsRead(r, msg, depth = 0) {
  if (depth > 256) throw new Error("proof nested too deep");
  const node = otsNew(msg);
  const one = (tag) => {
    if (tag === 0x00) { node.att.push(readAttestation(r)); return; }
    let arg;
    if (tag === 0x08) arg = new Uint8Array(0);
    else if (tag === 0xf0 || tag === 0xf1) arg = r.varbytes(4096);
    else throw new Error("unsupported operation 0x" + tag.toString(16));
    const child = otsRead(r, otsApply(tag, arg, msg), depth + 1);
    const k = keyOf(tag, arg);
    if (node.ops.has(k)) otsMerge(node.ops.get(k).node, child); else node.ops.set(k, { op: tag, arg, node: child });
  };
  let tag = r.byte();
  while (tag === 0xff) { one(r.byte()); tag = r.byte(); }
  one(tag);
  return node;
}
export function otsMerge(a, b) {
  if (!same(a.msg, b.msg)) throw new Error("cannot merge proofs of different messages");
  for (const att of b.att) if (!a.att.some((x) => same(x[0], att[0]) && same(x[1], att[1]))) a.att.push(att);
  for (const [k, e] of b.ops) { if (a.ops.has(k)) otsMerge(a.ops.get(k).node, e.node); else a.ops.set(k, e); }
  return a;
}
const attCmp = (x, y) => bcmp(x[0], y[0]) || bcmp(x[1], y[1]);
const opsSorted = (node) => [...node.ops.values()].sort((x, y) => (x.op - y.op) || bcmp(x.arg, y.arg));
const wAtt = (att) => cat(Uint8Array.of(0), att[0], wVarbytes(att[1]));
const wOp = (e) => cat(Uint8Array.of(e.op), e.op === 0x08 ? new Uint8Array(0) : wVarbytes(e.arg), otsWrite(e.node));
export function otsWrite(node) {
  const atts = [...node.att].sort(attCmp), ops = opsSorted(node);
  if (!atts.length && !ops.length) throw new Error("a node with nothing in it");
  const parts = [];
  for (const att of atts.slice(0, -1)) parts.push(Uint8Array.of(0xff), wAtt(att));
  if (!ops.length) { parts.push(wAtt(atts[atts.length - 1])); return cat(...parts); }
  if (atts.length) parts.push(Uint8Array.of(0xff), wAtt(atts[atts.length - 1]));
  for (const e of ops.slice(0, -1)) parts.push(Uint8Array.of(0xff), wOp(e));
  parts.push(wOp(ops[ops.length - 1]));
  return cat(...parts);
}
export function otsParseFile(data) {
  const r = new OtsReader(data);
  if (!same(r.bytes(OTS_MAGIC.length), OTS_MAGIC)) throw new Error("not an OpenTimestamps proof");
  if (r.varuint() !== 1) throw new Error("unknown proof version");
  if (r.byte() !== 0x08) throw new Error("the proof is not for a SHA-256 digest");
  const digest = r.bytes(32), node = otsRead(r, digest);
  if (r.pos !== data.length) throw new Error("bytes after the end of the proof");
  return [digest, node];
}
export const otsFile = (digest, node) => cat(OTS_MAGIC, wVaruint(1), Uint8Array.of(0x08), digest, otsWrite(node));
// Every attestation with the message it attests: ["pending", uri, msg] or ["bitcoin", height, msg], in the order of the bytes.
export function otsWalk(node) {
  const out = [];
  for (const [tag, payload] of [...node.att].sort(attCmp)) {
    if (same(tag, OTS_PENDING)) out.push(["pending", new TextDecoder().decode(new OtsReader(payload).varbytes(1000)), node.msg]);
    else if (same(tag, OTS_BITCOIN)) out.push(["bitcoin", new OtsReader(payload).varuint(), node.msg]);
  }
  for (const e of opsSorted(node)) out.push(...otsWalk(e.node));
  return out;
}
export function otsCalendarOk(uri) {
  if (!uri.startsWith("https://")) return false;
  const host = uri.slice(8).split("/")[0];
  return OTS_HOSTS.some((h) => host === h || host.endsWith(h));
}
// Asks the calendar of each pending attestation for the rest of its path to Bitcoin and merges what comes back.
// getBytes(url) resolves to the body (Uint8Array), or null when there is nothing yet. Resolves to the calendars that answered.
const findMsg = (node, msg) => { if (same(node.msg, msg)) return node; for (const e of opsSorted(node)) { const hit = findMsg(e.node, msg); if (hit) return hit; } return null; };
export async function otsUpgrade(node, getBytes) {
  const answered = [];
  for (const [kind, uri, msg] of otsWalk(node)) {
    if (kind !== "pending" || !otsCalendarOk(uri)) continue;
    const data = await getBytes(uri.replace(/\/+$/, "") + "/timestamp/" + hex(msg));
    if (!data) continue;
    const r = new OtsReader(data), sub = otsRead(r, msg);
    if (r.pos !== data.length) throw new Error("bytes after the end of a calendar's answer");
    otsMerge(findMsg(node, msg), sub);
    answered.push(uri);
  }
  return answered;
}
// A calendar's answer to POST /digest, read and checked: it must lead from the digest to a pending attestation of a calendar.
export function otsCalendarAnswer(bytes, digest) {
  const r = new OtsReader(bytes), node = otsRead(r, digest);
  if (r.pos !== bytes.length) throw new Error("bytes after the end of the answer");
  if (!otsWalk(node).some(([kind, uri]) => kind === "pending" && otsCalendarOk(uri))) throw new Error("no calendar attestation in the answer");
  return node;
}

// Ed25519 over the canonical bytes, as in the council records. seed: 32 bytes.
const PKCS8 = unhex("302e020100300506032b657004220420");
export async function sign(seed, publicKey, payload) {
  const key = await crypto.subtle.importKey("pkcs8", cat(PKCS8, seed), { name: "Ed25519" }, false, ["sign"]);
  const value = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, key, canonical(payload)));
  return { alg: "Ed25519", kid: "ed25519:" + hex(sha256(publicKey)).slice(0, 16), public_key: b64(publicKey), value: b64(value) };
}
export async function checkSig(payload, sig, publicB64) {
  try {
    if (sig.alg !== "Ed25519") return [false, "alg is not Ed25519"];
    if (publicB64 && sig.public_key !== publicB64) return [false, "signed by a key that is not the log's key"];
    const pub = unb64(sig.public_key);
    if (sig.kid !== "ed25519:" + hex(sha256(pub)).slice(0, 16)) return [false, "kid does not match the public key"];
    const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
    return (await crypto.subtle.verify({ name: "Ed25519" }, key, unb64(sig.value), canonical(payload))) ? [true, "ok"] : [false, "signature does not verify"];
  } catch (e) { return [false, "malformed signature: " + String(e.message || e).slice(0, 100)]; }
}
export const receiptPayload = (r) => ({ log: r.log, index: r.index, body: r.body, leaf_hash: r.leaf_hash });
export const headPayload = (h) => ({ log: h.log, size: h.size, root: h.root, issued_at: h.issued_at });

// Checks a receipt on its own: its signature, its leaf, and that the leaf is in the signed head the receipt carries; with
// the request and the answer, also that they are the ones it committed to, and that the answer is what the measurement's
// specification gives for the request (js/measure.js, or the function measure). An entry made since 0.23.0 also commits
// to the answer under a second salt, publish_salt, which is the only salt its publication shows (LOG.md, sections 2 and
// 9); with the answer, that commitment is checked last. key: the log's public key (base64) to insist on. Returns
// [name, ok, why] for each check, in the order of python/yoriai_log.py check_receipt.
const HASH = /^[0-9a-f]{64}$/;
const SALT = /^[0-9a-f]{32}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// An entry with publish_commitment comes with its publish_salt; an entry without one, with none.
const publishSaltOk = (entry, doc) => (has(entry, "publish_commitment")
  ? typeof entry.publish_commitment === "string" && HASH.test(entry.publish_commitment) && typeof doc.publish_salt === "string" && SALT.test(doc.publish_salt)
  : !has(doc, "publish_salt"));
// attestors and enclaves: the attestor addresses and the enclave entries (with root_pem) the checker pins, for the witness
// report of a request with witnesses (LOG.md section 5, check 10).
// witnesses: the witnesses the checker pins ([{name, vkey}], log/witnesses.json); with them, a receipt that carries a
// cosigned checkpoint (receipt.witnessed, LOG.md section 11) is also checked against them, last (check 12). logVkey defaults to
// the vkey of key (or of the key the head names) under the origin yoriai-ai.com/log.
export async function checkReceipt(rec, { key = null, request = null, answer = null, measure = referenceMeasure, attestors = null, enclaves = [], witnesses = null, logVkey = null } = {}) {
  const out = [];
  const add = (name, ok, why) => out.push([name, !!ok, why || (ok ? "ok" : "differs")]);
  const r = isObj(rec) ? rec : {}, body = isObj(r.body) ? r.body : {}, inc = isObj(r.inclusion) ? r.inclusion : {}, h = isObj(inc.head) ? inc.head : {};
  add("format", r.log === LOG && body.log === LOG && h.log === LOG && Number.isSafeInteger(r.index) && r.index >= 0
    && Number.isSafeInteger(inc.size) && inc.size === h.size && r.index < inc.size && HASH.test(r.leaf_hash || "") && HASH.test(h.root || "")
    && Array.isArray(inc.path) && inc.path.every((x) => HASH.test(x)) && typeof r.salt === "string" && SALT.test(r.salt) && publishSaltOk(body, r), null);
  add("receipt signature", ...(await checkSig(receiptPayload(r), isObj(r.sig) ? r.sig : {}, key)));
  let lh = null;
  try { lh = hex(leafHash(r.body)); } catch (e) { /* not canonical */ }
  add("leaf hash", lh !== null && lh === r.leaf_hash);
  add("head signature", ...(await checkSig(headPayload(h), isObj(h.sig) ? h.sig : {}, key)));
  let inOk = false;
  try { inOk = HASH.test(r.leaf_hash) && HASH.test(h.root) && inc.path.every((x) => HASH.test(x)) && Number.isSafeInteger(r.index) && Number.isSafeInteger(inc.size)
    && verifyInclusion(r.index, inc.size, unhex(r.leaf_hash), inc.path.map(unhex), unhex(h.root)); } catch (e) { /* malformed */ }
  add("inclusion", inOk);
  const committed = (obj, want) => { try { return commitment(r.salt, obj()) === want; } catch (e) { return false; } };
  if (request !== null) add("input commitment", committed(() => normalizedInput(request), body.input_commitment));
  if (answer !== null) add("output commitment", committed(() => outputForCommitment(answer), body.output_commitment));
  if (isObj(r.anchor)) {
    let good = false;
    try {
      const [d, n] = otsParseFile(unb64(r.anchor.ots));
      good = hex(d) === r.anchor.digest && hex(d) === hex(anchorDigest(h)) && otsWalk(n).some((x) => x[0] === "pending" || x[0] === "bitcoin");
    } catch (e) { /* malformed */ }
    add("anchor", good);
  }
  if (request !== null && answer !== null) {
    let same = false;
    try { same = hex(canonical(measured(measure(request)))) === hex(canonical(measured(answer))); } catch (e) { /* not canonical */ }
    add("answer recomputed", same);
    if (isObj(request.witnesses) && Array.isArray(attestors)) {
      let again = false;
      try { again = hex(canonical(witnessReport(request.witnesses, request.votes, attestors, null, Array.isArray(enclaves) ? enclaves : []))) === hex(canonical(answer.witness)); } catch (e) { /* not canonical */ }
      add("witness recomputed", again);
    }
  }
  if (answer !== null && has(body, "publish_commitment")) {
    let pc = false;
    try { pc = commitment(r.publish_salt, outputForCommitment(answer)) === body.publish_commitment; } catch (e) { /* not canonical */ }
    add("publish commitment", pc);
  }
  if (has(r, "witnessed") && Array.isArray(witnesses)) {
    let lv = logVkey;
    try { if (!lv) lv = vkeyOf(ORIGIN, unb64(key || (isObj(h.sig) ? h.sig.public_key : ""))); } catch (e) { lv = null; }
    const w = await checkWitnessed(h, r.witnessed, { logVkey: lv, witnesses });
    add("witnessed", w.status !== "failed", w.status === "pending" ? "pending: " + w.why : w.why);
  }
  return out;
}

// Checks a published answer (LOG.md, section 9) against the log: pub is GET /log/published/<index>, proof is
// GET /log/proof/<index>. It shows that the entry is the one at that index in a signed head, and that the answer and the
// salt shown are the ones the entry committed to: publish_salt and publish_commitment for an entry made since 0.23.0 (its
// salt is never shown), salt and output_commitment for an older one. key: the log's public key (base64) to insist on.
// Returns [name, ok, why] for each check, in the order of python/yoriai_log.py check_publication.
export async function checkPublication(pub, proof, { key = null } = {}) {
  const out = [];
  const add = (name, ok, why) => out.push([name, !!ok, why || (ok ? "ok" : "differs")]);
  const p = isObj(pub) ? pub : {}, e = isObj(p.entry) ? p.entry : {}, q = isObj(proof) ? proof : {}, h = isObj(q.head) ? q.head : {};
  add("format", p.log === LOG && e.log === LOG && q.log === LOG && h.log === LOG && Number.isSafeInteger(p.index) && p.index >= 0
    && Number.isSafeInteger(q.index) && q.index === p.index && Number.isSafeInteger(q.size) && q.size === h.size && p.index < q.size
    && HASH.test(p.leaf_hash || "") && HASH.test(h.root || "") && Array.isArray(q.path) && q.path.every((x) => HASH.test(x))
    && (has(e, "publish_commitment") ? publishSaltOk(e, p) && !has(p, "salt") : typeof p.salt === "string" && SALT.test(p.salt) && !has(p, "publish_salt"))
    && isObj(p.answer), null);
  let lh = null;
  try { if (isObj(p.entry)) lh = hex(leafHash(p.entry)); } catch (err) { /* not canonical */ }
  add("leaf hash", lh !== null && lh === p.leaf_hash);
  add("head signature", ...(await checkSig(headPayload(h), isObj(h.sig) ? h.sig : {}, key)));
  let inOk = false;
  try { inOk = HASH.test(p.leaf_hash) && HASH.test(h.root) && q.path.every((x) => HASH.test(x)) && Number.isSafeInteger(p.index) && p.index >= 0 && Number.isSafeInteger(q.size)
    && verifyInclusion(p.index, q.size, unhex(p.leaf_hash), q.path.map(unhex), unhex(h.root)); } catch (err) { /* malformed */ }
  add("inclusion", inOk);
  const fresh = has(e, "publish_commitment");
  let oc = false;
  try {
    oc = isObj(p.answer) && (fresh ? commitment(p.publish_salt, outputForCommitment(p.answer)) === e.publish_commitment
      : commitment(p.salt, outputForCommitment(p.answer)) === e.output_commitment);
  } catch (err) { /* not canonical */ }
  add(fresh ? "publish commitment" : "output commitment", oc);
  return out;
}

// What a head's anchor in Bitcoin commits to: SHA-256 of the canonical bytes of the head's payload.
export const anchorDigest = (head) => sha256(canonical(headPayload(head)));

// Checkpoints and witness cosignatures (LOG.md, section 11). The log also signs its heads as C2SP checkpoints, with the same
// Ed25519 key, so that witnesses who follow the C2SP protocols can cosign them: c2sp.org/tlog-checkpoint@v1.1.0 (origin,
// size and root, no extension lines), c2sp.org/signed-note@v1.1.0 (key type 0x01), c2sp.org/tlog-cosignature@v1.1.0 (Ed25519
// checkpoint cosignatures, key type 0x04) and c2sp.org/tlog-witness (add-checkpoint, the same request from v0.1.0 to v1.1.0).
// A checkpoint's text starts with the origin line; the JSON payloads this key signs start with "{", so a signature of one
// kind can never be read as one of the other. Only Ed25519 cosignatures are read here; other signature lines are ignored.
export const ORIGIN = "yoriai-ai.com/log";
const NOTE_DASH = "\u2014"; // the first character of a signed-note signature line, U+2014
const B64RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
function unb64Strict(s) {
  if (typeof s !== "string" || !B64RE.test(s)) throw new Error("not base64");
  const b = unb64(s);
  if (b64(b) !== s) throw new Error("base64 not in its canonical form");
  return b;
}
const SIZE_RE = /^(0|[1-9][0-9]{0,15})$/;
// a key or cosigner name: 1 to 255 bytes, no space (Unicode's White_Space), no "+" and no control character
const NAME_BAD = /[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff+]/;
const nameOk = (n) => typeof n === "string" && n.length > 0 && enc.encode(n).length <= 255 && !NAME_BAD.test(n);
export const noteKeyId = (name, type, pub) => sha256(cat(enc.encode(name), Uint8Array.of(0x0a, type), pub)).slice(0, 4);
// The verifier key (vkey) of signed-note: <name>+<key id in hex>+<base64 of the type byte and the public key>.
export const vkeyOf = (name, pub, type = 0x01) => `${name}+${hex(noteKeyId(name, type, pub))}+${b64(cat(Uint8Array.of(type), pub))}`;
export function parseVkey(v) {
  const m = typeof v === "string" ? v.match(/^([^+]+)\+([0-9a-f]{8})\+([A-Za-z0-9+/=]+)$/) : null;
  if (!m || !nameOk(m[1])) throw new Error("not a vkey");
  const raw = unb64Strict(m[3]);
  if (raw.length !== 33 || (raw[0] !== 0x01 && raw[0] !== 0x04)) throw new Error("only Ed25519 keys are read here (type 0x01 for a log, 0x04 for a witness)");
  const pub = raw.slice(1);
  if (hex(noteKeyId(m[1], raw[0], pub)) !== m[2]) throw new Error("the key id does not match the key");
  return { name: m[1], type: raw[0], id: m[2], pub };
}
export const checkpointText = (origin, size, root) => `${origin}\n${size}\n${b64(root)}\n`;
export function parseCheckpoint(text) {
  if (typeof text !== "string" || !text.endsWith("\n")) throw new Error("a checkpoint ends with a newline");
  const lines = text.slice(0, -1).split("\n");
  if (lines.length < 3) throw new Error("a checkpoint has an origin, a size and a root");
  const [origin, size, root, ...ext] = lines;
  if (!origin) throw new Error("empty origin line");
  if (!SIZE_RE.test(size) || !Number.isSafeInteger(Number(size))) throw new Error("the size line is not a whole number");
  const r = unb64Strict(root);
  if (r.length !== 32) throw new Error("the root is not 32 bytes");
  if (ext.some((x) => x === "")) throw new Error("an empty extension line");
  return { origin, size: Number(size), root: r, ext };
}
// A signed note: the text, a blank line, then one or more signature lines "<U+2014> <name> <base64(key id || signature)>".
export function parseNote(note) {
  if (typeof note !== "string" || note.length > 1048576) throw new Error("not a note");
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(note) || /[\uD800-\uDFFF]/.test(note.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ""))) throw new Error("a control character in the note");
  const i = note.lastIndexOf("\n\n");
  if (i < 0 || !note.endsWith("\n")) throw new Error("no signature block");
  const text = note.slice(0, i + 1), lines = note.slice(i + 2, -1).split("\n");
  if (lines.length > 100) throw new Error("too many signatures");
  const sigs = lines.map((line) => {
    const m = line.match(/^\u2014 ([^ ]+) ([A-Za-z0-9+/=]+)$/);
    if (!m || !nameOk(m[1])) throw new Error("a malformed signature line");
    const raw = unb64Strict(m[2]);
    if (raw.length < 5) throw new Error("a signature line too short");
    return { name: m[1], id: hex(raw.slice(0, 4)), sig: raw.slice(4), line: line + "\n" };
  });
  return { text, sigs };
}
async function edSign(seed, msg) {
  const key = await crypto.subtle.importKey("pkcs8", cat(PKCS8, seed), { name: "Ed25519" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, key, msg));
}
async function edVerify(pub, msg, sig) {
  try {
    const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, sig, msg);
  } catch (e) { return false; }
}
// The log's checkpoint of size and root, as a signed note under its key (seed and public key, 32 bytes each).
export async function signCheckpoint(seed, pub, origin, size, root) {
  const text = checkpointText(origin, size, root);
  const sig = await edSign(seed, enc.encode(text));
  return `${text}\n${NOTE_DASH} ${origin} ${b64(cat(noteKeyId(origin, 0x01, pub), sig))}\n`;
}
export const cosignedMessage = (time, text) => enc.encode(`cosignature/v1\ntime ${time}\n${text}`);
const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
// What a witness gives back for a checkpoint: one cosignature line (used by the tests and the vectors, with test keys).
export async function cosignLine(seed, pub, name, text, time) {
  const sig = await edSign(seed, cosignedMessage(time, text));
  return `${NOTE_DASH} ${name} ${b64(cat(noteKeyId(name, 0x04, pub), u64(time), sig))}\n`;
}
// Checks a checkpoint note: its origin, the log's signature under logVkey, and the cosignature of every pinned witness
// (witnesses: [{name, vkey}]) that signed it. A line that names a pinned witness and its key id but does not verify fails
// the whole note, as signed-note asks; lines of other keys are ignored. Returns { ok, why, origin, size, root, text,
// cosigners: [{name, time}], ignored }.
export async function checkCheckpoint(note, { logVkey, witnesses = [], origin = ORIGIN } = {}) {
  const fail = (why) => ({ ok: false, why, cosigners: [] });
  let n, cp, lk;
  try { n = parseNote(note); cp = parseCheckpoint(n.text); } catch (e) { return fail("malformed checkpoint: " + String(e.message || e)); }
  if (cp.origin !== origin) return fail(`the origin is ${JSON.stringify(cp.origin.slice(0, 80))}, not ${origin}`);
  try { lk = parseVkey(logVkey); } catch (e) { return fail("the log's vkey: " + String(e.message || e)); }
  if (lk.type !== 0x01 || lk.name !== origin) return fail("the log's vkey is not an Ed25519 key named " + origin);
  const textBytes = enc.encode(n.text);
  const mine = n.sigs.filter((s) => s.name === lk.name && s.id === lk.id);
  if (!mine.length) return fail("no signature of the log's key");
  for (const s of mine) if (s.sig.length !== 64 || !(await edVerify(lk.pub, textBytes, s.sig))) return fail("the log's signature does not verify");
  const cosigners = [];
  let used = mine.length;
  for (const w of Array.isArray(witnesses) ? witnesses : []) {
    let wk;
    try { wk = parseVkey(w.vkey); } catch (e) { return fail(`the pinned vkey of ${String(w.name).slice(0, 80)}: ${String(e.message || e)}`); }
    if (wk.type !== 0x04 || wk.name !== w.name) return fail(`the pinned vkey of ${String(w.name).slice(0, 80)} is not an Ed25519 cosignature key of that name`);
    const lines = n.sigs.filter((s) => s.name === wk.name && s.id === wk.id);
    let last = null;
    for (const s of lines) {
      if (s.sig.length !== 72) return fail(`the cosignature of ${wk.name} is not 8 + 64 bytes`);
      const time = Number(new DataView(s.sig.buffer, s.sig.byteOffset, 8).getBigUint64(0));
      if (!Number.isSafeInteger(time) || !(await edVerify(wk.pub, cosignedMessage(time, n.text), s.sig.slice(8)))) return fail(`the cosignature of ${wk.name} does not verify`);
      last = last === null ? time : Math.max(last, time);
    }
    used += lines.length;
    if (last !== null) cosigners.push({ name: wk.name, time: last });
  }
  return { ok: true, why: "ok", origin: cp.origin, size: cp.size, root: cp.root, text: n.text, cosigners, ignored: n.sigs.length - used };
}
// Two checkpoints of the same origin and size with different roots, both signed by the log: a split view, shown by the log itself.
export async function splitView(noteA, noteB, { logVkey, origin = ORIGIN } = {}) {
  const a = await checkCheckpoint(noteA, { logVkey, origin }), b = await checkCheckpoint(noteB, { logVkey, origin });
  return a.ok && b.ok && a.size === b.size && hex(a.root) !== hex(b.root);
}
// The "witnessed" check of a receipt's head (LOG.md, section 11): head is { size, root } from the receipt; witnessed is
// { checkpoint, consistency: { first, second, proof } } as GET /log/checkpoint and GET /log/consistency give them, or null.
// status: "witnessed" (a checkpoint of at least the head's size, signed by the log, cosigned by at least minCosigners pinned
// witnesses, and a consistency proof from the head to it), "pending" (no such checkpoint yet; not a failure), or "failed".
export async function checkWitnessed(head, witnessed, { logVkey, witnesses = [], origin = ORIGIN, minCosigners = 1 } = {}) {
  const out = (status, why, extra = {}) => ({ status, why, cosigners: [], count: 0, ...extra });
  if (!isObj(head) || !Number.isSafeInteger(head.size) || !HASH.test(head.root || "")) return out("failed", "the receipt carries no head");
  if (!isObj(witnessed) || typeof witnessed.checkpoint !== "string") return out("pending", "no cosigned checkpoint yet");
  const c = await checkCheckpoint(witnessed.checkpoint, { logVkey, witnesses, origin });
  if (!c.ok) return out("failed", c.why);
  if (c.size < head.size) return out("pending", `the newest cosigned checkpoint is of size ${c.size}, older than the receipt's head (${head.size})`);
  const q = isObj(witnessed.consistency) ? witnessed.consistency : {};
  let cons = false;
  try {
    cons = q.first === head.size && q.second === c.size && Array.isArray(q.proof) && q.proof.length <= 64 && q.proof.every((x) => HASH.test(x))
      && verifyConsistency(head.size, c.size, unhex(head.root), c.root, q.proof.map(unhex));
  } catch (e) { /* malformed */ }
  if (!cons) return out("failed", `the checkpoint of size ${c.size} is not consistent with the receipt's head of size ${head.size}`, { size: c.size });
  const names = c.cosigners.map((x) => x.name);
  if (names.length < minCosigners) return out("pending", `the checkpoint of size ${c.size} has ${names.length} cosignature${names.length === 1 ? "" : "s"} of a pinned witness; ${minCosigners} needed`, { size: c.size });
  return { status: "witnessed", why: `cosigned by ${names.length} pinned witness${names.length === 1 ? "" : "es"} (${names.join(", ")}) at size ${c.size}`, size: c.size, cosigners: c.cosigners, count: names.length };
}
