// YORIAI measure, yoriai-measure-v2. Reproduces yoriai_mcp.measure (Python) digit for digit.
// Sums run left to right, the shuffle baseline uses SHA-256 in counter mode, and numbers are
// rounded to 3 decimals exactly like Python "%.3f" (round half to even on the exact binary value).
// No dependencies. Works in Cloudflare Workers, Node 18+ and browsers.

export const VERSION = "0.12.0";
export const MEASURE_V2 = "yoriai-measure-v2";
const ABSTAIN_WORDS = new Set(["", "abstain", "unknown", "判断できない", "棄権", "わからない", "分からない", "n/a", "none"]);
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

const isAbst = (c, abst) => c == null || abst.has(String(c).trim().toLowerCase());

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
  const al = (args.abstain_labels || []).map((w) => String(w).toLowerCase());
  const abstW = al.length ? new Set(al) : ABSTAIN_WORDS;
  const qids = [...new Set(Object.values(votes).flatMap((v) => Object.keys(v)))].sort(cpCmp);
  if (qids.length < 2) return { error: "effective voters needs two or more questions; with one question only the tally is meaningful" };
  let labels = [...new Set(Object.values(votes).flatMap((v) => Object.values(v)).filter((c) => !isAbst(c, abstW)).map(String))].sort(cpCmp);
  if (labels.length < 1) return { error: "every vote is an abstention" };
  const extra = (args.options || []).map(String).filter((o) => !abstW.has(o.trim().toLowerCase()));
  const unknown = labels.filter((lb) => extra.length && !extra.includes(lb));
  if (unknown.length) return { error: "votes use choices that are not in options: " + unknown.slice(0, 5).join(", ") };
  labels = [...new Set([...labels, ...extra])].sort(cpCmp);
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
  const tally = {};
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
    const g = goldBlock(votes, voters, qids, args.gold, abstW, tally);
    if (g.error) return g;
    out.gold = g;
    out.joint_errors = jointBlock(votes, voters, qids, args.gold, abstW, g);
  }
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
  const G = qids.filter((q) => typeof gold[q] === "string" && !abstW.has(gold[q].trim().toLowerCase()));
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
function goldBlock(votes, voters, qids, gold, abstW, tally) {
  if (typeof gold !== "object" || Array.isArray(gold)) return { error: "gold must be an object of question -> correct choice" };
  for (const g of Object.values(gold)) if (!(g === null || typeof g === "string")) return { error: "gold choices must be strings or null" };
  const qset = new Set(qids);
  const unknown = Object.keys(gold).filter((q) => !qset.has(q)).sort(cpCmp);
  if (unknown.length) return { error: "gold names questions that have no votes: " + unknown.slice(0, 5).join(", ") };
  const G = qids.filter((q) => typeof gold[q] === "string" && !abstW.has(gold[q].trim().toLowerCase()));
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
  const majOk = G.filter((q) => tally[q].outcome === gold[q]).length;
  return {
    questions: G.length, accuracy: acc, best_single_accuracy: accvals.length ? fmt(Math.max(...accvals)) : null,
    majority_accuracy: fmt(majOk / G.length), split_questions: G.filter((q) => tally[q].outcome === "split").length,
    mean_error_phi: mphi !== null ? fmt(mphi) : null, pairs_used: phis.length,
    kish_effective_voters: kish !== null ? fmt(kish) : null,
    method: "Kish effective number k / (1 + (k - 1) * mean phi) of the pairwise phi correlations of binary error vectors against the gold answers; abstentions are left out",
  };
}
