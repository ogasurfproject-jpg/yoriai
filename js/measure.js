// YORIAI measure, yoriai-measure-v2. Reproduces yoriai_mcp.measure (Python) digit for digit.
// Sums run left to right, the shuffle baseline uses SHA-256 in counter mode, and numbers are
// rounded to 3 decimals exactly like Python "%.3f" (round half to even on the exact binary value).
// No dependencies. Works in Cloudflare Workers, Node 18+ and browsers.

export const VERSION = "0.16.0";
export const MEASURE_V2 = "yoriai-measure-v2";
export const ABSTAIN_WORDS = new Set(["", "abstain", "unknown", "判断できない", "棄権", "わからない", "分からない", "n/a", "none"]);
// Trimming (section 1): every character that Python's str.strip() or JavaScript's String.prototype.trim() removes,
// so that both languages trim the same ones.
const TRIM_RE = /^[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$/g;
// The text the abstain test compares (section 1): trimmed, then lower-cased.
export const norm = (s) => String(s).replace(TRIM_RE, "").toLowerCase();
// The checks of section 1 on seed, options and abstain_labels, made after the checks on votes.
export function inputError(args, seed = true) {
  if (seed && args.seed !== undefined && args.seed !== null && typeof args.seed !== "string") return "seed must be a string";
  for (const key of ["options", "abstain_labels"]) {
    const x = args[key];
    if (x !== undefined && x !== null && !(Array.isArray(x) && x.every((o) => typeof o === "string"))) return key + " must be a list of strings";
  }
  return null;
}
// abstain_labels, trimmed and lower-cased, when it holds at least one entry; else the default words.
export const abstainSet = (args) => { const al = (args.abstain_labels || []).map(norm); return al.length ? new Set(al) : ABSTAIN_WORDS; };
const DRAWS = 2000;

// ---- SHA-256 (synchronous, so the baseline loop stays simple) ----
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);

export function sha256(bytes) {
  const l = bytes.length;
  const n = ((l + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(n);
  m.set(bytes);
  m[l] = 0x80;
  const bits = l * 8;
  const dv = new DataView(m.buffer);
  dv.setUint32(n - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(n - 4, bits >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [A, B, C, D, E, F, G, H] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
      const ch = (E & F) ^ (~E & G);
      const t1 = (H + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
      const mj = (A & B) ^ (A & C) ^ (B & C);
      const t2 = (S0 + mj) >>> 0;
      H = G; G = F; F = E; E = (D + t1) >>> 0; D = C; C = B; B = A; A = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + A) >>> 0; h[1] = (h[1] + B) >>> 0; h[2] = (h[2] + C) >>> 0; h[3] = (h[3] + D) >>> 0;
    h[4] = (h[4] + E) >>> 0; h[5] = (h[5] + F) >>> 0; h[6] = (h[6] + G) >>> 0; h[7] = (h[7] + H) >>> 0;
  }
  const out = new Uint8Array(32);
  const od = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) od.setUint32(i * 4, h[i]);
  return out;
}

const enc = new TextEncoder();
export const sha256hex = (s) => Array.from(sha256(enc.encode(s)), (b) => b.toString(16).padStart(2, "0")).join("");

// ---- Python-compatible helpers ----
export function cpCmp(a, b) { // Python string order (code points), not UTF-16 units
  const x = Array.from(a), y = Array.from(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = x[i].codePointAt(0) - y[i].codePointAt(0);
    if (d) return d < 0 ? -1 : 1;
  }
  return x.length - y.length < 0 ? -1 : x.length > y.length ? 1 : 0;
}

export function fmt(x) { // Python "%.3f": exact value of the double, ties to even
  if (!Number.isFinite(x)) return String(x);
  const neg = x < 0 || Object.is(x, -0);
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, Math.abs(x));
  const bitsv = dv.getBigUint64(0);
  const expBits = Number((bitsv >> 52n) & 0x7ffn);
  let mant = bitsv & 0xfffffffffffffn;
  let e;
  if (expBits === 0) { e = -1074; } else { mant |= 0x10000000000000n; e = expBits - 1075; }
  let q;
  const scaled = mant * 1000n;
  if (e >= 0) { q = scaled << BigInt(e); } else {
    const sh = BigInt(-e);
    q = scaled >> sh;
    const rem = scaled - (q << sh);
    const half = 1n << (sh - 1n);
    if (rem > half || (rem === half && (q & 1n) === 1n)) q += 1n;
  }
  const ip = q / 1000n, fp = q % 1000n;
  return (neg && q !== 0n ? "-" : neg ? "-" : "") + ip.toString() + "." + fp.toString().padStart(3, "0");
}

function lsum(xs) { let t = 0.0; for (const x of xs) t = t + x; return t; }

const W = new Uint32Array(64);
function compress(h, buf, off) { // one 64-byte block of buf (Uint8Array) at off into state h (Uint32Array 8)
  for (let i = 0; i < 16; i++) { const o = off + i * 4; W[i] = ((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]) >>> 0; }
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15], b = W[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
  }
  let A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
    const t1 = (H + S1 + ((E & F) ^ (~E & G)) + K[i] + W[i]) >>> 0;
    const S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
    const t2 = (S0 + ((A & B) ^ (A & C) ^ (B & C))) >>> 0;
    H = G; G = F; F = E; E = (D + t1) >>> 0; D = C; C = B; B = A; A = (t1 + t2) >>> 0;
  }
  h[0] = (h[0] + A) >>> 0; h[1] = (h[1] + B) >>> 0; h[2] = (h[2] + C) >>> 0; h[3] = (h[3] + D) >>> 0;
  h[4] = (h[4] + E) >>> 0; h[5] = (h[5] + F) >>> 0; h[6] = (h[6] + G) >>> 0; h[7] = (h[7] + H) >>> 0;
}
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

