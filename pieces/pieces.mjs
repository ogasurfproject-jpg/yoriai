// SPDX-License-Identifier: Apache-2.0
// The pieces of an answer: how one is cut out of the graph, what it needs, and how it is done again.
// The same file runs in Node.js and in a browser. It knows ggml's steps, not models: everything about a model comes from the
// recorded graph (plan.json), which anybody with the weights can record again.

export const ROWS = 64;                         // token positions in a piece
const full = (ne) => ne.map((n) => [0, n]);
const size = (box) => box.map(([a, b]) => b - a);
const prod = (a) => a.reduce((x, y) => x * y, 1);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const isFull = ([a, b], n) => a === 0 && b === n;
const SHAPE_OPS = new Set(['RESHAPE', 'VIEW', 'PERMUTE', 'TRANSPOSE']);
const EACH = new Set(['ADD', 'SUB', 'MUL', 'DIV', 'SCALE', 'SQR', 'SQRT', 'UNARY', 'CLAMP', 'GLU', 'LOG', 'SIN', 'COS']);  // number by number

// ---- which numbers are written down: those that a later step reads as a whole row, and the running memory
export function choose(graph, T) {
  const { nodes } = graph, W = 1, M = 2, flag = nodes.map(() => 0), keep = new Set([nodes.length - 1]);
  // some steps are in the graph for inputs that are not there (pictures): nothing reads them
  const live = new Set(), walk = (r) => { if (typeof r === 'number' && !live.has(r)) { live.add(r); nodes[r].src.forEach(walk); } };
  walk(nodes.length - 1); nodes.forEach((n, i) => { if (n.op === 'SET_ROWS' && String(n.of).startsWith('c:')) walk(i); });
  const under = (r) => { while (typeof r === 'number' && SHAPE_OPS.has(nodes[r].op)) r = nodes[r].src[0]; return r; };
  const f = (r) => (typeof r === 'number' && !keep.has(r) ? flag[r] : 0);
  const mark = (r, why) => { const b = under(r); if (typeof b === 'number' && f(b) & why) { keep.add(b); return true; } return false; };
  nodes.forEach((n, i) => {
    if (!live.has(i)) return;
    const w = typeof n.src[0] === 'string' && n.src[0].startsWith('w:');
    if (n.op === 'MUL_MAT') { if (w) mark(n.src[1], W | M); else { mark(n.src[0], W); mark(n.src[1], W); } }
    if ((n.op === 'RMS_NORM' || n.op === 'NORM' || n.op === 'SOFT_MAX') && n.ne[0] > 256) mark(n.src[0], W);
    if ((n.op === 'SET_ROWS' && String(n.of).startsWith('c:')) || (n.op === 'GET_ROWS' && w)) keep.add(i);
    flag[i] = n.src.reduce((x, r) => x | (r === null ? 0 : typeof r === 'number' ? f(under(r)) : 0), 0) | (n.op === 'MUL_MAT' ? (w ? W | M : M) : 0);
    if (n.op === 'SET_ROWS') flag[i] = 0;
  });
  const tables = [];
  for (const i of [...keep].sort((a, b) => a - b)) {
    const n = nodes[i];
    if (n.op === 'SET_ROWS') {
      const cells = graph.nodes[i].idx;         // how many rows were written for T tokens
      const D = n.ne[0] === 1 ? cells / T : n.ne[0];
      tables.push({ node: i, name: String(n.of).slice(2), type: n.type, D, rows: 'token', cache: String(n.of), turned: n.ne[0] === 1 });
      continue;
    }
    const axis = n.ne.lastIndexOf(T);
    if (axis > 0 && n.ne.slice(axis + 1).every((x) => x === 1)) tables.push({ node: i, name: n.name, type: n.type, D: prod(n.ne.slice(0, axis)), rows: 'token', axis });
    else tables.push({ node: i, name: n.name, type: n.type, D: prod(n.ne), rows: 'answer' });
  }
  return tables;
}

