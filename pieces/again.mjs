// SPDX-License-Identifier: Apache-2.0
// The whole of a record again, on this computer: node pieces/again.mjs RECORD WORK REPORT.json
// Fetches the model's file, writes the list of pieces again, compares its fingerprint with the record's, does every piece, and
// says in REPORT.json what came out. WORK needs about 5 GB.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cpuName } from '../portable/judge.mjs'
import { weights } from '../portable/weights.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), [record, work, report] = process.argv.slice(2)
if (!report) { console.error('usage: node pieces/again.mjs RECORD WORK REPORT.json'); process.exit(2) }
const a = JSON.parse(readFileSync(join(record, 'answer.json'))), out = join(work, 'out'), model = join(work, 'model.gguf'), sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const r = { format: 'yoriai-pieces-again-v1', machine: { cpu: cpuName(), platform: process.platform, arch: process.arch, node: process.version }, record: { leaves_sha256: a.leaves_sha256, plan_sha256: a.plan_sha256, pieces: a.pieces } }
const save = () => writeFileSync(report, JSON.stringify(r, null, 1) + '\n'), run = (...x) => { const t = Date.now(), p = spawnSync(process.execPath, x, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 }); console.log(p.stdout); return { code: p.status, last: p.stdout.trim().split('\n').slice(-2), seconds: (Date.now() - t) / 1000 } }
save(); mkdirSync(work, { recursive: true })
try {
  await weights(a.model, model); r.weights = 'the pinned file'; save()
  const t = run(join(HERE, 'trace.mjs'), model, join(ROOT, a.answer.bundle), String(a.answer.seq), out); r.trace_seconds = t.seconds
  if (t.code || !existsSync(join(out, 'leaves.bin'))) throw new Error(`the recorder ended with ${t.code}`)
  r.again = { leaves_sha256: sha(join(out, 'leaves.bin')), plan_sha256: sha(join(out, 'plan.json')) }; r.same_list = r.again.leaves_sha256 === a.leaves_sha256 && r.again.plan_sha256 === a.plan_sha256; save()
  const c = run(join(HERE, 'check.mjs'), model, out); r.check_seconds = c.seconds; r.pieces = c.last[0]; r.all_same = c.last[1] === 'PIECES_ALL_SAME'
} catch (e) { r.error = String(e.message) }
save(); console.log(r.same_list && r.all_same ? 'PIECES_AGAIN_SAME' : 'PIECES_AGAIN_NOT_SAME'); process.exit(r.same_list && r.all_same ? 0 : 1)
