// SPDX-License-Identifier: Apache-2.0
// From what trace.mjs wrote to what is published: node pieces/pack.mjs OUT BUNDLE SEQ RECORD PARTS
// RECORD (in this repository) gets plan.json, leaves.bin, answer.json and words.json, PARTS gets the numbers in files that a host takes.
import { createHash } from 'node:crypto'
import { closeSync, copyFileSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync, writeSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { layout, multiplications, piece } from './pieces.mjs'

const [out, bundle, seq, record, parts] = process.argv.slice(2), MAX = 250e6, ROOT = dirname(dirname(fileURLToPath(import.meta.url))), sha = (b) => createHash('sha256').update(b).digest('hex')
if (!parts) { console.error('usage: node pieces/pack.mjs OUT BUNDLE SEQ RECORD PARTS'); process.exit(2) }
const text = readFileSync(join(out, 'plan.json')), leaves = readFileSync(join(out, 'leaves.bin')), plan = layout(JSON.parse(text)), b = JSON.parse(readFileSync(bundle)), r = b.records.find((x) => x.seq === Number(seq)), w = b.records[0].body.weights
mkdirSync(record, { recursive: true }); mkdirSync(parts, { recursive: true })
// a table is never cut in two
const cut = [{ at: 0, bytes: 0 }]
for (const t of plan.tables) { const n = t.n * t.D * t.size; if (cut.at(-1).bytes + n > MAX) cut.push({ at: t.byte, bytes: 0 }); cut.at(-1).bytes += n }
const f = openSync(join(out, 'values.bin'), 'r'), whole = createHash('sha256')
cut.forEach((c, i) => {
  c.name = `n${i}`; const h = createHash('sha256'), g = openSync(join(parts, c.name), 'w'), buf = Buffer.alloc(1 << 24)
  for (let k = 0; k < c.bytes;) { const n = readSync(f, buf, 0, Math.min(buf.length, c.bytes - k), c.at + k); if (!n) throw new Error('values.bin ends too early'); h.update(buf.subarray(0, n)); whole.update(buf.subarray(0, n)); writeSync(g, buf, 0, n); k += n }
  closeSync(g); c.sha256 = h.digest('hex')
})
if (whole.digest('hex') !== plan.values_sha256) throw new Error('values.bin is not the one plan.json names')
let times = 0; for (let i = 0; i < plan.leaves; i++) times += multiplications(piece(plan, i))
const q = JSON.parse(Buffer.from(b.exchanges.find((x) => x.seq === Number(seq)).request_b64, 'base64')).messages.at(-1).content, i = q.indexOf('\nItems:\n'), j = q.lastIndexOf('\n\nReply with JSON')
writeFileSync(join(record, 'words.json'), JSON.stringify({ words: JSON.parse(readFileSync(join(out, 'words.json'))), question: i < 0 || j < 0 ? q : q.slice(i + 8, j) }) + '\n')
copyFileSync(join(out, 'plan.json'), join(record, 'plan.json')); copyFileSync(join(out, 'leaves.bin'), join(record, 'leaves.bin'))
writeFileSync(join(record, 'answer.json'), JSON.stringify({
  format: 'yoriai-pieces-answer-v1', answer: { bundle: relative(ROOT, bundle), seq: Number(seq), item: r.body.item, model: w.name }, model: { url: w.url, size: w.size, sha256: w.sha256 },
  pieces: plan.leaves, multiplications: times, plan_sha256: sha(text), leaves_sha256: sha(leaves),
  numbers: { bytes: plan.bytes, sha256: plan.values_sha256, parts: cut.map(({ name, at, bytes, sha256 }) => ({ name, at, bytes, sha256 })) }
}, null, 1) + '\n')
console.log(`PIECES_PACKED ${plan.leaves} pieces, ${times} multiplications, ${cut.length} parts`)