// what the inputs of a step are, by what is done with them: the tokens, a list of rows, the mask
function roles(g) {
  if (!g.roles) {
    const m = new Map();
    for (const n of g.nodes) {
      if (n.op === 'GET_ROWS' && typeof n.src[1] === 'string' && !/inp_mixed/.test(n.src[1])) m.set(n.src[1], String(n.src[0]).startsWith('w:') ? 'tokens' : 'rows');
      if (n.op === 'SOFT_MAX' && typeof n.src[1] === 'string') m.set(n.src[1], 'mask');
    }
    Object.defineProperty(g, 'roles', { value: m });
  }
  return g.roles;
}
export const roleOf = (g, r) => roles(g).get(r) ?? (r === 'i:inp_pos' ? 'positions' : /idxs/.test(r) ? 'cells' : /inp_mixed/.test(r) ? 'unused' : 'given');
const unb64 = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));

// ---- the cone of one piece: a small program of ggml steps, with what it has to be given
export class Cone {
  constructor(plan, step) {
    this.plan = plan; this.step = step; this.graph = plan.graphs[step.graph]; this.nodes = this.graph.nodes;
    this.table = new Map(plan.tables.map((t) => [t.node, t])); this.cache = new Map(plan.tables.filter((t) => t.cache).map((t) => [t.cache, t]));
    this.prog = []; this.memo = new Map();
  }
  emit(x) { this.prog.push({ op: 'NONE', params: [], src: [], view: -1, offs: 0, ...x }); return { at: this.prog.length - 1, ne: x.ne, type: x.type }; }
  esize(type) { return { f32: 4, f16: 2, i32: 4, i64: 8 }[type]; }
  packed(type, ne) { const e = this.esize(type); return [e, e * ne[0], e * ne[0] * ne[1], e * ne[0] * ne[1] * ne[2]]; }
  shape(m, ne) { return same(m.ne, ne) ? m : this.emit({ type: m.type, ne, nb: this.packed(m.type, ne), view: m.at }); }
  // a box out of a tensor, or its axes in another order: a view, then a plain copy
  strided(m, ne, nb, offs) {
    if (offs === 0 && same(nb, this.packed(m.type, ne))) return this.shape(m, ne);
    const v = this.emit({ type: m.type, ne, nb, view: m.at, offs });
    return this.emit({ op: 'CONT', type: m.type, ne, src: [v.at] });
  }
  sub(m, box) {
    if (box.every((b, k) => isFull(b, m.ne[k]))) return m;
    const nb = this.packed(m.type, m.ne);
    return this.strided(m, size(box), nb, box.reduce((o, [a], k) => o + a * nb[k], 0));
  }
  info(r) { return typeof r === 'number' ? this.nodes[r] : this.graph.leaves[r]; }

