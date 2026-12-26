// SPDX-License-Identifier: Apache-2.0
// Writes down the numbers between the steps of one answer, cuts them into pieces and takes the fingerprint of every piece.
//
//   node pieces/trace.mjs MODEL.gguf BUNDLE.json SEQ OUT      a signed answer: the bundle of an attested judge, and the record
//   node pieces/trace.mjs MODEL.gguf REQUEST.json - OUT       any request
//
// The answer has to come out as it was signed, down to the fingerprint of the logits, or nothing is written.
// OUT gets plan.json (the steps and the sizes), leaves.bin (32 bytes a piece), values.bin (the numbers, about 1 GB) and words.json (the
// text of the tokens, for people).
import { createHash } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readFileSync, readSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Cone, ROWS, choose, gguf, layout, roleOf, tileOf } from './pieces.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), LIMIT = 1.3 * 2 ** 20            // bytes of weights in a piece, at most
const sha = (b) => createHash('sha256').update(b).digest('hex')
const i32 = (b) => [...new Int32Array(new Uint8Array(b).buffer)], f32 = (b) => new Float32Array(new Uint8Array(b).buffer), i64 = (b) => new BigInt64Array(new Uint8Array(b).buffer)
const hold = (x, what) => { if (!x) throw new Error(what) }
const read = (f, at, n) => { const b = Buffer.allocUnsafe(n); for (let k = 0; k < n;) { const r = readSync(f, b, k, n - k, at + k); hold(r > 0, 'the file ends too early'); k += r } return b }