class CtrRng { // uint32 words of SHA-256(seed || 8-byte big-endian counter); the seed's full blocks are hashed once
  constructor(seedText) {
    const seed = enc.encode(seedText);
    const full = Math.floor(seed.length / 64) * 64;
    this.mid = new Uint32Array(IV);
    for (let o = 0; o < full; o += 64) compress(this.mid, seed, o);
    const rest = seed.length - full;
    const tailLen = rest + 8 + 1 + 8 <= 64 ? 64 : 128;
    this.tail = new Uint8Array(tailLen);
    this.tail.set(seed.subarray(full));
    this.ctrAt = rest;
    this.tail[rest + 8] = 0x80;
    const bits = (seed.length + 8) * 8;
    const tv = new DataView(this.tail.buffer);
    tv.setUint32(tailLen - 8, Math.floor(bits / 0x100000000));
    tv.setUint32(tailLen - 4, bits >>> 0);
    this.tv = tv;
    this.h = new Uint32Array(8);
    this.ctr = 0;
    this.pos = 8;
  }
  u32() {
    if (this.pos >= 8) {
      this.tv.setUint32(this.ctrAt, Math.floor(this.ctr / 0x100000000));
      this.tv.setUint32(this.ctrAt + 4, this.ctr >>> 0);
      this.h.set(this.mid);
      for (let o = 0; o < this.tail.length; o += 64) compress(this.h, this.tail, o);
      this.ctr += 1;
      this.pos = 0;
    }
    return this.h[this.pos++];
  }
  below(n) {
    const k = Math.max(1, n - 1 === 0 ? 0 : 32 - Math.clz32(n - 1));
    for (;;) { const r = this.u32() >>> (32 - k); if (r < n) return r; }
  }
}

function shuffle(rng, v) {
  v = v.slice();
  for (let i = v.length - 1; i > 0; i--) { const j = rng.below(i + 1); const t = v[i]; v[i] = v[j]; v[j] = t; }
  return v;
}

function voteVector(row, items, real, abst) {
  const k = real.length, vec = new Float64Array(items.length * k);
  const hit = 1.0 - 1.0 / k, miss = -1.0 / k;
  let p = 0;
  for (const i of items) {
    const v = row[i];
    if (abst.has(v) || k < 2) { p += k; continue; }
    for (let o = 0; o < k; o++) vec[p++] = real[o] === v ? hit : miss;
  }
  return vec;
}

function effectiveVoters(vectors) {
  const vs = [];
  for (const v of vectors) { for (let t = 0; t < v.length; t++) if (v[t] !== 0) { vs.push(v); break; } }
  const n = vs.length;
  if (n === 0) return 0.0;
  const d = n ? vs[0].length : 0;
  const norms = new Float64Array(n);
  for (let i = 0; i < n; i++) { const v = vs[i]; let t = 0.0; for (let x = 0; x < d; x++) t = t + v[x] * v[x]; norms[i] = Math.sqrt(t); }
  let tot = 0.0;
  for (let i = 0; i < n; i++) {
    const a = vs[i];
    for (let j = 0; j < n; j++) {
      const b = vs[j];
      let dot = 0.0;
      for (let x = 0; x < d; x++) dot = dot + a[x] * b[x];
      const c = dot / (norms[i] * norms[j]);
      tot = tot + c * c;
    }
  }
  return (n * n) / tot;
}

