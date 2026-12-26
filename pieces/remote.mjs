// SPDX-License-Identifier: Apache-2.0
// Pieces from the public page, done on this computer without the model's file: node pieces/remote.mjs [--some N] [--at URL] [--record FOLDER]
//                                                  or, every number the page hands out: node pieces/remote.mjs --numbers
// The list of pieces is the one in this repository (or FOLDER). The numbers come from the page, each compared with its fingerprint,
// and the weights from the maker's page, only the part each piece needs: 2 to 4 MB a piece.
import { createHash, randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROWS, Runner, layout, needs, piece, tileOf } from './pieces.mjs'

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d), HERE = dirname(fileURLToPath(import.meta.url)), sha = (b) => createHash('sha256').update(b).digest('hex')
const site = arg('--at', 'https://pieces.yoriai-ai.com').replace(/\/$/, ''), dir = arg('--record', join(HERE, '../records/pieces-1')), some = Number(arg('--some', 5))
const a = JSON.parse(readFileSync(join(dir, 'answer.json'))), text = readFileSync(join(dir, 'plan.json')), leaves = readFileSync(join(dir, 'leaves.bin'))
if (sha(text) !== a.plan_sha256 || sha(leaves) !== a.leaves_sha256) throw new Error('the list of pieces is not the one answer.json names')
const plan = layout(JSON.parse(text)), R = new Runner(await (await import('./modules/yoriai-piece.mjs')).default()); let bytes = 0
async function get (url, headers, len) {
  for (let k = 1; ; k++) {
    try { const r = await fetch(url, { headers }); if (r.status !== (headers.range ? 206 : 200)) throw new Error(`HTTP ${r.status}`); const b = new Uint8Array(await r.arrayBuffer()); if (b.length !== len) throw new Error(`${b.length} bytes came, not ${len}`); bytes += len; return b } catch (e) { if (k > 5) throw e; await new Promise((ok) => setTimeout(ok, 1000 * k * k)) }
  }
}
async function block (t, k) {
  const w = t.D * t.size, n = Math.min(t.n, (k + 1) * ROWS) - k * ROWS, at = t.byte + k * ROWS * w, p = a.numbers.parts.find((x) => at >= x.at && at < x.at + x.bytes), out = new Uint8Array(n * w)
  for (let o = 0; o < out.length; o += 1 << 22) { const len = Math.min(1 << 22, out.length - o); out.set(await get(`${site}/v/${p.name}/${at - p.at + o}-${len}`, {}, len), o) }
  for (let i = 0; i < t.tiles; i++) if (sha(tileOf(t, out, i)) !== leaves.subarray((t.leaf + k * t.tiles + i) * 32, (t.leaf + k * t.tiles + i + 1) * 32).toString('hex')) throw new Error('the numbers that came are not the recorded ones')
  return out
}
async function weight (l) {
  const t = plan.weights[l.weight], w = R.row(t.type, l.each), part = (at, len) => get(a.model.url, { range: `bytes=${at}-${at + len - 1}` }, len); if (!l.list) return part(t.at + l.from * w, l.count * w)
  const o = new Uint8Array(w * l.list.length); for (const [i, x] of l.list.entries()) o.set(await part(t.at + x * w, w), i * w); return o
}
if (process.argv.includes('--numbers')) {      // about 1 GB: every block of every table, compared with its fingerprints
  const todo = plan.tables.flatMap((t) => [...Array(t.blocks).keys()].map((k) => [t, k])), t0 = Date.now(); let i = 0
  await Promise.all([...Array(8)].map(async () => { while (i < todo.length) await block(...todo[i++]) }))
  if (bytes !== plan.bytes) throw new Error(`${bytes} bytes came, the record has ${plan.bytes}`)
  console.log(`PIECES_NUMBERS_SAME ${bytes} bytes in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${leaves.length / 32} fingerprints`); process.exit(0)
}
const key = (l) => `${l.weight}:${l.list ?? [l.from, l.count]}`; let good = 0
for (let i = 0; i < some; i++) {
  const id = randomInt(plan.leaves), p = piece(plan, id), n = needs(p), B = new Map(), W = new Map(), b0 = bytes, t0 = Date.now()
  for (const x of n.blocks) B.set(`${x.t.leaf}:${x.block}`, await block(x.t, x.block)); for (const l of n.weights) W.set(key(l), await weight(l))
  const t1 = performance.now(), got = sha(R.run(p, (t, k) => B.get(`${t.leaf}:${k}`), (l) => W.get(key(l)))), ok = got === leaves.subarray(id * 32, id * 32 + 32).toString('hex'); good += ok
  console.log(`piece ${id} (${p.t.name}, ${p.t.rows === 'token' ? 'tokens' : 'tokens of the answer'} ${p.rows[0] + 1} to ${p.rows[1]}): ${ok ? 'the same bits' : 'DIFFERENT'}, ${((bytes - b0) / 1e6).toFixed(1)} MB in ${((t1 && Date.now() - t0) / 1000).toFixed(1)} s, done in ${(performance.now() - t1).toFixed(0)} ms`)
}
console.log(good === some ? `PIECES_SAME ${good} of ${some}` : `PIECES_DIFFER ${good} of ${some}`); process.exit(good === some ? 0 : 1)