export async function trace (model, request, out, { signed = null, dir = join(HERE, 'modules'), wide = statSync(model).size > 3e9, say = () => {} } = {}) {
  let onGraph, onValue, onInput
  hold(!wide || Number(process.versions.node.split('.')[0]) >= 24, 'a file above 3 GB needs Node.js 24 or later')
  const make = (await import(pathToFileURL(resolve(dir, `yoriai-trace${wide ? '64' : ''}.mjs`)))).default      // 32-bit memory ends at 4 GB
  const M = await make({ printErr: (s) => say(s), onGraph: (s) => onGraph(JSON.parse(s)), onValue: (...a) => onValue(...a), onInput: (...a) => onInput(...a) })
  M.FS.mkdir('/model'); M.FS.mount(M.FS.filesystems.NODEFS, { root: resolve(dirname(model)) }, '/model')
  const rc = M.ccall('yj_load', 'number', ['string', 'number', 'number'], ['/model/' + basename(model), 1, 4096]); hold(rc === 0, `the model did not load (${rc})`)
  say('the model is loaded')

  // 1. the shape of the graph, from a few tokens, and which numbers are kept
  const PROBE = 7; let shape
  onGraph = (g) => { shape = g }
  const nodes = M.ccall('yt_shape', 'number', ['number'], [PROBE]); hold(nodes > 0, 'the shape of the graph')
  const tables = choose(shape, PROBE), table = new Map(tables.map((t) => [t.node, t]))
  const w = M.ccall('yt_want', 'number', ['number'], [nodes]), want = typeof w === 'bigint' ? Number(w) : w >>> 0; for (const t of tables) M.HEAPU8[want + t.node] = 1
  say(`${nodes} steps in the graph, the numbers after ${tables.length} of them are kept`)

  // 2. the answer. The kept numbers go to a file in the order they appear
  mkdirSync(out, { recursive: true })
  const spoolName = join(out, 'spool'), spool = openSync(spoolName, 'w+'), graphs = [], keys = new Map(), steps = [], tokens = [], kept = []
  let end = 0, inputs = {}, mine = []
  const alike = (a, b) => a.nodes.length === b.nodes.length && a.nodes.every((n, i) => n.op === b.nodes[i].op && JSON.stringify(n.src) === JSON.stringify(b.nodes[i].src))
  onInput = (name, p, n) => { (inputs[name] ??= []).push(Buffer.from(M.HEAPU8.subarray(p, p + n))) }
  onValue = (node, p, n) => {
    for (let k = 0; k < n;) k += writeSync(spool, M.HEAPU8, p + k, n - k, end + k)
    mine.push([node, end, n]); end += n
    if (node === nodes - 1) { kept.push(mine); mine = [] }
  }
  onGraph = (g) => {          // comes with the last step of the graph
    hold(alike(g, shape), 'the graph of a step has another shape')
    const key = sha(JSON.stringify(g)); if (!keys.has(key)) { keys.set(key, graphs.length); graphs.push(g) }
    const role = (k) => roleOf(g, 'i:' + k), tk = i32(inputs[Object.keys(inputs).find((k) => role(k) === 'tokens')][0]), at = tokens.length, s = { graph: keys.get(key), at, count: tk.length, answer: steps.length }, given = {}
    tokens.push(...tk)
    // what this step was given has to be what the rules of pieces.mjs say. What they do not cover is written into the plan
    const RULE = {
      tokens: (b) => hold(String(i32(b)) === String(tk), 'tokens'), positions: (b) => hold(i32(b).every((x, i) => x === at + i), 'positions'), unused: () => {}, cells: () => {},
      mask: (b, name) => { const [w, h] = g.leaves['i:' + name].ne, first = at + (h === 1 ? tk.length - 1 : 0); f32(b).forEach((x, i) => hold(x === (i % w <= first + Math.floor(i / w) ? 0 : -Infinity), `the mask ${name}`)) },
      rows: (b, name) => { hold(b.length === 4, `${name} chooses several rows`); given[name] = b.toString('base64') }, given: (b, name) => { given[name] = b.toString('base64') }
    }
    for (const [name, list] of Object.entries(inputs)) { if (role(name) !== 'mask') hold(list.every((b) => b.equals(list[0])), `two inputs called ${name}`); for (const b of list) RULE[role(name)](b, name) }
    for (const t of tables) if (t.cache) {
      const kv = g.leaves[t.cache].ne[1]
      for (const b of inputs[g.nodes[t.node].src[1].slice(2)]) i64(b).forEach((x, i) => hold(Number(x) === (t.turned ? (i % t.D) * kv + at + Math.floor(i / t.D) : at + i), 'where the running memory is written'))
    }
    if (Object.keys(given).length) s.inputs = given
    steps.push(s); inputs = {}
  }
  const t0 = Date.now(), res = JSON.parse(M.ccall('yj_ask', 'string', ['string'], [request])); hold(!res.error, res.error)
  hold(kept.length === steps.length, 'steps')
  say(`answered in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${res.prompt_tokens} tokens read, ${res.completion_tokens} written, ${end} bytes kept`)
  if (signed) {
    const p = signed.portable, m = signed.choices[0]
    hold(res.logits_sha256 === p.logits_sha256 && res.prompt_tokens_sha256 === p.prompt_tokens_sha256 && String(res.tokens) === String(p.tokens) && res.content === m.message.content, 'this is not the signed answer')
    say(`it is the signed answer, down to the fingerprint of the logits ${res.logits_sha256}`)
  }
  // an answer that was cut at its limit has one more step, whose numbers nobody read
  while (steps.length > res.completion_tokens) { tokens.length = steps.pop().at; kept.pop() }
  hold(sha(Buffer.from(new Int32Array(tokens.slice(0, res.prompt_tokens)).buffer)) === res.prompt_tokens_sha256 && String(tokens.slice(res.prompt_tokens)) === String(res.tokens.slice(0, -1)), 'tokens')

  // 3. the plan: the steps, the tables, where the weights are in the file, and how wide a piece is
  const f = openSync(model, 'r'); let g; for (let n = 1 << 24; ; n *= 2) { const b = Buffer.alloc(n); readSync(f, b, 0, n, 0); try { g = gguf(b); break } catch (e) { if (n > 1 << 28) throw e } } closeSync(f)
  const weights = {}, row = {}
  for (const x of graphs) for (const k in x.leaves) if (k.startsWith('w:')) { const w = x.leaves[k], name = k.slice(2), t = g.tensors[name]; hold(t && String(t.ne) === String(w.ne.slice(0, t.ne.length)), `weights ${name}`); weights[name] = { type: w.type, ne: t.ne, at: t.at }; row[name] = w.nb[1] }
  const plan = { format: 'yoriai-pieces-v1', rows: ROWS, positions: tokens.length, answers: steps.length, tokens, response: res, weights, tables, steps, graphs }
  for (const t of tables) for (const c of [t.D, ...[16384, 8192, 4096, 2048, 1024, 512, 256, 128, 64].filter((x) => x < t.D)]) {
    let w = 0
    try { for (const x of new Cone(plan, steps[0]).make(t, [0, c], [0, 1])) if (x.leaf?.weight && x.leaf.each > 1 && !x.leaf.list) w += row[x.leaf.weight] * x.leaf.count } catch (e) { if (e.message !== 'tile') throw e; continue }
    t.tile = c; if (w <= LIMIT) break
  }
  layout(plan)

  // 4. whole rows, table after table, and the fingerprint of every piece
  const values = openSync(join(out, 'values.bin'), 'w+')
  kept.forEach((list, i) => { for (const [node, at, n] of list) {
    const t = table.get(node), s = steps[i], [row, count] = t.rows === 'token' ? [s.at, s.count] : [s.answer, 1]
    hold(n === count * t.D * t.size, `${t.name}: ${n} bytes`); writeSync(values, read(spool, at, n), 0, n, t.byte + row * t.D * t.size)
  } })
  closeSync(spool); unlinkSync(spoolName)
  const leaves = Buffer.alloc(plan.leaves * 32), all = createHash('sha256')
  for (const t of plan.tables) for (let b = 0; b < t.blocks; b++) {
    const R = t.D * t.size, buf = read(values, t.byte + b * ROWS * R, (Math.min(t.n, (b + 1) * ROWS) - b * ROWS) * R); all.update(buf)
    for (let k = 0; k < t.tiles; k++) createHash('sha256').update(tileOf(t, buf, k)).digest().copy(leaves, (t.leaf + b * t.tiles + k) * 32)
  }
  closeSync(values); plan.values_sha256 = all.digest('hex')
  const text = JSON.stringify(plan); writeFileSync(join(out, 'leaves.bin'), leaves); writeFileSync(join(out, 'plan.json'), text)
  const words = tokens.map((t) => M.ccall('yt_text', 'string', ['number'], [t])); writeFileSync(join(out, 'words.json'), JSON.stringify(words)); M.ccall('yj_free', null, [], [])
  return { pieces: plan.leaves, bytes: plan.bytes, plan_sha256: sha(text), leaves_sha256: sha(leaves), values_sha256: plan.values_sha256, response: res }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [model, file, seq, out] = process.argv.slice(2), t0 = Date.now()
  if (!out) { console.error('usage: node pieces/trace.mjs MODEL.gguf BUNDLE.json SEQ OUT   or   MODEL.gguf REQUEST.json - OUT'); process.exit(2) }
  const text = readFileSync(file, 'utf8'); let request = text, signed = null
  if (seq !== '-') { const x = JSON.parse(text).exchanges.find((e) => e.seq === Number(seq)); hold(x, `no record ${seq}`); request = Buffer.from(x.request_b64, 'base64').toString(); signed = JSON.parse(Buffer.from(x.response_b64, 'base64')) }
  const r = await trace(model, request, out, { signed, say: (s) => console.error(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${s}`) })
  console.log(`PIECES_RECORDED ${r.pieces} pieces, ${r.bytes} bytes of numbers\nplan      ${r.plan_sha256}\npieces    ${r.leaves_sha256}\nnumbers   ${r.values_sha256}`)
  process.exit(0)
}