// Section 5a: each question keeps its own answers; which voter gave which of them is dealt out at random.
// The random stream is seeded with the seed text followed by "|item".
function itemBaseline(rows, items, real, abst, seed) {
  const rng = new CtrRng(seed + "|item");
  const n = rows.length;
  const vals = [];
  for (let d = 0; d < DRAWS; d++) {
    const cols = items.map((i) => shuffle(rng, rows.map((r) => r[i])));
    const dealt = [];
    for (let k = 0; k < n; k++) { const o = {}; items.forEach((i, t) => { o[i] = cols[t][k]; }); dealt.push(o); }
    vals.push(effectiveVoters(dealt.map((r) => voteVector(r, items, real, abst))));
  }
  vals.sort((a, b) => a - b);
  return { mean: fmt(lsum(vals) / DRAWS), p2_5: fmt(vals[Math.trunc(0.025 * DRAWS)]), p97_5: fmt(vals[Math.trunc(0.975 * DRAWS) - 1]), draws: DRAWS };
}

// Section 5b: each pair of voters is compared only on the questions both answered.
function effectiveVotersAnswered(rows, items, real, abst) {
  const k = real.length;
  const hit = 1.0 - 1.0 / k, miss = -1.0 / k;
  const kept = [];
  for (const r of rows) {
    const blocks = items.map((i) => (abst.has(r[i]) || k < 2) ? null : real.map((o) => (o === r[i] ? hit : miss)));
    if (blocks.some((b) => b !== null)) kept.push(blocks);
  }
  const n = kept.length;
  if (n === 0) return 0.0;
  let tot = 0.0;
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      let dot = 0.0, na = 0.0, nb = 0.0;
      for (let t = 0; t < items.length; t++) {
        const x = kept[a][t], y = kept[b][t];
        if (x === null || y === null) continue;
        for (let p = 0; p < k; p++) { dot = dot + x[p] * y[p]; na = na + x[p] * x[p]; nb = nb + y[p] * y[p]; }
      }
      const c = na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0.0;
      tot = tot + c * c;
    }
  }
  return (n * n) / tot;
}

function abstainRate(rows, items, abst) {
  const cells = rows.length * items.length;
  let a = 0;
  for (const r of rows) for (const i of items) if (abst.has(r[i])) a++;
  return cells ? a / cells : 0.0;
}

function meanAgreement(rows, items, abst) {
  const rates = [];
  for (let a = 0; a < rows.length; a++) for (let b = a + 1; b < rows.length; b++) {
    const both = items.filter((i) => !abst.has(rows[a][i]) && !abst.has(rows[b][i]));
    if (both.length) rates.push(both.filter((i) => rows[a][i] === rows[b][i]).length / both.length);
  }
  return rates.length ? lsum(rates) / rates.length : 0.0;
}

export function seedMaterial(votes) {
  const rows = [];
  for (const [vid, v] of Object.entries(votes)) for (const [q, c] of Object.entries(v)) rows.push([vid, q, c == null ? "" : c]);
  rows.sort((r, s) => cpCmp(r[0], s[0]) || cpCmp(r[1], s[1]) || cpCmp(r[2], s[2]));
  return rows.map((r) => r.join("\t")).join("\n");
}

export const isAbst = (c, abst) => c == null || abst.has(norm(c));