  ref(r, box) {
    const key = `${r}|${box}`;
    if (!this.memo.has(key)) this.memo.set(key, typeof r === 'number' ? this.node(r, box) : this.leaf(r, box));
    return this.memo.get(key);
  }
  leaf(r, box) {
    const { ne, type } = this.graph.leaves[r], name = r.slice(2), s = this.step;
    if (r.startsWith('w:')) {
      if (ne[1] === 1) return this.emit({ type, ne: size(box), leaf: { weight: name, from: box[0][0], count: box[0][1] - box[0][0], each: 1 } });
      if (!isFull(box[0], ne[0]) || ne[2] !== 1) throw new Error(`a part of a row of ${name}`);
      return this.emit({ type, ne: size(box), leaf: { weight: name, from: box[1][0], count: box[1][1] - box[1][0], each: ne[0] } });
    }
    if (r.startsWith('c:')) throw new Error(`${name} read as a whole`);
    const role = roleOf(this.graph, r);
    if (role === 'positions') return this.emit({ type, ne: size(box), leaf: { bytes: new Int32Array(size(box)[0]).map((_, i) => s.at + box[0][0] + i) } });
    if (role === 'mask') {                       // a token sees itself and what came before it
      const [w, h] = size(box), m = new Float32Array(w * h), first = s.at + (ne[1] === 1 ? s.count - 1 : box[1][0]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = box[0][0] + x <= first + y ? 0 : -Infinity;
      return this.emit({ type, ne: size(box), leaf: { bytes: m } });
    }
    if (s.inputs?.[name]) {
      const all = this.emit({ type, ne, leaf: { bytes: unb64(s.inputs[name]) } });
      return this.sub(all, box);
    }
    throw new Error(`input ${name}`);
  }
  // numbers that somebody else's piece answers for
  given(t, box) {
    const n = this.nodes[t.node], tok = t.rows === 'token', axis = tok ? t.axis : 4;
    const low = n.ne.slice(0, axis), rows = tok ? box[axis] : [0, 1], b = box.slice(0, axis);
    let h = b.length - 1; while (h > 0 && b[h][1] - b[h][0] === 1) h--;
    const flat = b.slice(0, h).every((x, k) => isFull(x, low[k]));
    const unit = prod(low.slice(0, h)), base = b.slice(h + 1).reduce((o, [a], k) => o + a * prod(low.slice(0, h + 1 + k)), 0);
    const cols = flat ? [base + b[h][0] * unit, base + b[h][1] * unit] : [0, t.D];
    const at = tok ? this.step.at + rows[0] : this.step.answer;
    const got = (ne) => this.emit({ type: t.type, ne, leaf: { table: t, rows: [at, at + rows[1] - rows[0]], cols } });
    if (flat) return got(size(box));
    const whole = got(tok ? [...low, rows[1] - rows[0], 1, 1, 1].slice(0, 4) : n.ne);
    return this.sub(whole, tok ? box.map((x, k) => (k === axis ? [0, rows[1] - rows[0]] : x)) : box);
  }
  // the running memory: position c is row c of its table; what is not visible yet is left at zero (the mask takes it out)
  memory(t, n, box) {
    const e = this.esize(t.type), kv = this.graph.leaves[t.cache].ne[1], ne = size(box);
    const steps = n.nb.map((nb, k) => { const s = nb / e; return ne[k] === 1 && n.ne[k] === 1 ? [0, 0] : t.turned ? (s < kv ? [s, 0] : [0, s / kv]) : s < t.D ? [0, s] : [s / t.D, 0]; });
    const o = n.off / e, first = t.turned ? [o % kv, Math.floor(o / kv)] : [Math.floor(o / t.D), o % t.D];
    for (let k = 0; k < 4; k++) { first[0] += box[k][0] * steps[k][0]; first[1] += box[k][0] * steps[k][1]; }
    return this.emit({ type: t.type, ne, leaf: { table: t, first, steps, seen: this.seen } });
  }
  // the box of the source that holds a box of the reshaped tensor. Axes are matched in groups with the same product.
  reshape(r, to, box) {
    const from = this.info(r).ne, src = [null, null, null, null], out = [...box], mid = [...box];
    let i = 0, j = 0;
    while (i < 4 || j < 4) {
      let a = i, b = j, p = from[i] ?? 1, q = to[j] ?? 1; i++; j++;
      while (p !== q) { if (p < q) p *= from[i++]; else q *= to[j++]; }
      while (i < 4 && from[i] === 1 && (to[j] ?? 1) !== 1) i++;       // spare ones stay with the group before
      while (j < 4 && to[j] === 1 && (from[i] ?? 1) !== 1) j++;
      const F = from.slice(a, i), D = box.slice(b, j), TT = to.slice(b, j);
      let h = D.length - 1; while (h > 0 && D[h][1] - D[h][0] === 1) h--;
      let lo = 0, hi = prod(TT), exact = D.slice(0, h).every((x, k) => isFull(x, TT[k]));
      if (exact && D.length) { const u = prod(TT.slice(0, h)), o = D.slice(h + 1).reduce((s, [x], k) => s + x * prod(TT.slice(0, h + 1 + k)), 0); lo = o + D[h][0] * u; hi = o + D[h][1] * u; }
      // the same stretch on the source's axes
      const S = F.map((n) => [0, n]);
      if (F.length) {
        let k = F.length - 1; while (k > 0 && F[k] === 1) k--;
        const u = prod(F.slice(0, k)), whole = lo === 0 && hi === prod(F);
        if (whole) { /* all of it */ } else if (lo % u === 0 && hi % u === 0) S[k] = [lo / u, hi / u]; else { exact = false; }
      }
      S.forEach((x, k) => { src[a + k] = x; });
      if (exact) D.forEach((x, k) => { mid[b + k] = [0, x[1] - x[0]]; out[b + k] = [0, x[1] - x[0]]; });
      else D.forEach((x, k) => { mid[b + k] = [0, TT[k]]; });
    }
    const m = this.ref(r, src);
    return this.sub(this.shape(m, size(mid)), out);
  }
  node(i, box) {
    const n = this.nodes[i], t = this.table.get(i);
    if (t && i !== this.root) { if (t.cache) throw new Error('the running memory is read through a view'); return this.given(t, box); }
    const ne = size(box), src = n.src;
    const op = (srcs, dims = ne, extra = {}) => this.emit({ op: n.op, type: n.type, ne: dims, params: n.params, src: srcs.map((m) => (m ? m.at : -1)), ...extra });
    if (n.op === 'VIEW' && typeof n.of === 'string' && n.of.startsWith('c:')) return this.memory(this.cache.get(n.of), n, box);
    if (n.op === 'VIEW' && typeof n.of === 'number' && this.table.get(n.of)?.cache) return this.memory(this.table.get(n.of), n, box);
    if (n.op === 'RESHAPE' || (n.op === 'VIEW' && !n.off && same(n.nb, this.packed(n.type, n.ne)) && prod(n.ne) === prod(this.info(src[0]).ne))) return this.reshape(src[0], n.ne, box);
    if (n.op === 'VIEW') {                       // a plain stretch of a tensor that has the same first axes
      const b = this.info(src[0]), rel = n.off - (typeof src[0] === 'number' && this.nodes[src[0]].of !== undefined ? this.nodes[src[0]].off : 0);
      let o = rel; const at = [0, 0, 0, 0];
      for (let k = 3; k >= 0; k--) { at[k] = Math.floor(o / b.nb[k]); o %= b.nb[k]; if (at[k] >= b.ne[k]) throw new Error(`view ${n.name}`); }
      const src4 = b.ne.map(() => null), order = [];
      for (let k = 0; k < 4; k++) if (n.ne[k] > 1) { const a = b.nb.findIndex((x, q) => x === n.nb[k] && b.ne[q] > 1 && !order.includes(q)); if (a < 0) throw new Error(`view ${n.name}`); order.push(a); src4[a] = [at[a] + box[k][0], at[a] + box[k][1]]; }
      if (order.some((a, k) => k && a < order[k - 1]) || o) throw new Error(`view ${n.name}`);
      return this.shape(this.ref(src[0], src4.map((x, k) => x ?? [at[k], at[k] + 1])), ne);
    }
    if (n.op === 'PERMUTE' || n.op === 'TRANSPOSE') {
      const ax = n.op === 'TRANSPOSE' ? [1, 0, 2, 3] : [0, 1, 2, 3].map((k) => n.params[k] ?? 0);
      const m = this.ref(src[0], ax.map((a) => box[a])), nb = this.packed(m.type, m.ne), to = [0, 0, 0, 0];
      ax.forEach((a, k) => { to[a] = nb[k]; });
      return this.strided(m, ne, to, 0);
    }
    if (['CONT', 'CPY', 'DUP'].includes(n.op)) { const m = this.reshape(src[0], n.ne, box); return m.type === n.type ? m : op([m]); }
    if (n.op === 'GET_ROWS') {
      if (typeof src[1] !== 'string') throw new Error('rows chosen by a step');
      if (roleOf(this.graph, src[1]) === 'rows') {
        const [row, more] = new Int32Array(unb64(this.step.inputs[src[1].slice(2)]).buffer); if (more !== undefined) throw new Error('several rows chosen');
        return this.ref(src[0], [box[0], [row, row + 1], [0, 1], [0, 1]]);
      }
      const w = this.info(src[0]), list = this.plan.tokens.slice(this.step.at + box[1][0], this.step.at + box[1][1]);
      const a = this.emit({ type: w.type, ne: [w.ne[0], list.length, 1, 1], leaf: { weight: src[0].slice(2), list, each: w.ne[0] } });
      const m = op([a, this.iota(list.length, 'i32')], [w.ne[0], list.length, 1, 1]);
      return this.sub(m, [box[0], [0, list.length], [0, 1], [0, 1]]);
    }
    if (n.op === 'MUL_MAT') {
      const a = this.info(src[0]), b = this.info(src[1]);
      // one matrix of a serves r of b (heads that share their keys and values): whole groups, or one b at a time
      const share = (k) => { const r = n.ne[k] / a.ne[k], [x, y] = box[k]; if (y - x > 1 && (x % r || y % r)) throw new Error('heads'); return [Math.floor(x / r), Math.ceil(y / r)]; };
      return op([this.ref(src[0], [[0, a.ne[0]], box[0], share(2), share(3)]), this.ref(src[1], [[0, b.ne[0]], box[1], box[2], box[3]])]);
    }
    const wide = [[0, n.ne[0]], ...box.slice(1)], cut = (m) => this.sub(m, [box[0], ...ne.slice(1).map((x) => [0, x])]);
    if (n.op === 'RMS_NORM' || n.op === 'NORM') return cut(op([this.ref(src[0], wide)], size(wide)));
    if (n.op === 'SOFT_MAX') { const m = src[1] != null ? this.info(src[1]) : null; return cut(op([this.ref(src[0], wide), m && this.ref(src[1], [[0, m.ne[0]], box[1], m.ne[2] === 1 ? [0, 1] : box[2], [0, 1]])], size(wide))); }
    if (n.op === 'ROPE') return cut(op([this.ref(src[0], wide), this.ref(src[1], [box[2], [0, 1], [0, 1], [0, 1]]), src[2] != null ? this.ref(src[2], full(this.info(src[2]).ne)) : null], size(wide)));
    if (EACH.has(n.op)) return op(src.map((r, k) => { if (r === null) return null; const b = this.info(r).ne; return this.ref(r, box.map((x, d) => (k && b[d] === 1 ? [0, 1] : x))); }));
    throw new Error(`step ${n.op}`);
  }
  iota(n, type) { return this.emit({ type, ne: [n, 1, 1, 1], leaf: { bytes: type === 'i64' ? new BigInt64Array(n).map((_, i) => BigInt(i)) : new Int32Array(n).map((_, i) => i) } }); }

  // cols [c0, c1) of the rows [lo, hi) (counted inside this step) of a table
  make(t, [c0, c1], [lo, hi]) {
    this.root = t.node; this.seen = this.step.at + (t.rows === 'token' ? hi : this.step.count);
    const n = this.nodes[t.node], w = c1 - c0, h = hi - lo;
    if (t.cache) {
      let r = n.src[0]; while (typeof r === 'number' && prod(this.info(r).ne) === t.D * this.step.count && ['RESHAPE', 'VIEW'].includes(this.nodes[r].op) && !this.nodes[r].off) r = this.nodes[r].src[0];
      const m = this.reshape(r, [t.D, this.step.count, 1, 1], [[c0, c1], [lo, hi], [0, 1], [0, 1]]);
      const ne = t.turned ? [1, w * h, 1, 1] : [w, h, 1, 1];
      this.emit({ op: 'SET_ROWS', type: t.type, ne, params: n.params, src: [this.shape(m, ne).at, this.iota(ne[1], 'i64').at] });
      return this.prog;
    }
    const axis = t.rows === 'token' ? t.axis : 4, box = full(n.ne), low = n.ne.slice(0, axis);
    if (axis < 4) box[axis] = [lo, hi];
    if (w !== t.D) { let k = low.length - 1; while (k > 0 && low[k] === 1) k--; const u = prod(low.slice(0, k)); if (c0 % u || c1 % u) throw new Error('tile'); box[k] = [c0 / u, c1 / u]; }
    const m = this.node(t.node, box);
    if (m.at !== this.prog.length - 1) throw new Error('the last step is not the piece');
    return this.prog;
  }
}

// ---- the pieces of a plan. A piece is one tile (a stretch of columns) of ROWS rows of one table.
export function layout(plan) {
  let leaf = 0, byte = 0;
  const e = { f32: 4, f16: 2 };
  for (const t of plan.tables) {
    t.n = t.rows === 'token' ? plan.positions : plan.answers;
    t.size = e[t.type]; t.blocks = Math.ceil(t.n / ROWS); t.tiles = Math.ceil(t.D / t.tile); t.leaf = leaf; t.byte = byte;
    leaf += t.blocks * t.tiles; byte += t.n * t.D * t.size;
  }
  plan.leaves = leaf; plan.bytes = byte;
  return plan;
}
export function piece(plan, id) {
  const t = plan.tables.find((x) => id < x.leaf + x.blocks * x.tiles), k = id - t.leaf, block = Math.floor(k / t.tiles), tile = k % t.tiles;
  const rows = [block * ROWS, Math.min(t.n, block * ROWS + ROWS)], cols = [tile * t.tile, Math.min(t.D, tile * t.tile + t.tile)];
  const parts = [];
  for (const s of plan.steps) {
    if (t.rows === 'answer') { if (s.answer >= rows[0] && s.answer < rows[1]) parts.push({ s, lo: 0, hi: 1, at: s.answer }); continue; }
    const lo = Math.max(rows[0], s.at), hi = Math.min(rows[1], s.at + s.count);
    if (lo < hi) parts.push({ s, lo: lo - s.at, hi: hi - s.at, at: lo });
  }
  return { id, t, block, tile, rows, cols, programs: parts.map((p) => { const c = new Cone(plan, p.s); return { at: p.at, rows: p.hi - p.lo, prog: c.make(t, cols, [p.lo, p.hi]) }; }) };
}
// what a piece reads: whole blocks of tables, stretches of weights
export function needs(p) {
  const blocks = new Map(), weights = new Map();
  for (const { prog } of p.programs) for (const x of prog) if (x.leaf) {
    const l = x.leaf;
    if (l.table) {
      const [a, b] = l.rows ?? [0, Math.min(l.seen, l.table.n)];
      for (let k = Math.floor(a / ROWS); k * ROWS < b; k++) blocks.set(`${l.table.leaf}:${k}`, { t: l.table, block: k });
    } else if (l.weight) weights.set(`${l.weight}:${l.list ?? [l.from, l.count]}`, l);
  }
  return { blocks: [...blocks.values()], weights: [...weights.values()] };
}

// how many multiplications of the big tables of numbers are in a piece
export function multiplications(p) {
  let n = 0;
  for (const { prog } of p.programs) for (const x of prog) if (x.op === 'MUL_MAT') n += prod(x.ne) * prog[x.src[0]].ne[0];
  return n;
}

// ---- doing a piece again
export class Runner {
  constructor(M) {
    this.M = M; const names = (p) => new Map(M.UTF8ToString(p).split(',').map((s, i) => [s, i]));
    this.ops = names(M._yp_ops()); this.types = names(M._yp_types());
  }
  row(type, n) { return this.M._yp_row(this.types.get(type), n); }
  // block(t, k): the bytes of rows [k * ROWS, ...) of a table; weight(leaf): the bytes of a stretch of the weights
  run(p, block, weight) {
    const { M } = this, { t, cols, rows } = p, w = (cols[1] - cols[0]) * t.size, out = new Uint8Array(w * (rows[1] - rows[0]));
    for (const { at, prog } of p.programs) {
      const N = prog.length, W = 33, head = M._malloc(N * W * 4), held = [head];
      prog.forEach((x, i) => {
        let ptr = 0;
        if (x.leaf) { const b = this.bytes(x, block, weight); ptr = M._malloc(b.length + 64); held.push(ptr); ptr = Math.ceil(ptr / 32) * 32; M.HEAPU8.set(b, ptr); }
        const h = head / 4 + i * W, H = M.HEAP32;
        H[h] = this.ops.get(x.op); H[h + 1] = this.types.get(x.type);
        for (let k = 0; k < 4; k++) { H[h + 2 + k] = x.ne[k]; H[h + 6 + k] = x.nb?.[k] ?? 0; H[h + 26 + k] = x.src[k] ?? -1; }
        for (let k = 0; k < 16; k++) H[h + 10 + k] = x.params[k] ?? 0;
        H[h + 30] = x.view; H[h + 31] = x.offs; H[h + 32] = ptr;
      });
      const n = M._yp_run(head, N);
      if (n < 0) throw new Error(`run ${n}`);
      out.set(M.HEAPU8.subarray(M._yp_out(), M._yp_out() + n), (at - rows[0]) * w);
      held.forEach((x) => M._free(x));
    }
    return out;
  }
  bytes(x, block, weight) {
    const l = x.leaf;
    if (l.bytes) return new Uint8Array(l.bytes.buffer, l.bytes.byteOffset, l.bytes.byteLength);
    if (l.weight) return weight(l, x.type);
    const { table: t } = l, S = t.size, R = t.D * S;
    if (l.rows) {
      const w = (l.cols[1] - l.cols[0]) * S, out = new Uint8Array(w * (l.rows[1] - l.rows[0]));
      for (let r = l.rows[0]; r < l.rows[1]; r++) { const b = block(t, Math.floor(r / ROWS)), o = (r % ROWS) * R + l.cols[0] * S; out.set(b.subarray(o, o + w), (r - l.rows[0]) * w); }
      return out;
    }
    const A = S === 2 ? Uint16Array : Uint32Array, out = new A(prod(x.ne)), [n0, n1, n2, n3] = x.ne, st = l.steps, cache = [];
    let o = 0;
    for (let d = 0; d < n3; d++) for (let c = 0; c < n2; c++) for (let b = 0; b < n1; b++) for (let a = 0; a < n0; a++, o++) {
      const row = l.first[0] + a * st[0][0] + b * st[1][0] + c * st[2][0] + d * st[3][0];
      if (row >= l.seen) continue;
      const k = Math.floor(row / ROWS), v = (cache[k] ??= (() => { const q = block(t, k); return new A(q.buffer, q.byteOffset, q.byteLength / S); })());
      out[o] = v[(row - k * ROWS) * t.D + l.first[1] + a * st[0][1] + b * st[1][1] + c * st[2][1] + d * st[3][1]];
    }
    return new Uint8Array(out.buffer);
  }
}
// the bytes of one tile out of a block of whole rows
export function tileOf(t, b, tile) {
  const R = t.D * t.size, o = tile * t.tile * t.size, w = Math.min(t.D - tile * t.tile, t.tile) * t.size, n = b.length / R, out = new Uint8Array(n * w);
  for (let r = 0; r < n; r++) out.set(b.subarray(r * R + o, r * R + o + w), r * w);
  return out;
}

// ---- from the last numbers to the words: their fingerprint is the one that was signed, and the token that was written is the most
// likely one, unless the form of the answer (its grammar) left that one out
export function answerOf(plan, block, sha) {
  const t = plan.tables[plan.tables.length - 1], h = sha(), r = plan.response; let top = 0; const other = [];
  for (let k = 0; k < t.blocks; k++) {
    const b = block(t, k), v = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); h.update(b);
    for (let i = 0; i * t.D < v.length; i++) { let m = 0; const o = i * t.D; for (let j = 1; j < t.D; j++) if (v[o + j] > v[o + m]) m = j; if (m === r.tokens[k * ROWS + i]) top++; else other.push(k * ROWS + i); }
  }
  return { same: h.hex() === r.logits_sha256, top, other };
}

