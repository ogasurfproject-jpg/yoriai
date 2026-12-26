// SPDX-License-Identifier: Apache-2.0
// Does the pieces of a recorded answer again, on this computer.
//
//   node pieces/check.mjs MODEL.gguf OUT [--some N] [--jobs N] [--from ID --count N]      OUT is a folder that trace.mjs wrote
//
// Without --some or --from: all of them. --some N takes N at random. PIECES_ALL_SAME is said only when every piece was done.
import { createHash, randomInt } from 'node:crypto'
import { fork } from 'node:child_process'
import { fstatSync, openSync, readFileSync, readSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ROWS, Runner, answerOf, layout, piece } from './pieces.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), sha = (b) => createHash('sha256').update(b).digest()
export async function open (model, out, dir = join(HERE, 'modules')) {
  const plan = layout(JSON.parse(readFileSync(join(out, 'plan.json')))), leaves = readFileSync(join(out, 'leaves.bin'))
  if (leaves.length !== plan.leaves * 32) throw new Error('leaves.bin does not belong to plan.json')
  const R = new Runner(await (await import(pathToFileURL(resolve(dir, 'yoriai-piece.mjs')))).default()), vals = openSync(join(out, 'values.bin'), 'r'), wf = openSync(model, 'r')
  if (fstatSync(vals).size !== plan.bytes) throw new Error('values.bin does not belong to plan.json')
  const rd = (f, at, n) => { const b = new Uint8Array(n); for (let k = 0; k < n;) { const r = readSync(f, b, k, n - k, at + k); if (!r) throw new Error('the file ends too early'); k += r } return b }
  const block = (t, k) => { const w = t.D * t.size; return rd(vals, t.byte + k * ROWS * w, (Math.min(t.n, (k + 1) * ROWS) - k * ROWS) * w) }
  const weight = (l, type) => {
    const t = plan.weights[l.weight], w = R.row(type, l.each); if (!l.list) return rd(wf, t.at + l.from * w, l.count * w)
    const o = new Uint8Array(w * l.list.length); l.list.forEach((x, i) => o.set(rd(wf, t.at + x * w, w), i * w)); return o
  }
  const once = (f, key) => { const m = new Map(); return (a, b) => { const k = key(a, b); if (!m.has(k)) m.set(k, f(a, b)); return m.get(k) } }
  return {
    plan, leaves, block,
    // the piece again, from the numbers before it and the weights; true when its fingerprint is the recorded one
    same: (id) => sha(R.run(piece(plan, id), once(block, (t, k) => `${t.leaf}:${k}`), once(weight, (l) => `${l.weight}:${l.list ?? l.from}`))).equals(leaves.subarray(id * 32, id * 32 + 32)),
    answer: () => answerOf(plan, block, () => { const h = createHash('sha256'); return { update: (b) => h.update(b), hex: () => h.digest('hex') } })
  }
}

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [model, out] = process.argv.slice(2), t0 = Date.now()
  if (process.send) {         // one of several processes: gets lists of pieces, gives back those that differ
    const c = await open(model, out); process.on('message', (ids) => { if (!ids) process.exit(0); process.send({ n: ids.length, bad: ids.filter((id) => !c.same(id)) }) }); process.send({ n: 0, bad: [] })
  } else {
    if (!out) { console.error('usage: node pieces/check.mjs MODEL.gguf OUT [--some N] [--jobs N] [--from ID --count N]'); process.exit(2) }
    const c = await open(model, out), all = c.plan.leaves, some = Number(arg('--some', 0)), from = Number(arg('--from', -1)); let ids
    if (from >= 0) ids = [...Array(Math.min(all - from, Number(arg('--count', 1)))).keys()].map((i) => from + i)
    else if (some) { const s = new Set(); while (s.size < Math.min(some, all)) s.add(randomInt(all)); ids = [...s] } else ids = [...Array(all).keys()]
    const a = c.answer()
    console.log(a.same ? `the last numbers have the fingerprint that belongs to the answer; ${a.top} of its ${c.plan.answers} tokens were the most likely one, ${c.plan.answers - a.top} were chosen by the form of the answer` : 'THE LAST NUMBERS DO NOT BELONG TO THIS ANSWER')
    const jobs = Math.min(ids.length, Number(arg('--jobs', availableParallelism()))), bad = []; let done = 0, next = 0, said = Date.now()
    await Promise.all([...Array(jobs)].map(() => new Promise((ok, no) => {
      const p = fork(fileURLToPath(import.meta.url), [model, out]); let last = false
      p.on('message', (m) => { done += m.n; bad.push(...m.bad); if (Date.now() - said > 20000) { said = Date.now(); console.log(`  ${done} of ${ids.length}`) } if (next < ids.length) { p.send(ids.slice(next, next + 16)); next += 16 } else { last = true; p.send(null) } })
      p.on('exit', (code) => (last && !code ? ok() : no(new Error(`a process ended (${code})`))))
    })))
    console.log(`${ids.length - bad.length} of ${ids.length} pieces have the recorded bits (${all} in all), ${((Date.now() - t0) / 1000).toFixed(1)} s, ${jobs} processes, ${process.platform} ${process.arch}, node ${process.version}`)
    if (bad.length) console.log(`they differ in: ${bad.sort((x, y) => x - y).slice(0, 40).join(' ')}`)
    const good = !bad.length && a.same && done === ids.length
    console.log(!good ? 'PIECES_DIFFER' : ids.length === all ? 'PIECES_ALL_SAME' : 'PIECES_SAME'); process.exit(good ? 0 : 1)
  }
}