export function measure(args) {
  const votes = args && args.votes;
  if (!votes || typeof votes !== "object" || Array.isArray(votes) || Object.keys(votes).length < 2) return { error: "votes needs two or more voters" };
  for (const [vid, v] of Object.entries(votes)) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: "each voter needs an object of question -> choice" };
    for (const [q, c] of Object.entries(v)) {
      if (!(c === null || typeof c === "string")) return { error: "choices must be strings or null" };
      if ([vid, q, c || ""].some((x) => /[\t\n]/.test(x))) return { error: "ids and choices may not contain tabs or line breaks" };
    }
  }
  const inErr = inputError(args);
  if (inErr) return { error: inErr };
  const abstW = abstainSet(args);
  const qids = [...new Set(Object.values(votes).flatMap((v) => Object.keys(v)))].sort(cpCmp);
  if (qids.length < 2) return { error: "effective voters needs two or more questions; with one question only the tally is meaningful" };
  let labels = [...new Set(Object.values(votes).flatMap((v) => Object.values(v)).filter((c) => !isAbst(c, abstW)).map(String))].sort(cpCmp);
  const extra = (args.options || []).map(String).filter((o) => !abstW.has(norm(o)));
  const unknown = labels.filter((lb) => extra.length && !extra.includes(lb));
  if (unknown.length) return { error: "votes use choices that are not in options: " + unknown.slice(0, 5).join(", ") };
  labels = [...new Set([...labels, ...extra])].sort(cpCmp);
  if (labels.length < 1) return { error: "every vote is an abstention" };
  const lid = new Map(labels.map((lb, k) => [lb, "c" + k]));
  const qmap = new Map(qids.map((q, k) => [q, "q" + k]));
  const optIds = labels.map((lb) => lid.get(lb));
  if (labels.length === 1) optIds.unshift("c_other");
  const allOpts = [...optIds, "abstain"];
  const abstIds = new Set(["abstain"]);
  const items = qids.map((q) => qmap.get(q));
  const voters = Object.keys(votes).sort(cpCmp);
  const rows = voters.map((vid) => {
    const row = {};
    for (const q of qids) { const c = (votes[vid] || {})[q]; row[qmap.get(q)] = isAbst(c === undefined ? null : c, abstW) ? "abstain" : lid.get(String(c)); }
    return row;
  });
  const seed = args.seed || ("yoriai-mcp|" + sha256hex(seedMaterial(votes)));
  const real = optIds;
  const ev = effectiveVoters(rows.map((r) => voteVector(r, items, real, abstIds)));
  const rng = new CtrRng(seed);
  const vals = [];
  for (let d = 0; d < DRAWS; d++) {
    const sh = rows.map((r) => { const seq = shuffle(rng, items.map((i) => r[i])); const o = {}; items.forEach((i, t) => { o[i] = seq[t]; }); return o; });
    vals.push(effectiveVoters(sh.map((r) => voteVector(r, items, real, abstIds))));
  }
  vals.sort((a, b) => a - b);
  const base = { mean: fmt(lsum(vals) / DRAWS), p2_5: fmt(vals[Math.trunc(0.025 * DRAWS)]), p97_5: fmt(vals[Math.trunc(0.975 * DRAWS) - 1]), draws: DRAWS };
  const st = { voters: rows.length, effective_voters: fmt(ev), mean_pairwise_agreement: fmt(meanAgreement(rows, items, abstIds)), shuffle_baseline: base };
  const back = new Map(labels.map((lb) => [lid.get(lb), lb]));
  back.set("abstain", "abstain"); back.set("split", "split");
  const tally = {}, kinds = {};
  for (const q of qids) {
    const i = qmap.get(q);
    const counts = {};
    for (const o of allOpts) counts[o] = rows.filter((r) => r[i] === o).length;
    const realC = allOpts.filter((o) => !abstIds.has(o)).map((o) => [o, counts[o]]);
    const top = realC.length ? Math.max(...realC.map((x) => x[1])) : 0;
    const leaders = realC.filter(([, c]) => c === top && c > 0).map(([o]) => o);
    const nA = allOpts.filter((o) => abstIds.has(o)).reduce((t, o) => t + counts[o], 0);
    let outcome;
    if (!leaders.length || nA > top) outcome = "abstain";
    else if (leaders.length > 1 || nA === top) outcome = "split";
    else outcome = leaders[0];
    const outCounts = {};
    for (const o of allOpts) if (counts[o] && back.has(o)) outCounts[back.get(o)] = counts[o];
    tally[q] = { counts: outCounts, outcome: back.has(outcome) ? back.get(outcome) : outcome };
    kinds[q] = outcome === "abstain" || outcome === "split" ? outcome : "label";
  }
  const item = itemBaseline(rows, items, real, abstIds, seed);
  const evf = parseFloat(st.effective_voters);
  const reading = evf === 0 ? "No independent judgement: every voter abstained everywhere."
    : `${st.effective_voters} of ${voters.length} voters' worth of independent judgement. If each voter kept its own mix of answers but answered ` +
      `without regard to the question, the number would be about ${base.mean} (95% range ${base.p2_5} to ${base.p97_5}). If each question kept ` +
      `its own answers but they were dealt out among the voters at random, it would be about ${item.mean} (95% range ${item.p2_5} to ${item.p97_5}); ` +
      (evf < parseFloat(item.p2_5) ? "the voters fall into groups that agree with each other more than the questions alone explain"
        : evf <= parseFloat(item.p97_5) ? "that is what the questions alone explain, so this does not show that the voters depend on each other"
        : "the voters are more spread out than the questions alone explain") + ".";
  const out = {
    voters: voters.length, questions: qids.length, effective_voters: st.effective_voters, mean_pairwise_agreement: st.mean_pairwise_agreement,
    shuffle_baseline: base, item_baseline: item, effective_voters_answered: fmt(effectiveVotersAnswered(rows, items, real, abstIds)),
    abstain_rate: fmt(abstainRate(rows, items, abstIds)), reading, tally, seed, measure_method: MEASURE_V2,
    method: "participation ratio N^2 / sum(S_ij^2) of the cosine similarity of centred one-hot vote vectors; abstentions are zero vectors",
    tool: `YORIAI ${VERSION} (株式会社八工門)`,
  };
  if (args.gold !== undefined && args.gold !== null) {
    const g = goldBlock(votes, voters, qids, args.gold, abstW, tally, kinds);
    if (g.error) return g;
    out.gold = g;
    out.joint_errors = jointBlock(votes, voters, qids, args.gold, abstW, g);
  }
  if (args.reference !== undefined && args.reference !== null) {
    const r = referenceBlock(args, votes, voters, qids, labels, lid, qmap, real, rows, abstW, abstIds, seed);
    if (r.error) return r;
    out.reference = r;
  }
  return out;
}

