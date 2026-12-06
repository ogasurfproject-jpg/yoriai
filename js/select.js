// YORIAI select, yoriai-select-v1: which judges to keep? Reproduces python/yoriai_select.py digit for digit (SELECT.md).
// For every panel size it lists the sub-panel whose majority is right most often, what removing each voter changes,
// and whether a sub-panel chosen on half of the questions keeps its accuracy on the other half.
// No dependencies beyond ./measure.js. Works in Cloudflare Workers, Node 18+ and browsers. Apache-2.0, Yakumo Co., Ltd.
import { fmt, cpCmp, isAbst, norm, inputError, abstainSet } from "./measure.js";

export const SELECT_V1 = "yoriai-select-v1";
export const SELECT_VERSION = "0.17.0"; // the YORIAI release that added select; the measurement itself is still measure.js VERSION
export const SELECT_MAX_VOTERS = 12;
const POP = new Uint8Array(1 << SELECT_MAX_VOTERS);
for (let i = 1; i < POP.length; i++) POP[i] = POP[i >> 1] + (i & 1);
const METHOD = "every non-empty sub-panel of the voters is scored on the questions with known answers: questions its majority " +
  "gets right (the tally of yoriai-measure-v2 section 6 over its votes alone), questions every one of its voters " +
  "gets wrong, and the Kish number of its correlated errors; panels of one size are ordered by right answers, then " +
  "fewer all-wrong questions, then a higher Kish number, then their voters' names. held_out chooses on the questions " +
  "at even positions and counts on the others, and the other way round";

function lsum(xs) { let t = 0.0; for (const x of xs) t = t + x; return t; }

// The checks of yoriai-measure-v2 sections 1 and 6a, in the same order and with the same texts, plus select's own.
function parse(args) {
  const votes = args && args.votes;
  if (!votes || typeof votes !== "object" || Array.isArray(votes) || Object.keys(votes).length < 2) return { error: "votes needs two or more voters" };
  for (const [vid, v] of Object.entries(votes)) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: "each voter needs an object of question -> choice" };
    for (const [q, c] of Object.entries(v)) {
      if (!(c === null || typeof c === "string")) return { error: "choices must be strings or null" };
      if ([vid, q, c || ""].some((x) => /[\t\n]/.test(x))) return { error: "ids and choices may not contain tabs or line breaks" };
    }
  }
  const inErr = inputError(args, false); // seed is not used here, so it is not checked
  if (inErr) return { error: inErr };
  if (Object.keys(votes).length > SELECT_MAX_VOTERS) return { error: `select works with up to ${SELECT_MAX_VOTERS} voters` };
  const abst = abstainSet(args);
  const qids = [...new Set(Object.values(votes).flatMap((v) => Object.keys(v)))].sort(cpCmp);
  if (qids.length < 2) return { error: "effective voters needs two or more questions; with one question only the tally is meaningful" };
  let labels = [...new Set(Object.values(votes).flatMap((v) => Object.values(v)).filter((c) => !isAbst(c, abst)).map(String))].sort(cpCmp);
  const extra = (args.options || []).map(String).filter((o) => !abst.has(norm(o)));
  const unknown = labels.filter((lb) => extra.length && !extra.includes(lb));
  if (unknown.length) return { error: "votes use choices that are not in options: " + unknown.slice(0, 5).join(", ") };
  labels = [...new Set([...labels, ...extra])].sort(cpCmp);
  if (labels.length < 1) return { error: "every vote is an abstention" };
  const gold = args.gold;
  if (gold === undefined || gold === null) return { error: "select needs gold: the correct choice for some of the questions" };
  if (typeof gold !== "object" || Array.isArray(gold)) return { error: "gold must be an object of question -> correct choice" };
  for (const g of Object.values(gold)) if (!(g === null || typeof g === "string")) return { error: "gold choices must be strings or null" };
  const qset = new Set(qids);
  const missing = Object.keys(gold).filter((q) => !qset.has(q)).sort(cpCmp);
  if (missing.length) return { error: "gold names questions that have no votes: " + missing.slice(0, 5).join(", ") };
  const G = qids.filter((q) => typeof gold[q] === "string" && !abst.has(norm(gold[q])));
  if (!G.length) return { error: "gold has no usable answer" };
  return { votes, abst, qids, labels, gold, G };
}

function phiOf(n11, n10, n01, n00) {
  const den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00);
  return den === 0 ? null : (n11 * n00 - n10 * n01) / Math.sqrt(den);
}