// ---- where a tensor is inside a GGUF file
export function gguf(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), dec = new TextDecoder(); let o = 0;
  const u32 = () => (o += 4, v.getUint32(o - 4, true)), u64 = () => (o += 8, Number(v.getBigUint64(o - 8, true))), str = () => { const n = u64(); o += n; return dec.decode(buf.subarray(o - n, o)); };
  const fix = [1, 1, 2, 2, 4, 4, 4, 1, 0, 0, 8, 8, 8];
  const val = (t) => { if (t === 8) return str(); if (t === 9) { const e = u32(), n = u64(); for (let i = 0; i < n; i++) if (fix[e]) o += fix[e]; else val(e); return null; } o += fix[t]; return t === 4 ? v.getUint32(o - 4, true) : null; };
  if (u32() !== 0x46554747) throw new Error('not a GGUF file');
  u32(); const nt = u64(), nk = u64(); let align = 32;
  for (let i = 0; i < nk; i++) { const k = str(), x = val(u32()); if (k === 'general.alignment') align = x; }
  const out = {};
  for (let i = 0; i < nt; i++) { const k = str(), n = u32(), ne = []; for (let d = 0; d < n; d++) ne.push(u64()); out[k] = { type: u32(), ne, at: u64() }; }
  const base = Math.ceil(o / align) * align;
  for (const k in out) out[k].at += base;
  return { tensors: out, header: base };
}