// Section 6c (Python: yoriai_measure.reference_block): the voters against a reference group, usually people.
const PEOPLE_DRAWS = 500, DIFFICULTY_DRAWS = 2000, REFERENCE_MAX_COUNT = 1000000;
const REFERENCE_METHOD = "people: virtual persons each draw every answer independently from the reference counts of the question; " +
  "effective voters of the first m persons of each draw, for m from 2 to the persons drawn; people_equivalent " +
  "is the m at which their mean reaches the voters' effective voters on the same questions, linear between whole " +
  "m. beyond_difficulty (with gold): the questions are put in strata by the share of the reference that " +
  "disagrees with gold (tenths), each voter's errors are shuffled within each stratum, and the error statistics " +
  "of the voters are compared with those draws; what the draws reach is what the difficulty for people " +
  "explains. human_support (with gold): for each wrong answer of a voter, the share of the reference that gave " +
  "that same answer";

const wholeCount = (c) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= REFERENCE_MAX_COUNT ? c : null);
const pct = (vals, n) => [vals[Math.floor((25 * n) / 1000)], vals[Math.floor((975 * n) / 1000) - 1]];

function errorStats(E, k) { // the error phi of 6a, all_wrong of 6b and the Kish number
  const phis = [];
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
    let n11 = 0, n10 = 0, n01 = 0, n00 = 0;
    for (let t = 0; t < E[a].length; t++) {
      const x = E[a][t], y = E[b][t];
      if (x === null || y === null) continue;
      if (x && y) n11++; else if (x) n10++; else if (y) n01++; else n00++;
    }
    const den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00);
    if (den === 0) continue;
    phis.push((n11 * n00 - n10 * n01) / Math.sqrt(den));
  }
  const mphi = phis.length ? lsum(phis) / phis.length : null;
  let wrong = 0;
  const n = E.length ? E[0].length : 0;
  for (let t = 0; t < n; t++) {
    const col = E.map((r) => r[t]).filter((x) => x !== null);
    if (col.length >= 2 && col.every((x) => x === 1)) wrong++;
  }
  const kish = mphi !== null && 1 + (k - 1) * mphi > 0 ? k / (1 + (k - 1) * mphi) : null;
  return [mphi, wrong, kish];
}

function ranks(keys) { // 1-based ranks, ties averaged; keys are exact fractions [numerator, denominator]
  const n = keys.length;
  const order = [...Array(n).keys()].sort((s, t) => keys[s][0] * keys[t][1] - keys[t][0] * keys[s][1]);
  const r = new Array(n).fill(0);
  let a = 0;
  while (a < n) {
    let b = a;
    while (b + 1 < n && keys[order[b + 1]][0] * keys[order[a]][1] === keys[order[a]][0] * keys[order[b + 1]][1]) b++;
    for (let t = a; t <= b; t++) r[order[t]] = (a + b) / 2 + 1;
    a = b + 1;
  }
  return r;
}

function rankCorrelation(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const rx = ranks(xs), ry = ranks(ys);
  const mx = lsum(rx) / n, my = lsum(ry) / n;
  const cov = lsum(rx.map((a, t) => (a - mx) * (ry[t] - my)));
  const vx = lsum(rx.map((a) => (a - mx) * (a - mx)));
  const vy = lsum(ry.map((b) => (b - my) * (b - my)));
  if (vx === 0 || vy === 0) return null;
  return cov / Math.sqrt(vx * vy);
}