function cmpNames(x, y) { // lists of names, voter by voter in code point order, a prefix first
  const m = Math.min(x.length, y.length);
  for (let i = 0; i < m; i++) { const d = cpCmp(x[i], y[i]); if (d) return d; }
  return x.length - y.length;
}

export function select(args) {
  const p = parse(args);
  if (p.error) return p;
  const { votes, abst, qids, labels, gold, G } = p;
  const voters = Object.keys(votes).sort(cpCmp);
  const n = voters.length;
  const full = (1 << n) - 1;
  const choice = (vid, q) => { const c = votes[vid][q]; return c === undefined || isAbst(c, abst) ? null : String(c); };

  // Per question of G: which voters chose each label, which abstained, and which were wrong.
  const qinfo = G.map((q) => {
    const bylabel = new Map();
    let ab = 0, wrong = 0;
    voters.forEach((vid, i) => {
      const c = choice(vid, q);
      if (c === null) ab |= 1 << i;
      else { bylabel.set(c, (bylabel.get(c) || 0) | (1 << i)); if (c !== gold[q]) wrong |= 1 << i; }
    });
    return [[...bylabel.entries()].sort((a, b) => cpCmp(a[0], b[0])), ab, wrong, gold[q]];
  });
  const half = G.map((_, t) => t % 2); // 0 = A (even positions), 1 = B

  // Pair counts per half: n11, n10, n01, n00 over the questions where neither voter abstained.
  const phi = new Map();
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const c = [[0, 0, 0, 0], [0, 0, 0, 0]];
    qinfo.forEach(([, ab, wrong], t) => {
      if ((ab >> a) & 1 || (ab >> b) & 1) return;
      const x = (wrong >> a) & 1, y = (wrong >> b) & 1;
      c[half[t]][x && y ? 0 : x ? 1 : y ? 2 : 3] += 1;
    });
    const [A, B] = c;
    phi.set(a * 64 + b, [phiOf(...A), phiOf(...B), phiOf(A[0] + B[0], A[1] + B[1], A[2] + B[2], A[3] + B[3])]);
  }
  const kish = (mask, w) => { // mean error phi, pairs used and Kish number over half w (0 = A, 1 = B, 2 = all of G)
    const idx = [];
    for (let i = 0; i < n; i++) if ((mask >> i) & 1) idx.push(i);
    const phis = [];
    for (let x = 0; x < idx.length; x++) for (let y = x + 1; y < idx.length; y++) {
      const v = phi.get(idx[x] * 64 + idx[y])[w];
      if (v !== null) phis.push(v);
    }
    const k = idx.length;
    const mphi = phis.length ? lsum(phis) / phis.length : null;
    const ks = mphi !== null && 1 + (k - 1) * mphi > 0 ? k / (1 + (k - 1) * mphi) : null;
    return [mphi, phis.length, ks];
  };

  // Every panel: right answers, splits and all-wrong questions, per half.
  const stats = new Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    const right = [0, 0], split = [0, 0], allw = [0, 0];
    for (let t = 0; t < qinfo.length; t++) {
      const [bylabel, ab, wrong, g] = qinfo[t];
      let top = 0, leaders = [];
      for (const [lb, m] of bylabel) {
        const c = POP[m & mask];
        if (c > top) { top = c; leaders = [lb]; } else if (c === top && c > 0) leaders.push(lb);
      }
      const na = POP[ab & mask];
      const h = half[t];
      if (!leaders.length || na > top) { /* abstain */ } else if (leaders.length > 1 || na === top) split[h] += 1;
      else if (leaders[0] === g) right[h] += 1;
      const present = mask & ~ab;
      if (POP[present] >= 2 && (present & ~wrong) === 0) allw[h] += 1;
    }
    stats[mask] = [right, split, allw];
  }
  const names = (mask) => voters.filter((_, i) => (mask >> i) & 1);
  const summary = (mask, w) => {
    const [right, , allw] = stats[mask];
    return [w === 2 ? right[0] + right[1] : right[w], w === 2 ? allw[0] + allw[1] : allw[w], kish(mask, w)[2]];
  };
  const cmpPanels = (w) => (m1, m2) => {
    const [r1, a1, k1] = summary(m1, w), [r2, a2, k2] = summary(m2, w);
    if (r1 !== r2) return r2 - r1;
    if (a1 !== a2) return a1 - a2;
    if (k1 !== null || k2 !== null) {
      if (k1 === null) return 1;
      if (k2 === null) return -1;
      if (k1 !== k2) return k2 > k1 ? 1 : -1;
    }
    return cmpNames(names(m1), names(m2));
  };

  // Effective voters (yoriai-measure-v2 section 3) of any panel, on the real labels of the whole input.
  const lid = new Map(labels.map((lb, k) => [lb, "c" + k]));
  const real = labels.length === 1 ? ["c_other", lid.get(labels[0])] : labels.map((lb) => lid.get(lb));
  const kk = real.length;
  const vecs = voters.map((vid) => {
    const vec = [];
    for (const q of qids) {
      const c = choice(vid, q);
      if (c === null || kk < 2) { for (let o = 0; o < kk; o++) vec.push(0.0); } else for (const o of real) vec.push(o === lid.get(c) ? 1.0 - 1.0 / kk : -1.0 / kk);
    }
    return vec;
  });
  const nz = vecs.map((v) => v.some((x) => x !== 0));
  const norms = vecs.map((v) => Math.sqrt(lsum(v.map((x) => x * x))));
  const cos = new Map();
  const ev = (mask) => {
    const idx = [];
    for (let i = 0; i < n; i++) if ((mask >> i) & 1 && nz[i]) idx.push(i);
    if (!idx.length) return 0.0;
    let tot = 0.0;
    for (const i of idx) for (const j of idx) {
      const key = i * 64 + j;
      if (!cos.has(key)) cos.set(key, lsum(vecs[i].map((a, x) => a * vecs[j][x])) / (norms[i] * norms[j]));
      const c = cos.get(key);
      tot = tot + c * c;
    }
    return (idx.length * idx.length) / tot;
  };
  const numbers = (mask) => {
    const [right, split, allw] = stats[mask];
    const [mphi, used, ks] = kish(mask, 2);
    const r = right[0] + right[1];
    return { voters: names(mask), right: r, majority_accuracy: fmt(r / G.length), split_questions: split[0] + split[1],
      all_wrong: allw[0] + allw[1], mean_error_phi: mphi !== null ? fmt(mphi) : null, pairs_used: used,
      kish_effective_voters: ks !== null ? fmt(ks) : null, effective_voters: fmt(ev(mask)) };
  };

  const whole = numbers(full);
  const without = voters.map((vid, i) => { const m = numbers(full & ~(1 << i)); return { without: vid, ...m, right_change: m.right - whole.right }; });
  const bySize = Array.from({ length: n + 1 }, () => []);
  for (let mask = 1; mask <= full; mask++) bySize[POP[mask]].push(mask);
  const best = [];
  for (let k = 1; k <= n; k++) {
    const sorted = bySize[k].slice().sort(cmpPanels(2));
    const top = summary(sorted[0], 2);
    const tied = sorted.filter((m) => { const s = summary(m, 2); return s[0] === top[0] && s[1] === top[1] && s[2] === top[2]; }).length;
    best.push({ size: k, ...numbers(sorted[0]), tied });
  }
  let held = null, smallest = null;
  if (G.length >= 4) {
    const rows = [];
    for (let k = 1; k <= n; k++) {
      const ca = bySize[k].slice().sort(cmpPanels(0))[0];
      const cb = bySize[k].slice().sort(cmpPanels(1))[0];
      const rb = stats[ca][0][1], ra = stats[cb][0][0];
      rows.push({ size: k, chosen_on_a: names(ca), right_on_b: rb, chosen_on_b: names(cb), right_on_a: ra,
        held_out_right: ra + rb, held_out_accuracy: fmt((ra + rb) / G.length) });
      if (smallest === null && ra + rb >= whole.right) smallest = k;
    }
    held = { a: Math.floor((G.length + 1) / 2), b: Math.floor(G.length / 2), whole_right: whole.right, by_size: rows };
  }
  const one = best[0];
  let reading = `The whole panel of ${n} voters is right by majority on ${whole.right} of ${G.length} questions with known answers; the best single ` +
    `voter (${one.voters.join(", ")}) is right on ${one.right}.`;
  if (held !== null) {
    const row = held.by_size[smallest - 1];
    reading += ` Chosen on half of these questions and counted on the other half, the smallest panel that matches the whole ` +
      `panel has ${smallest} voter${smallest === 1 ? "" : "s"} (right on ${row.held_out_right} of ${G.length}).`;
  }
  reading += " Every number here is measured on the questions given; check a chosen panel on new questions before relying on it.";
  return { voters: n, questions: qids.length, gold_questions: G.length, panels: full, whole, without_one: without, best_by_size: best,
    held_out: held, smallest_size_matching_whole: smallest, reading, select_method: SELECT_V1, method: METHOD, tool: `YORIAI ${SELECT_VERSION} (株式会社八工門)` };
}
