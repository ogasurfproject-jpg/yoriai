// SPDX-License-Identifier: Apache-2.0
// Pieces of the signed answer from the public page, done on this computer without the model's file:
//
//   node pieces/remote.mjs [N] [--tell] [--end]       N pieces drawn here at random (5 when N is not given)
//        [--piece ID]...   these pieces    [--at URL] another page    [--record FOLDER] another record    [--dir FOLDER] where fetched records are kept
//   node pieces/remote.mjs [N] --marks                N marks that others left on the page's map, done again (5 when N is not given)
//        --mark NUMBER                                this mark, by its number on the list; may be given more than once
//        --since N:HEAD                               a head kept from before: the list up to mark N has to be the one it had
//   node pieces/remote.mjs [N] --any | --of JUDGE[/QUESTION]     pieces of the other 239 answers as well: any.mjs
//   node pieces/remote.mjs --numbers                  every number the page hands out, about 1 GB
//
// The list of pieces is the one in this repository (or FOLDER). The numbers come from the page, each compared with its fingerprint,
// and the weights from the maker's page, only the part each piece needs: 1 to 5 MB a piece. The signed record is checked first, and
// that it speaks of this answer. --end also fetches the last numbers (20 MB) and compares them with the signed fingerprint. Nothing is
// sent, unless --tell leaves a mark for each piece on the page's map (marks.mjs). In the npm package this is `npx yoriai pieces`.
// It ends with code 0 when every piece came out and the list is a signed one, 3 when every piece came out of a list that nobody signed
// (--record or --list with files of your own), 1 when a piece differs, 2 when it had to stop.
import { createHash, randomInt } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROWS, Runner, answerOf, layout, needs, piece, tileOf } from './pieces.mjs'
import { carries, draw as lot, link, read, start, write } from './marks.mjs'

// What does not check is Untrue, not an ordinary error: chain.mjs says CHAIN_BROKEN for it, and STOP only for a server that does not answer
export class Untrue extends Error { constructor (why) { super(why); this.name = 'Untrue' } }
const HERE = dirname(fileURLToPath(import.meta.url)), sha = (b) => createHash('sha256').update(b).digest('hex'), MB = (n) => (n / 1e6).toFixed(1) + ' MB'

// N different numbers below n, drawn on this computer: whoever hands out the numbers cannot know beforehand which piece is looked at
function draw (N, n) { const s = new Set(); while (s.size < Math.min(N, n)) s.add(randomInt(n)); return [...s] }

export const nameOf = (p) => `${p.t.name}, ${p.t.rows === 'token' ? 'tokens' : 'tokens of the answer'} ${p.rows[0] + 1} to ${p.rows[1]}`

// What a piece needs, over the net. where(part, at, len) says from which address its numbers come: [url] or [url, place] in a longer file.
// Every block of numbers is compared with its fingerprints here; the weights come from the maker's page, and only a piece shows whether they are right.
export function reach (a, plan, leaves, R, where, STEP = 1 << 22) {
  const near = new Map(), leaf = (i) => leaves.subarray(i * 32, i * 32 + 32).toString('hex'), key = (l) => `${l.weight}:${l.list ?? [l.from, l.count]}`; let bytes = 0
  async function get (url, place, len) {          // place undefined: the whole address. near: where a request for a part was sent on to
    for (let k = 1, part = place !== undefined; ; k++) {
      try {
        const r = await fetch(part ? near.get(url) ?? url : url, { headers: part ? { range: `bytes=${place}-${place + len - 1}` } : {} }); if (r.status !== (part ? 206 : 200)) throw new Error(`HTTP ${r.status}`)
        const b = new Uint8Array(await r.arrayBuffer()); if (b.length !== len) throw new Error(`${b.length} bytes came, not ${len}`); if (part) near.set(url, r.url); bytes += len; return b
      } catch (e) { near.delete(url); if (k > 5) throw new Error(`${new URL(url).host}: ${e.message}`); await new Promise((ok) => setTimeout(ok, 1000 * k * k)) }
    }
  }
  async function block (t, k) {
    const w = t.D * t.size, n = Math.min(t.n, (k + 1) * ROWS) - k * ROWS, at = t.byte + k * ROWS * w, p = a.numbers.parts.find((x) => at >= x.at && at < x.at + x.bytes), out = new Uint8Array(n * w)
    for (let o = 0; o < out.length; o += STEP) { const len = Math.min(STEP, out.length - o), [url, place] = where(p, at - p.at + o, len); out.set(await get(url, place, len), o) }
    for (let i = 0; i < t.tiles; i++) if (sha(tileOf(t, out, i)) !== leaf(t.leaf + k * t.tiles + i)) throw new Untrue('the numbers that came are not the recorded ones')
    return out
  }
  // the part of a tensor that a piece needs
  async function weight (l) {
    const t = plan.weights[l.weight], w = R.row(t.type, l.each); if (!l.list) return get(a.model.url, t.at + l.from * w, l.count * w)
    const o = new Uint8Array(w * l.list.length), rows = [...new Set(l.list)], got = new Map(); let i = 0
    await Promise.all([...Array(6)].map(async () => { while (i < rows.length) { const x = rows[i++]; got.set(x, await get(a.model.url, t.at + x * w, w)) } })); l.list.forEach((x, k) => o.set(got.get(x), k * w)); return o
  }
  // one piece with all it needs: `same`, whether its result is the recorded one, and `on`, what a mark with this lot carries
  async function fetched (id) {
    const p = piece(plan, id), n = needs(p), B = new Map(), W = new Map(), b0 = bytes, t0 = Date.now()
    if (!near.has(a.model.url) && n.weights.length) await get(a.model.url, 4, 4)
    await Promise.all([...n.blocks.map(async (x) => B.set(`${x.t.leaf}:${x.block}`, await block(x.t, x.block))), ...n.weights.map(async (l) => W.set(key(l), await weight(l)))])
    const B1 = (t, k) => B.get(`${t.leaf}:${k}`), W1 = (l) => W.get(key(l)), took = `${MB(bytes - b0)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`
    return { p, took, same: () => sha(R.run(p, B1, W1)) === leaf(id), on: (x) => carries(R, p, a.leaves_sha256, x, B1, W1) }
  }
  return { block, fetched, bytes: () => bytes }
}