function referenceBlock(args, votes, voters, qids, labels, lid, qmap, real, rows, abstW, abstIds, seed) {
  const ref = args.reference;
  if (typeof ref !== "object" || Array.isArray(ref)) return { error: "reference must be an object of question -> {label: count}" };
  const qset = new Set(qids);
  const unknown = Object.keys(ref).filter((q) => !qset.has(q)).sort(cpCmp);
  if (unknown.length) return { error: "reference names questions that have no votes: " + unknown.slice(0, 5).join(", ") };
  const R = qids.filter((q) => Object.prototype.hasOwnProperty.call(ref, q));
  for (const q of R) if (!ref[q] || typeof ref[q] !== "object" || Array.isArray(ref[q])) return { error: "each reference entry must be an object of label -> count" };
  const order = [...(labels.length === 1 ? ["(other)"] : []), ...labels];
  const allowed = new Set(order);
  const bad = [...new Set(R.flatMap((q) => Object.keys(ref[q]).filter((lb) => !allowed.has(lb))))].sort(cpCmp);
  if (bad.length) return { error: "reference uses labels that are neither votes nor options: " + bad.slice(0, 5).join(", ") };
  const refc = new Map(), tot = new Map();
  for (const q of R) {
    const m = new Map();
    for (const lb of Object.keys(ref[q]).sort(cpCmp)) {
      const c = wholeCount(ref[q][lb]);
      if (c === null) return { error: "reference counts must be whole numbers from 0 to " + REFERENCE_MAX_COUNT };
      m.set(lb, c);
    }
    refc.set(q, m);
    let t = 0;
    for (const c of m.values()) t += c;
    tot.set(q, t);
    if (t === 0) return { error: "every question in reference needs at least one count: " + q };
  }
  if (R.length < 2) return { error: "reference needs two or more questions" };
  const cnt = (q, lb) => refc.get(q).get(lb) || 0;
  const idof = new Map(order.map((lb) => [lb, lb === "(other)" ? "c_other" : lid.get(lb)]));
  const itemsR = R.map((q) => qmap.get(q));
  const evAi = effectiveVoters(rows.map((r) => voteVector(r, itemsR, real, abstIds)));

  const k = voters.length;
  const persons = Math.max(k, Math.min(30, Math.max(10, 2 * k)));
  let rng = new CtrRng(seed + "|people");
  const perM = Array.from({ length: persons + 1 }, () => []);
  for (let d = 0; d < PEOPLE_DRAWS; d++) {
    const vecs = [];
    for (let p = 0; p < persons; p++) {
      const row = {};
      for (const q of R) {
        const r = rng.below(tot.get(q));
        let cum = 0;
        for (const lb of order) { cum += cnt(q, lb); if (r < cum) { row[qmap.get(q)] = idof.get(lb); break; } }
      }
      vecs.push(voteVector(row, itemsR, real, abstIds));
    }
    const dim = vecs[0].length;
    const norms = vecs.map((v) => { let t = 0.0; for (let x = 0; x < dim; x++) t = t + v[x] * v[x]; return Math.sqrt(t); });
    const C = Array.from({ length: persons }, () => new Float64Array(persons));
    for (let i = 0; i < persons; i++) for (let j = i; j < persons; j++) {
      const a = vecs[i], b = vecs[j];
      let dot = 0.0;
      for (let x = 0; x < dim; x++) dot = dot + a[x] * b[x];
      const c = dot / (norms[i] * norms[j]);
      C[i][j] = c; C[j][i] = c;
    }
    for (let m = 2; m <= persons; m++) {
      let s = 0.0;
      for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) s = s + C[i][j] * C[i][j];
      perM[m].push((m * m) / s);
    }
  }
  const means = [0, 1.0];
  for (let m = 2; m <= persons; m++) { perM[m].sort((a, b) => a - b); means[m] = lsum(perM[m]) / PEOPLE_DRAWS; }
  const [lo, hi] = pct(perM[k], PEOPLE_DRAWS);
  let eq = null, above = false;
  if (evAi > 0) {
    if (evAi <= 1.0) eq = 1.0;
    else {
      for (let m = 2; m <= persons; m++) {
        if (means[m] >= evAi) { eq = (m - 1) + (evAi - means[m - 1]) / (means[m] - means[m - 1]); break; }
      }
      above = eq === null;
    }
  }
  let reading;
  if (evAi === 0) reading = "Every voter abstained on the questions with a reference.";
  else if (above) reading = `The ${k} voters hold more independent judgement (${fmt(evAi)}) than ${persons} persons drawn from the reference (${fmt(means[persons])}).`;
  else reading = `The ${k} voters hold as much independent judgement as about ${fmt(eq)} persons drawn from the reference. ${k} such ` +
    `persons would hold ${fmt(means[k])} (95% range ${fmt(lo)} to ${fmt(hi)}); the voters hold ${fmt(evAi)} on the same questions.`;
  const totals = R.map((q) => tot.get(q));
  const out = {
    questions: R.length, people_per_question: { min: Math.min(...totals), max: Math.max(...totals) },
    effective_voters: fmt(evAi),
    people: {
      persons, draws: PEOPLE_DRAWS,
      same_size: { persons: k, mean: fmt(means[k]), p2_5: fmt(lo), p97_5: fmt(hi) },
      curve: Array.from({ length: persons - 1 }, (_, t) => ({ persons: t + 2, mean: fmt(means[t + 2]) })),
      people_equivalent: eq !== null ? fmt(eq) : null, above_all_persons: above, reading,
    },
    method: REFERENCE_METHOD,
  };

  const gold = args.gold;
  if (gold === undefined || gold === null) return out;
  const GR = R.filter((q) => typeof gold[q] === "string" && !abstW.has(norm(gold[q])));
  const answer = (vid, q) => {
    const c = (votes[vid] || {})[q];
    if (c === undefined || isAbst(c, abstW)) return null;
    return String(c);
  };
  const A = voters.map((v) => GR.map((q) => answer(v, q)));
  const E = A.map((row) => row.map((a, t) => (a === null ? null : a === gold[GR[t]] ? 0 : 1)));
  const shares = [], bands = [0, 0, 0];
  A.forEach((vrow, v) => GR.forEach((q, t) => {
    if (E[v][t] === 1) {
      const c = cnt(q, vrow[t]), T = tot.get(q);
      shares.push(c / T);
      bands[10 * c < T ? 0 : 10 * c < 3 * T ? 1 : 2]++;
    }
  }));
  let lock = 0, lockAlien = 0;
  GR.forEach((q, t) => {
    const col = [];
    for (let v = 0; v < k; v++) if (E[v][t] !== null) col.push([A[v][t], E[v][t]]);
    if (col.length >= 2 && col.every(([, e]) => e === 1) && new Set(col.map(([a]) => a)).size === 1) {
      lock++;
      if (10 * cnt(q, col[0][0]) < tot.get(q)) lockAlien++;
    }
  });
  out.human_support = {
    errors: shares.length, mean_share: shares.length ? fmt(lsum(shares) / shares.length) : null,
    share_under_0_1: bands[0], share_0_1_to_0_3: bands[1], share_0_3_or_more: bands[2],
    lockstep_questions: lock, lockstep_share_under_0_1: lockAlien,
  };
  if (GR.length < 2) { out.beyond_difficulty = null; return out; }

  const stratum = GR.map((q) => Math.min(9, Math.floor((10 * (tot.get(q) - cnt(q, gold[q]))) / tot.get(q))));
  const strata = [...new Set(stratum)].sort((a, b) => a - b);
  const pos = E.map((erow) => strata.map((s) => GR.map((_, t) => t).filter((t) => stratum[t] === s && erow[t] !== null)));
  const [obsPhi, obsWrong, obsKish] = errorStats(E, k);
  rng = new CtrRng(seed + "|difficulty");
  const phis = [], wrongs = [], kishes = [];
  for (let d = 0; d < DIFFICULTY_DRAWS; d++) {
    const F = [];
    for (let v = 0; v < k; v++) {
      const row = E[v].slice();
      for (const p of pos[v]) {
        const vals = shuffle(rng, p.map((t) => E[v][t]));
        p.forEach((t, x) => { row[t] = vals[x]; });
      }
      F.push(row);
    }
    const [mphi, wrong, kish] = errorStats(F, k);
    if (mphi !== null) phis.push(mphi);
    wrongs.push(wrong);
    if (kish !== null) kishes.push(kish);
  }
  phis.sort((a, b) => a - b); wrongs.sort((a, b) => a - b); kishes.sort((a, b) => a - b);
  const dist = (vals, obs, upper, asInt) => { // upper: a larger value means the voters are wrong together more (phi, all_wrong)
    const n = vals.length;
    const shown = asInt ? obs : (obs !== null ? fmt(obs) : null);
    if (n === 0) return { observed: shown, mean: null, p2_5: null, p97_5: null, as_extreme: null, draws_with_value: 0 };
    const [l, h] = pct(vals, n);
    let ext = null;
    if (obs !== null) ext = vals.filter((x) => (upper ? x >= obs : x <= obs)).length;
    return { observed: shown, mean: fmt(lsum(vals) / n), p2_5: asInt ? l : fmt(l), p97_5: asInt ? h : fmt(h), as_extreme: ext, draws_with_value: n };
  };
  const xs = [], ys = [];
  GR.forEach((q, t) => {
    const col = [];
    for (let v = 0; v < k; v++) if (E[v][t] !== null) col.push(E[v][t]);
    if (col.length) { xs.push([tot.get(q) - cnt(q, gold[q]), tot.get(q)]); ys.push([col.reduce((s, x) => s + x, 0), col.length]); }
  });
  const rho = rankCorrelation(xs, ys);
  out.beyond_difficulty = {
    questions: GR.length, draws: DIFFICULTY_DRAWS,
    strata: strata.map((s) => ({ from: fmt(s / 10), to: fmt((s + 1) / 10), questions: stratum.filter((x) => x === s).length })),
    mean_error_phi: dist(phis, obsPhi, true, false), all_wrong: dist(wrongs, obsWrong, true, true),
    kish_effective_voters: dist(kishes, obsKish, false, false),
    rank_correlation: rho !== null ? fmt(rho) : null,
  };
  return out;
}

