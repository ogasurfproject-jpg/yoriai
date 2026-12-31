// SPDX-License-Identifier: Apache-2.0
// node pieces/attack_test.mjs : lies that the tools let through until 0.16.24, each of which has to be caught now. A small model answers one
// question, a server on this machine hands its numbers out and lies, and remote.mjs, any.mjs and chain.mjs are asked. Nothing is fetched from anywhere else.
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { open as judge } from '../portable/judge.mjs'
import * as C from '../portable/chain.mjs'
import { pins as answerPins } from '../portable/repeat.mjs'
import * as log from '../js/log.js'
import * as any from './any.mjs'
import { parts } from './council.mjs'
import * as M from './marks.mjs'
import { ROWS, Runner, layout, multiplications, needs, piece, tileOf } from './pieces.mjs'
import * as remote from './remote.mjs'
import { files } from './shelf.mjs'
import { tiny } from './tiny.mjs'
import { trace } from './trace.mjs'

const sha = (b) => createHash('sha256').update(b).digest('hex'), shaB = (...b) => createHash('sha256').update(Buffer.concat(b.map((x) => Buffer.from(x)))).digest(), bad = []
const hold = (x, what) => { if (!x) bad.push(what) }, tmp = mkdtempSync(join(tmpdir(), 'yoriai-attack-')), slow = globalThis.setTimeout
globalThis.setTimeout = (f, ms, ...a) => slow(f, Math.min(ms, 1), ...a)
let lie = {}, marks = { lines: [], head: null }
try {
  // the answer of a small model, as remote.mjs (--record) and any.mjs (--list) read one
  const g = tiny('mistral3', { window: 64 }), file = join(tmp, 'model.gguf'); writeFileSync(file, g)
  const request = JSON.stringify({ messages: [{ role: 'user', content: 'A question whose rows fill more than one block of numbers, so that pieces read rows that other pieces answer for.' }], max_tokens: 8, temperature: 0, top_k: 1 })
  await judge(file); const out = join(tmp, 'trace'), r = await trace(file, request, out), plan = layout(JSON.parse(readFileSync(join(out, 'plan.json')))), values = readFileSync(join(out, 'values.bin'))
  const server = http.createServer((q, res) => {
    const u = decodeURIComponent(q.url), rg = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range ?? '')
    if (u === '/model.gguf') return res.writeHead(rg ? 206 : 200).end(rg ? g.subarray(+rg[1], +rg[2] + 1) : g)
    let m = /^\/v\/n0\/(\d+)-(\d+)$/.exec(u); if (m) return res.end(values.subarray(+m[1], +m[1] + +m[2]))
    m = /^\/marks\/(\d+)$/.exec(u); if (m) return res.end(JSON.stringify({ n: marks.lines.length, head: marks.head, from: +m[1], lines: marks.lines.slice(+m[1] - 1, +m[1] + 999) }))
    m = /^\/shelf\/[^/]+\/(.+)$/.exec(u)
    if (m) { const b = m[1].endsWith('.plan.json') ? readFileSync(join(out, 'plan.json')) : m[1].endsWith('.leaves.bin') ? readFileSync(join(out, 'leaves.bin')) : values; if (!rg) return res.end(b); const x = Buffer.from(b.subarray(+rg[1], +rg[2] + 1)); if (lie.bit) x[x.length >> 1] ^= 1; return res.writeHead(206).end(x) }
    res.writeHead(404).end()
  }).listen(0, '127.0.0.1'); await once(server, 'listening'); const at = `http://127.0.0.1:${server.address().port}`
  let times = 0; for (let k = 0; k < plan.leaves; k++) times += multiplications(piece(plan, k))
  const P = parts(plan, join(out, 'values.bin')), model = { bundle: 'records/made-up/bundle.json', url: `${at}/model.gguf`, size: g.length, sha256: sha(g) }
  const rec = join(tmp, 'rec'); mkdirSync(rec); for (const f of ['plan.json', 'leaves.bin']) copyFileSync(join(out, f), join(rec, f))
  const a = { format: 'yoriai-pieces-answer-v1', answer: { bundle: model.bundle, seq: 0, item: 'F01', model: 'mistral3' }, model, pieces: r.pieces, multiplications: times, plan_sha256: r.plan_sha256, leaves_sha256: r.leaves_sha256, numbers: { bytes: plan.bytes, sha256: plan.values_sha256, parts: [{ name: 'n0', at: 0, bytes: plan.bytes }] } }
  writeFileSync(join(rec, 'answer.json'), JSON.stringify(a)); const x = { model: 'mistral3', item: 'F01', seq: 0, pieces: r.pieces, multiplications: times, plan_sha256: r.plan_sha256, leaves_sha256: r.leaves_sha256, numbers: { bytes: plan.bytes, sha256: plan.values_sha256, parts: P } }
  const list = join(tmp, 'council.json'); writeFileSync(list, JSON.stringify({ models: { mistral3: model }, answers: [x] })); hold(files(x).numbers.length === 1, 'one file of numbers')
  const run = async (f, argv) => { const said = [], say = console.log; console.log = (l) => said.push(String(l)); try { return { code: await f(argv, 'x'), last: said.filter((l) => l.trim()).at(-1).trim() } } catch (e) { return { code: 'STOP', name: e.name, last: e.message } } finally { console.log = say } }
  const R = (...v) => run(remote.main, [...v, '--record', rec, '--at', at, '--dir', join(tmp, 'keep')]), A = (...v) => run(any.main, [...v, '--at', `${at}/shelf/`, '--list', list, '--dir', join(tmp, 'keep')])
  const leaves = readFileSync(join(rec, 'leaves.bin')), Rn = new Runner(await (await import('./modules/yoriai-piece.mjs')).default()), honest = remote.reach(a, plan, leaves, Rn, (p, o, len) => [`${at}/v/${p.name}/${o}-${len}`])
  const chainOf = async (ls) => { let h = await M.start(a.leaves_sha256); for (const l of ls) h = await M.link(h, l); return h }, put = async (ls) => { marks = { lines: ls, head: await chainOf(ls) } }
  const lot = (k) => k.toString(16).padStart(32, '0'), ids = [...Array(plan.leaves).keys()], work = ids.find((i) => needs(piece(plan, i)).blocks.length), first = ids.find((i) => !needs(piece(plan, i)).blocks.length)
  const mark = async (id, same, k) => M.write({ id, same, lot: lot(k), result: await (await honest.fetched(id)).on(lot(k)) })

  // 1. an answer that no signed record speaks of is not PIECES_SAME
  let y = await R(String(plan.leaves)); hold(y.code === 3 && y.last.startsWith(`PIECES_SAME_UNSIGNED ${plan.leaves} of ${plan.leaves}`), `remote.mjs on an unsigned record: ${y.last}`)
  y = await A(String(plan.leaves)); hold(y.code === 3 && y.last.startsWith(`PIECES_SAME_UNSIGNED ${plan.leaves} of ${plan.leaves}`), `any.mjs on an unsigned list: ${y.last}`)
  // 2. a number that is not the recorded one is untrue, not a server that does not answer
  lie = { bit: true }; y = await A('2'); hold(y.code === 'STOP' && y.name === 'Untrue', `a changed bit: ${y.name} ${y.last}`); lie = {}
  // 3. marks: an honest one shows; one that says the piece does not come out when it does, one copied, one that needs no work, a list made again do not
  await put([await mark(work, true, 1)]); y = await R('--mark', '1'); hold(y.code === 0 && y.last === 'MARKS_SHOWN 1 of 1', `an honest mark: ${y.last}`)
  await put([await mark(work, false, 2)]); y = await R('--mark', '1'); hold(y.code === 1, `a mark that says "different" of a piece that comes out: ${y.last}`)
  const one = await mark(work, true, 3); await put(Array(20).fill(one)); y = await R('10', '--marks'); hold(y.code === 'STOP' && y.name === 'Untrue' && /repeats the lot/.test(y.last), `one mark copied 20 times: ${y.last}`)
  const p = piece(plan, first), t = p.t, b = values.subarray(t.byte + p.block * ROWS * t.D * t.size, t.byte + Math.min(t.n, (p.block + 1) * ROWS) * t.D * t.size)
  const lazy = M.write({ id: first, same: true, lot: lot(4), result: shaB(shaB(`${M.MARK}\n${a.leaves_sha256}\n${first}\n${lot(4)}\n`), tileOf(t, b, p.tile)).toString('hex') })
  await put([lazy]); y = await R('--mark', '1'); hold(y.code === 1, `a mark made from the public numbers of a first piece, no piece done: ${y.last}`)
  const ls = [await mark(work, true, 10), await mark(work, true, 11), await mark(work, true, 12)], before = await chainOf(ls.slice(0, 2))
  await put(ls); y = await R('3', '--marks', '--since', `2:${before}`); hold(y.code === 0 && y.last === 'MARKS_SHOWN 3 of 3', `the list kept from before: ${y.last}`)
  await put([ls[0], ls[2]]); y = await R('2', '--marks', '--since', `2:${before}`); hold(y.code === 'STOP' && y.name === 'Untrue', `a list with a mark taken out and its heads made again: ${y.last}`)
  server.close(); server.closeAllConnections()

  // 4. chain.mjs: what does not check breaks the link it belongs to; and the list of pieces has to name the records the votes were read from
  const c = C.chain(), enc = (s) => new TextEncoder().encode(s), [, node] = C.proofRead(c, new Uint8Array(readFileSync(new URL('../records/chain-1/proof.ots', import.meta.url))))
  const real = log.otsWalk(node).filter(([k]) => k === 'bitcoin').sort((u, v) => u[1] - v[1])[0], after = c.answer.receipt.body.after_block
  const get = async (u) => { const s = new URL(u), w = s.pathname; if (/block-height\/(\d+)$/.test(w)) { const h = +w.split('/').pop(); return enc(h === real[1] ? 'r'.repeat(64) : h === after.height ? after.hash : 'z'.repeat(64)) } if (/\/block\//.test(w)) return enc(JSON.stringify({ id: w.split('/').pop(), merkle_root: w.endsWith('r'.repeat(64)) ? log.hex(real[2].slice().reverse()) : 'x', timestamp: 1767000000 })); if (s.host === 'pieces.yoriai-ai.com') return enc(JSON.stringify({ lines: c.others.map((o) => o.line + '\n') })); return null }
  const Untrue = remote.Untrue ?? Error, chainSays = async (w) => { const said = []; await C.main(['1', '--dir', join(tmp, 'chain')], 'x', (l) => said.push(l), get, w); return said.filter((l) => l.trim()).at(-1).trim() }
  hold(/^CHAIN_WHOLE/.test(await chainSays(async () => 0)), 'every link holds')
  y = await chainSays(async (v) => { if (v.includes('--any')) throw new Untrue('the numbers that came are not the recorded ones'); return 0 }); hold(/^CHAIN_BROKEN at link 6/.test(y), `a number that is not the recorded one at link 6: ${y}`)
  y = await chainSays(async (v) => { if (v.includes('--mark')) throw new Untrue('the list of marks does not belong to its head'); return 0 }); hold(/^CHAIN_BROKEN at link 7/.test(y), `a list of marks that does not belong to its head at link 7: ${y}`)
  y = await chainSays(async (v) => { if (v.includes('--any')) throw new Error('pieces.yoriai-ai.com: HTTP 503'); return 0 }); hold(/^STOP/.test(y), `a server that does not answer is not a broken link: ${y}`)
  const PS = answerPins(), rn = PS.runs.find((u) => c.judges.every((j) => u.models.some((m) => m.name === j))), bundles = Object.fromEntries(c.judges.map((j) => [j, JSON.parse(readFileSync(new URL('../' + rn.models.find((m) => m.name === j).bundle.path, import.meta.url)))]))
  const cut = JSON.parse(readFileSync(new URL('../' + c.pieces, import.meta.url))), other = structuredClone(cut), seqs = structuredClone(cut); other.models[c.judges[0]].bundle = 'records/attested-judge-1/another.json'; seqs.answers[0].seq += 1000
  hold(C.everyAnswer(c, cut, rn, bundles) > 0, 'the list of pieces of the votes')
  for (const [what, l] of [['another signed record', other], ['another seq', seqs]]) { let e = null; try { C.everyAnswer(c, l, rn, bundles) } catch (x) { e = x } hold(e instanceof C.Broken && e.link === 6, `a list of pieces that names ${what} passes link 6`) }
} finally { globalThis.setTimeout = slow; rmSync(tmp, { recursive: true, force: true }) }
if (bad.length) { console.log(bad.map((x) => 'NOT CAUGHT: ' + x).join('\n')); console.log(`ATTACK_FAILED ${bad.length}`); process.exit(1) }
console.log('ATTACK_OK 11 lies caught, 5 honest cases pass'); process.exit(0)