// The last numbers of an answer, from which its words were read, against the fingerprint that was signed: the seam between the pieces and the words
export async function ending (plan, block) {
  const t = plan.tables[plan.tables.length - 1], bs = []; for (let k = 0; k < t.blocks; k++) bs.push(await block(t, k))
  const h = createHash('sha256'), r = answerOf(plan, (x, k) => bs[k], () => ({ update: (b) => h.update(b), hex: () => h.digest('hex') }))
  return { same: r.same, words: `the last numbers ${r.same ? 'have the signed fingerprint' : 'DO NOT HAVE THE SIGNED FINGERPRINT'}; ${r.top} of ${plan.response.tokens.length} tokens were the most likely one` }
}

// The signed record: the enclave's signature over the words that went in, the words that came out and the fingerprint of the last numbers.
// Returns {model, words, height}, or null when the answer is not of a pinned record.
export async function signed (a, plan, keep, say = console.log) {
  const { pinned, pins } = await import('../portable/repeat.mjs'), P = pins(), run = P.runs.find((r) => r.models.some((m) => m.bundle.path === a.answer.bundle)); if (!run) return null
  const file = async (p) => JSON.parse((await pinned(p, P.base, keep, say))[1]), b = await file(run.models.find((m) => m.bundle.path === a.answer.bundle).bundle), policy = await file(run.policy)
  const c = await (await import('../js/attested_judge.js')).checkBundle(b, policy), r = b.records.find((x) => x.seq === a.answer.seq), e = b.exchanges.find((x) => x.seq === a.answer.seq), w = b.records[0].body.weights
  const q = Buffer.from(e.request_b64, 'base64'), o = Buffer.from(e.response_b64, 'base64'), j = JSON.parse(o), u = plan.response
  const ok = c.verdict === 'VERIFIED' && r.kind === 'answer' && r.body.item === a.answer.item && sha(q) === r.body.request_sha256 && sha(o) === r.body.response_sha256 && w.sha256 === a.model.sha256 && w.url === a.model.url &&
    j.portable.prompt_tokens_sha256 === sha(Buffer.from(new Int32Array(plan.tokens.slice(0, u.prompt_tokens)).buffer)) && j.portable.logits_sha256 === u.logits_sha256 && String(j.portable.tokens) === String(u.tokens) &&
    String(plan.tokens.slice(u.prompt_tokens)) === String(u.tokens.slice(0, -1))
  if (!ok) throw new Untrue('the signed record does not check, or it speaks of another answer')
  return { model: w.name, words: j.choices[0].message.content, height: r.body.block.height }
}