const JOINT_METHOD = "questions: questions in gold that two or more voters answered; all_wrong: those on which every voter who answered " +
  "is wrong. pairs_possible: voter pairs that answered at least one question in gold in common; pairs_used: those whose " +
  "error phi is defined, as in gold. A pair drops out of the phi when one of the two is right on every shared question " +
  "or wrong on every one, so when pairs_used is below pairs_possible, or kish_above_voters is true, the error " +
  "correlation rests on few cases: read all_wrong and the accuracies first";

// Section 6b (Python: yoriai_measure.joint_block): how often the voters are wrong together, which the error correlation
// cannot show when a voter is right, or wrong, on every question it shares with another. The errors are those of goldBlock.
function jointBlock(votes, voters, qids, gold, abstW, g) {
  const G = qids.filter((q) => typeof gold[q] === "string" && !abstW.has(norm(gold[q])));
  const err = (vid, q) => {
    const c = (votes[vid] || {})[q];
    if (c === undefined || isAbst(c, abstW)) return null;
    return String(c) === gold[q] ? 0 : 1;
  };
  const E = voters.map((v) => G.map((q) => err(v, q)));
  let two = 0, wrong = 0;
  for (let t = 0; t < G.length; t++) {
    const col = E.map((r) => r[t]).filter((x) => x !== null);
    if (col.length >= 2) { two++; if (col.every((x) => x === 1)) wrong++; }
  }
  let pairs = 0;
  for (let a = 0; a < voters.length; a++) for (let b = a + 1; b < voters.length; b++) {
    if (E[a].some((x, t) => x !== null && E[b][t] !== null)) pairs++;
  }
  const ks = g.kish_effective_voters;
  return { questions: two, all_wrong: wrong, all_wrong_share: two ? fmt(wrong / two) : null, pairs_possible: pairs, pairs_used: g.pairs_used,
    kish_above_voters: ks !== null && parseFloat(ks) > voters.length, method: JOINT_METHOD };
}

