// SPDX-License-Identifier: Apache-2.0
// What the page asks of this phone or computer, off the page's own thread: check the signed record, fetch what one piece needs,
// do the piece again and compare its fingerprint.
import { ROWS, Runner, answerOf, layout, multiplications, needs, piece, tileOf } from './pieces.mjs'
import { checkBundle } from './js/attested_judge.js'

const post = (m) => postMessage(m), hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const digest = async (b) => hex(await crypto.subtle.digest('SHA-256', b)), unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), text = (b) => new TextDecoder().decode(b)
const S = { a: null, plan: null, leaves: null, run: null, url: null, blocks: new Map(), small: new Map(), last: null, bytes: 0 }

async function get (url, range, want) {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url, range ? { headers: { range: `bytes=${range[0]}-${range[0] + range[1] - 1}` } } : {})
      if (range ? r.status !== 206 : !r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status })
      const b = new Uint8Array(await r.arrayBuffer()); if (want !== undefined && b.length !== want) throw new Error(`${b.length} bytes came, not ${want}`)
      S.bytes += b.length; post({ ev: 'bytes', n: b.length }); return [b, r.url]
    } catch (e) { if (k > 4 || (e.status >= 400 && e.status < 500 && e.status !== 429 && !range)) throw e; if (range) S.url = null; await new Promise((ok) => setTimeout(ok, 700 * k * k)); if (range && url !== S.a.model.url) url = S.a.model.url }
  }
}
const leafOf = (id) => hex(S.leaves.subarray(id * 32, id * 32 + 32))

async function open () {
  const a = JSON.parse(text((await get('./answer.json'))[0])), plan = (await get('./plan.json'))[0], leaves = (await get('./leaves.bin'))[0]
  if (await digest(plan) !== a.plan_sha256 || await digest(leaves) !== a.leaves_sha256) throw new Error('the list of pieces is not the one answer.json names')
  S.a = a; S.plan = layout(JSON.parse(text(plan))); S.leaves = leaves
  if (S.plan.leaves !== a.pieces) throw new Error('the number of pieces')
  S.run = new Runner(await (await import('./modules/yoriai-piece.mjs')).default())
  return { answer: a, plan: S.plan }
}
// the signed record, checked as js/attested_judge.js checks it, and that it speaks of this answer: the words that went in, the
// words that came out, and the fingerprint of the last numbers
async function sign () {
  const { a, plan } = S, b = JSON.parse(text((await get('./bundle.json'))[0])), p = JSON.parse(text((await get('./check_policy.json'))[0]))
  const v = await checkBundle(b, p), r = b.records.find((x) => x.seq === a.answer.seq), e = b.exchanges.find((x) => x.seq === a.answer.seq), w = b.records[0].body.weights
  const req = unb64(e.request_b64), res = unb64(e.response_b64), j = JSON.parse(text(res)), q = plan.response
  const words = await digest(new Uint8Array(new Int32Array(plan.tokens.slice(0, q.prompt_tokens)).buffer))
  const ok = v.verdict === 'VERIFIED' && r.kind === 'answer' && r.body.item === a.answer.item && await digest(req) === r.body.request_sha256 && await digest(res) === r.body.response_sha256 &&
    w.sha256 === a.model.sha256 && w.url === a.model.url && j.portable.prompt_tokens_sha256 === words && j.portable.logits_sha256 === q.logits_sha256 &&
    String(j.portable.tokens) === String(q.tokens) && String(plan.tokens.slice(q.prompt_tokens)) === String(q.tokens.slice(0, -1))
  return { ok, checks: v.checks.filter((c) => c[1] === 'pass').length, block: r.body.block.height, image: p.enclave.image_digests[0], logits: q.logits_sha256 }
}