export async function main (argv, cmd = 'node pieces/remote.mjs') {
  if (argv.some((x) => x === '--any' || x === '--of')) return (await import('./any.mjs')).main(argv.filter((x) => x !== '--any'), cmd + ' --any')
  const v = [...argv], arg = (k) => { const i = v.indexOf(k); if (i < 0) return undefined; const [, x] = v.splice(i, 2); if (x === undefined) throw new Error(`${k} needs a value`); return x }, flag = (k) => { const i = v.indexOf(k); if (i >= 0) v.splice(i, 1); return i >= 0 }
  const site = (arg('--at') ?? 'https://pieces.yoriai-ai.com').replace(/\/$/, ''), dir = resolve(arg('--record') ?? join(HERE, '../records/pieces-1')), keep = resolve(arg('--dir') ?? join(homedir(), '.cache', 'yoriai')), old = arg('--some'), chosen = []
  for (let x; (x = arg('--piece')) !== undefined;) chosen.push(x)
  const which = []; for (let x; (x = arg('--mark')) !== undefined;) which.push(Number(x) - 1)
  const since = arg('--since'), tell = flag('--tell'), end = flag('--end'), numbers = flag('--numbers'), marks = flag('--marks') || which.length > 0, some = Number(v[0] ?? old ?? (chosen.length || 5))
  if (v.length > 1 || !Number.isInteger(some) || some < 1) throw new Error(`usage: ${cmd} [N] [--piece ID]... [--tell] [--end] [--marks] [--numbers]`)
  const a = JSON.parse(readFileSync(join(dir, 'answer.json'))), text = readFileSync(join(dir, 'plan.json')), leaves = readFileSync(join(dir, 'leaves.bin'))
  if (sha(text) !== a.plan_sha256 || sha(leaves) !== a.leaves_sha256) throw new Untrue('the list of pieces is not the one answer.json names')
  const plan = layout(JSON.parse(text)), R = new Runner(await (await import('./modules/yoriai-piece.mjs')).default()), { block, fetched, bytes } = reach(a, plan, leaves, R, (p, at, len) => [`${site}/v/${p.name}/${at}-${len}`])
  const ids = chosen.length ? chosen.map(Number) : draw(some, plan.leaves)
  if (ids.some((x) => !(Number.isInteger(x) && x >= 0 && x < plan.leaves))) throw new Error(`a piece is a number from 0 to ${plan.leaves - 1}`)

  if (numbers) {      // every block of every table, compared with its fingerprints
    const todo = plan.tables.flatMap((t) => [...Array(t.blocks).keys()].map((k) => [t, k])), t0 = Date.now(); let i = 0
    await Promise.all([...Array(8)].map(async () => { while (i < todo.length) await block(...todo[i++]) }))
    if (bytes() !== plan.bytes) throw new Error(`${bytes()} bytes came, the record has ${plan.bytes}`)
    console.log(`PIECES_NUMBERS_SAME ${bytes()} bytes in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${plan.leaves} fingerprints`); return 0
  }

  const s = await signed(a, plan, keep)
  console.log(s ? `the signed record checks: ${s.model} answered ${a.answer.item} inside a locked machine, after Bitcoin block ${s.height}\n  ${s.words}\n` : 'this answer is not one of the pinned records, so its signature is not checked here')

  if (marks) {      // what strangers left: the chain of the whole list, and N of them done again, drawn here
    const page = async (from) => { for (let k = 1; ; k++) { try { const r = await fetch(`${site}/marks/${from}`); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() } catch (e) { if (k > 5) throw new Error(`the list of marks: ${e.message}`); await new Promise((ok) => setTimeout(ok, 1000 * k * k)) } } }
    const one = await page(1), all = [...one.lines]; while (all.length < one.n) { const m = (await page(all.length + 1)).lines; if (!m.length) throw new Untrue('the list of marks ends too early'); all.push(...m) }
    all.length = one.n; let h = await start(a.leaves_sha256); const heads = []; for (const l of all) heads.push(h = await link(h, l))
    if (h !== one.head) throw new Untrue('the list of marks does not belong to its head'); console.log(`${one.n} marks, head ${h}`)
    // --since N:HEAD, a head kept from before: the list may grow, but what was there must stay as it was
    if (since) { const [n, kept] = since.split(':'); if (!(Number(n) >= 1 && /^[0-9a-f]{64}$/.test(kept ?? ''))) throw new Error('--since needs N:HEAD'); if (Number(n) > all.length || heads[Number(n) - 1] !== kept) throw new Untrue(`the list of marks is not the one whose mark ${n} had head ${kept.slice(0, 16)}: a line before it was changed or taken out`); console.log(`up to mark ${n}, the list is the one kept from before`) }
    // the page keeps one line for each lot; a list that repeats a lot shows one piece of work many times
    const first = new Map(); for (const [i, l] of all.entries()) { const x = read(l, plan.leaves), lot = x?.lot ?? `bad${i}`; if (first.has(lot)) throw new Untrue(`mark ${i + 1} repeats the lot of mark ${first.get(lot) + 1}`); first.set(lot, i) }
    if (which.some((i) => !(Number.isInteger(i) && i >= 0 && i < all.length))) throw new Error(`a mark is a number from 1 to ${all.length}`)
    // a piece that reads no recorded numbers (the first table) gives everybody the same result for every lot: its mark shows no work, so it is not drawn
    const bare = (i) => { const x = read(all[i], plan.leaves); return x && needs(piece(plan, x.id)).blocks.length === 0 }, can = [...all.keys()].filter((i) => !bare(i))
    const drawn = which.length ? which : draw(some, can.length).map((k) => can[k]); let good = 0
    for (const i of drawn) {
      const m = read(all[i], plan.leaves); if (!m) throw new Untrue(`mark ${i + 1} is not a mark`)
      const x = await fetched(m.id), shown = await x.on(m.lot) === m.result, same = x.same(), work = !bare(i), told = m.same === same; if (shown && work && told) good++
      console.log(`mark ${i + 1}, piece ${m.id} (${nameOf(x.p)}): ${!shown ? 'THIS IS NOT WHAT THE PIECE GIVES' : work ? 'the work was done' : 'it holds what the piece gives, but this piece reads no recorded numbers: the mark shows no work'}; it says the piece ${m.same ? 'comes out' : 'does not come out'}, here it ${same ? 'does' : 'does not'}${told ? '' : ': THE MARK SAYS OTHERWISE'}; ${x.took}`)
    }
    console.log(`${good === drawn.length ? 'MARKS_SHOWN' : 'MARKS_NOT_SHOWN'} ${good} of ${drawn.length}`); return good === drawn.length ? 0 : 1
  }

  const wait = []; let done = 0, told = 0, late = null, mine = null
  async function send (all) {          // the page takes 16 marks at a time
    while (wait.length && (all || wait.length >= 8)) {
      const x = wait.splice(0, 16)
      for (let k = 1; ; k++) {
        const r = await fetch(`${site}/done`, { method: 'POST', headers: { 'content-type': 'application/json', origin: site }, body: JSON.stringify({ marks: x }) }).catch(() => null), j = await r?.json().catch(() => null)
        if (r?.ok) { told += x.length; late = j; break } if (k > 5 || (r && r.status !== 429 && r.status < 500)) break; await new Promise((ok) => setTimeout(ok, 15000))
      }
    }
  }
  for (const id of ids) {
    const x = await fetched(id), t1 = performance.now(), ok = x.same(); if (ok) done++
    console.log(`piece ${id} (${nameOf(x.p)}): ${ok ? 'the same bits' : 'DIFFERENT'}, ${x.took}, done in ${(performance.now() - t1).toFixed(0)} ms`)
    if (tell) { const l = lot(); mine = { id, same: ok, lot: l, result: await x.on(l) }; wait.push(write(mine)); await send(false) }
  }
  let last = true
  const unsigned = !s
  if (end) {
    const r = await ending(plan, block); last = r.same; console.log(r.words)
  }
  if (tell) { await send(true); console.log(told === ids.length ? `left ${told} marks on the map, the last one is number ${late?.n}, head ${late?.head}` : `the map took ${told} of ${ids.length} marks`) }
  // the line that the page shows too, for whoever wants to be listed in VERIFIED.md: the last mark, and how many were left with it
  if (told === ids.length && late?.n) console.log(`\n${site}/#${mine.id} ${mine.same ? 'same' : 'different'}, mark ${late.n} ${mine.result.slice(0, 16)}, ${process.platform} ${process.arch} Node ${process.versions.node.split('.')[0]}, ${new Date().toISOString().slice(0, 10)}${told > 1 ? `, and ${told - 1} more` : ''}\nTo be listed, paste this line into https://github.com/ogasurfproject-jpg/yoriai/issues/9 and say which name to show, or none.\n`)
  const good = done === ids.length && last; console.log(`${good ? (unsigned ? 'PIECES_SAME_UNSIGNED' : 'PIECES_SAME') : 'PIECES_DIFFER'} ${done} of ${ids.length}${good && unsigned ? ': the pieces agree with this list, but no signed record says that the list is of a signed answer' : ''}`); return good ? (unsigned ? 3 : 0) : 1
}

const self = (p) => { try { return realpathSync(p) } catch { return p } }
if (process.argv[1] && existsSync(process.argv[1]) && self(process.argv[1]) === self(fileURLToPath(import.meta.url))) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('STOP: ' + e.message); process.exit(2) })