// With known correct answers: per-voter accuracy, majority accuracy, and the Kish effective number of voters from the
// phi correlation of their error vectors (Python: yoriai_mcp.gold_block). The label-free numbers are not changed.
// kinds tells, per question, whether the tally named a winning label ("label"), a "split" or "abstain"; a real label
// spelled split or abstain makes the outcome text alone ambiguous.
function goldBlock(votes, voters, qids, gold, abstW, tally, kinds) {
  if (typeof gold !== "object" || Array.isArray(gold)) return { error: "gold must be an object of question -> correct choice" };
  for (const g of Object.values(gold)) if (!(g === null || typeof g === "string")) return { error: "gold choices must be strings or null" };
  const qset = new Set(qids);
  const unknown = Object.keys(gold).filter((q) => !qset.has(q)).sort(cpCmp);
  if (unknown.length) return { error: "gold names questions that have no votes: " + unknown.slice(0, 5).join(", ") };
  const G = qids.filter((q) => typeof gold[q] === "string" && !abstW.has(norm(gold[q])));
  if (!G.length) return { error: "gold has no usable answer" };
  const err = (vid, q) => {
    const c = (votes[vid] || {})[q];
    if (c === undefined || isAbst(c, abstW)) return null;
    return String(c) === gold[q] ? 0 : 1;
  };
  const E = voters.map((v) => G.map((q) => err(v, q)));
  const acc = {}; const accvals = [];
  voters.forEach((v, t) => {
    const ans = E[t].filter((x) => x !== null);
    if (ans.length) { const a = ans.filter((x) => x === 0).length / ans.length; acc[v] = fmt(a); accvals.push(a); } else acc[v] = null;
  });
  const phis = [];
  for (let a = 0; a < voters.length; a++) for (let b = a + 1; b < voters.length; b++) {
    let n11 = 0, n10 = 0, n01 = 0, n00 = 0;
    for (let t = 0; t < G.length; t++) {
      const x = E[a][t], y = E[b][t];
      if (x === null || y === null) continue;
      if (x && y) n11++; else if (x) n10++; else if (y) n01++; else n00++;
    }
    const den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00);
    if (den === 0) continue;
    phis.push((n11 * n00 - n10 * n01) / Math.sqrt(den));
  }
  const k = voters.length;
  const mphi = phis.length ? lsum(phis) / phis.length : null;
  const kish = mphi !== null && 1 + (k - 1) * mphi > 0 ? k / (1 + (k - 1) * mphi) : null;
  const majOk = G.filter((q) => kinds[q] === "label" && tally[q].outcome === gold[q]).length;
  return {
    questions: G.length, accuracy: acc, best_single_accuracy: accvals.length ? fmt(Math.max(...accvals)) : null,
    majority_accuracy: fmt(majOk / G.length), split_questions: G.filter((q) => kinds[q] === "split").length,
    mean_error_phi: mphi !== null ? fmt(mphi) : null, pairs_used: phis.length,
    kish_effective_voters: kish !== null ? fmt(kish) : null,
    method: "Kish effective number k / (1 + (k - 1) * mean phi) of the pairwise phi correlations of binary error vectors against the gold answers; abstentions are left out",
  };
}
