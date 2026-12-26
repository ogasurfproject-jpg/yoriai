// SPDX-License-Identifier: Apache-2.0
// Puts together the folder that is served as the page: node replay/build.mjs OUT [FOLDER of the bundles]. It only copies files of
// this repository; the list of models is read from the bundles themselves. No dependencies.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)); const ROOT = dirname(HERE)
const TITLE = { 'ministral-3-3b-q4_k_m': ['Ministral 3 3B', 'Mistral AI'], 'granite-4.2-3b-q4_k_m': ['Granite 4.2 3B', 'IBM'], 'qwen3-4b-q4_k_m': ['Qwen3 4B', 'Alibaba'], 'gemma-4-e2b-qat-q4_0': ['Gemma 4 E2B', 'Google'] }
const out = process.argv[2]; const folder = process.argv[3] ?? 'records/attested-judge-3'
if (!out) { console.error('usage: node replay/build.mjs OUT [FOLDER]'); process.exit(2) }
for (const d of ['', 'js', 'modules', 'bundles']) mkdirSync(join(out, d), { recursive: true })
copyFileSync(join(HERE, 'page.html'), join(out, 'index.html'))
for (const f of ['worker.mjs', 'sha256.mjs', '_headers']) copyFileSync(join(HERE, f), join(out, f))
// the checker and what it imports
const todo = ['attested_judge.js']; const done = new Set()
while (todo.length) {
  const f = todo.pop(); if (done.has(f)) continue; done.add(f)
  copyFileSync(join(ROOT, 'js', f), join(out, 'js', f))
  for (const m of readFileSync(join(ROOT, 'js', f), 'utf8').matchAll(/^(?:import|export)[^'"\n]*from\s*['"]\.\/([\w.-]+)['"]/gm)) todo.push(m[1])
}
const from = join(ROOT, folder); const models = []; const kinds = new Set()
for (const f of readdirSync(from).filter((x) => /^bundle_.*\.json$/.test(x)).sort()) {
  const boot = JSON.parse(readFileSync(join(from, f), 'utf8')).records[0].body; const w = boot.weights; const kind = boot.llama.build_info.split('-')[2]
  kinds.add(kind); copyFileSync(join(from, f), join(out, 'bundles', f))
  models.push({ name: w.name, title: TITLE[w.name]?.[0] ?? w.name, maker: TITLE[w.name]?.[1] ?? '', url: w.url, size: w.size, sha256: w.sha256, module: kind })
}
copyFileSync(join(from, 'check_policy.json'), join(out, 'bundles', 'check_policy.json'))
for (const k of kinds) for (const e of ['mjs', 'wasm']) copyFileSync(join(ROOT, 'portable/modules', `yoriai-judge-${k}.${e}`), join(out, 'modules', `yoriai-judge-${k}.${e}`))
models.sort((a, b) => a.size - b.size)
writeFileSync(join(out, 'models.json'), JSON.stringify({ folder, models }, null, 1) + '\n')
console.log(`REPLAY_PAGE_BUILT ${models.length} models, ${done.size} files of js/, modules ${[...kinds].join(' ')}`)
