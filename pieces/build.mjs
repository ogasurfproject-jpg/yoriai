// SPDX-License-Identifier: Apache-2.0
// Puts together the folder that is served as the page: node pieces/build.mjs OUT [RECORD]. It only copies files of this repository.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), out = process.argv[2], record = join(ROOT, process.argv[3] ?? 'records/pieces-1')
if (!out) { console.error('usage: node pieces/build.mjs OUT [RECORD]'); process.exit(2) }
for (const d of ['', 'js', 'modules']) mkdirSync(join(out, d), { recursive: true })
copyFileSync(join(HERE, 'page.html'), join(out, 'index.html'))
for (const f of ['work.mjs', 'pieces.mjs', '_headers']) copyFileSync(join(HERE, f), join(out, f))
for (const f of ['yoriai-piece.mjs', 'yoriai-piece.wasm']) copyFileSync(join(HERE, 'modules', f), join(out, 'modules', f))
for (const f of ['plan.json', 'leaves.bin', 'answer.json', 'words.json']) if (existsSync(join(record, f))) copyFileSync(join(record, f), join(out, f))
const a = JSON.parse(readFileSync(join(record, 'answer.json'))), b = join(ROOT, a.answer.bundle)
copyFileSync(b, join(out, 'bundle.json')); copyFileSync(join(dirname(b), 'check_policy.json'), join(out, 'check_policy.json'))
const todo = ['attested_judge.js'], done = new Set()          // the checker of the signed record, and what it imports
while (todo.length) {
  const f = todo.pop(); if (done.has(f)) continue; done.add(f); copyFileSync(join(ROOT, 'js', f), join(out, 'js', f))
  for (const m of readFileSync(join(ROOT, 'js', f), 'utf8').matchAll(/^(?:import|export)[^'"\n]*from\s*['"]\.\/([\w.-]+)['"]/gm)) todo.push(m[1])
}
console.log(`PIECES_PAGE_BUILT ${a.pieces} pieces, ${done.size} files of js/`)
