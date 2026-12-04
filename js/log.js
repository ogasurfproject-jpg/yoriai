// YORIAI measurement log (yoriai-log-v1): canonical bytes, commitments, leaf hashes, the Merkle tree of RFC 9162 with its
// inclusion and consistency proofs, and Ed25519 signatures. Python: python/yoriai_log.py. Apache-2.0, Yakumo Co., Ltd.
import { sha256, cpCmp } from "./measure.js";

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
  for (const key of ["options", "abstain_labels", "seed", "gold"]) if (args[key] !== undefined && args[key] !== null) out[key] = args[key];
  if (args.reference !== undefined && args.reference !== null) {
    out.reference = {};
    for (const [q, row] of Object.entries(args.reference)) { out.reference[q] = {}; for (const [lb, c] of Object.entries(row)) out.reference[q][lb] = Math.trunc(c); }
  }
  return out;
}
export const commitment = (saltHex, obj) => hex(sha256(cat(unhex(saltHex), canonical(obj))));
export const outputForCommitment = (out) => Object.fromEntries(Object.entries(out).filter(([k]) => k !== "tool" && k !== "receipt"));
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
// the request and the answer, also that they are the ones it committed to. key: the log's public key (base64) to insist on.
// Returns [name, ok, why] for each check, in the order of python/yoriai_log.py check_receipt.
const HASH = /^[0-9a-f]{64}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
export async function checkReceipt(rec, { key = null, request = null, answer = null } = {}) {
  const out = [];
  const add = (name, ok, why) => out.push([name, !!ok, why || (ok ? "ok" : "differs")]);
  const r = isObj(rec) ? rec : {}, body = isObj(r.body) ? r.body : {}, inc = isObj(r.inclusion) ? r.inclusion : {}, h = isObj(inc.head) ? inc.head : {};
  add("format", r.log === LOG && body.log === LOG && h.log === LOG && Number.isSafeInteger(r.index) && r.index >= 0
    && Number.isSafeInteger(inc.size) && inc.size === h.size && r.index < inc.size && HASH.test(r.leaf_hash || "") && HASH.test(h.root || "")
    && Array.isArray(inc.path) && inc.path.every((x) => HASH.test(x)) && /^[0-9a-f]{32}$/.test(r.salt || ""), null);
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
  return out;
}