// numbers other pieces answer for: whole rows of a table, each tile compared with its fingerprint as it arrives
async function block (t, k) {
  const key = `${t.leaf}:${k}`; if (S.blocks.has(key)) return S.blocks.get(key)
  const R = t.D * t.size, n = Math.min(t.n, (k + 1) * ROWS) - k * ROWS, at = t.byte + k * ROWS * R, part = S.a.numbers.parts.find((p) => at >= p.at && at < p.at + p.bytes), out = new Uint8Array(n * R), STEP = 1 << 22
  await Promise.all([...Array(Math.ceil(out.length / STEP)).keys()].map(async (i) => { const len = Math.min(STEP, out.length - i * STEP); out.set((await get(`./v/${part.name}/${at - part.at + i * STEP}-${len}`, null, len))[0], i * STEP) }))
  for (let i = 0; i < t.tiles; i++) if (await digest(tileOf(t, out, i)) !== leafOf(t.leaf + k * t.tiles + i)) throw new Error('the numbers that came are not the recorded ones')
  S.blocks.set(key, out); while (S.blocks.size > 24) S.blocks.delete(S.blocks.keys().next().value)
  return out
}
// weights: straight from the maker's page, at the place the file's own table of contents gives
async function stretch (at, len) {
  const [b, u] = await get(S.url ?? S.a.model.url, [at, len], len); S.url = u; return b
}
async function weight (l) {
  const t = S.plan.weights[l.weight], w = S.run.row(t.type, l.each)
  if (!l.list) { const key = `${l.weight}:${l.from}`, b = S.small.get(key) ?? await stretch(t.at + l.from * w, l.count * w); if (l.each === 1) S.small.set(key, b); return b }
  const out = new Uint8Array(w * l.list.length), rows = [...new Set(l.list)], got = new Map(); let i = 0
  await Promise.all([...Array(6)].map(async () => { while (i < rows.length) { const x = rows[i++]; got.set(x, await stretch(t.at + x * w, w)) } }))
  l.list.forEach((x, k) => out.set(got.get(x), k * w)); return out
}
const key = (l) => `${l.weight}:${l.list ?? [l.from, l.count]}`

async function one ({ id }) {
  const t0 = performance.now(), b0 = S.bytes, p = piece(S.plan, id), n = needs(p), blocks = new Map(), weights = new Map()
  if (n.weights.length) await stretchFirst(n.weights[0])
  await Promise.all([...n.blocks.map(async (x) => blocks.set(`${x.t.leaf}:${x.block}`, await block(x.t, x.block))), ...n.weights.map(async (l) => weights.set(key(l), await weight(l)))])
  const t1 = performance.now(), out = S.run.run(p, (t, k) => blocks.get(`${t.leaf}:${k}`), (l) => weights.get(key(l))), t2 = performance.now()
  const got = await digest(out), want = leafOf(id); S.last = { p, blocks, weights, out }
  return { id, same: got === want, got, want, fetched: S.bytes - b0, wait: (t1 - t0) / 1000, seconds: (t2 - t1) / 1000, numbers: out.length / p.t.size, times: multiplications(p) }
}
// the first request finds out where the maker keeps the file; the others go straight there
async function stretchFirst () { if (!S.url) await stretch(0, 4) }

// the last piece once more, with one bit of what went in turned over
async function flip () {
  const { p, blocks, weights, out } = S.last, big = [...weights].filter(([k, b]) => b.length > 1 << 16)
  for (let i = 0; i < 40; i++) {
    const pick = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n, from = big.length ? weights : blocks, keys = big.length ? big.map((x) => x[0]) : [...blocks.keys()], k = keys[pick(keys.length)], b = from.get(k).slice()
    const at = big.length ? pick(b.length) : pick(b.length / 2) * 2 + 1, bit = big.length ? pick(8) : pick(2); b[at] ^= 1 << bit
    const o = S.run.run(p, (t, x) => (k === `${t.leaf}:${x}` ? b : blocks.get(`${t.leaf}:${x}`)), (l) => (k === key(l) ? b : weights.get(key(l))))
    const A = p.t.size === 2 ? Uint16Array : Uint32Array, u = new A(o.buffer), v = new A(out.buffer); let n = 0; for (let x = 0; x < u.length; x++) if (u[x] !== v[x]) n++
    if (n) return { bits: [...weights.values(), ...blocks.values()].reduce((s, x) => s + x.length * 8, 0), changed: n, of: u.length, got: await digest(o), want: leafOf(p.id) }
  }
  return null
}
// the last numbers: their fingerprint is the signed one, and they say which word came next
async function end () {
  const t = S.plan.tables[S.plan.tables.length - 1], bs = []; for (let k = 0; k < t.blocks; k++) bs.push(await block(t, k))
  const all = new Uint8Array(bs.reduce((s, b) => s + b.length, 0)); let o = 0; for (const b of bs) { all.set(b, o); o += b.length }
  const h = await digest(all), r = answerOf(S.plan, (x, k) => bs[k], () => ({ update () {}, hex: () => h })); S.blocks.clear()
  return { ...r, got: h, want: S.plan.response.logits_sha256, words: S.plan.answers }
}
const DO = { open, sign, one, flip, end }
onmessage = async ({ data }) => { try { post({ id: data.id, value: await DO[data.cmd](data.arg ?? {}) }) } catch (e) { post({ id: data.id, error: String(e?.message ?? e) }) } }
