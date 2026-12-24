// SPDX-License-Identifier: Apache-2.0
// Changes one random character at a time in the published bundles, as the page's last forgery does, and counts the
// changes the checks let through. The changes follow from the seed, so a run can be repeated.
//   node offline/flip.mjs <how many> [seed]
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { engineOf, OUT } from './build.mjs'

const n = Number(process.argv[2] || 80); const seed = process.argv[3] || '1'
const draw = (i, k, m) => Number(BigInt('0x' + createHash('sha256').update(`yoriai-flip ${seed} ${i} ${k}`).digest('hex').slice(0, 24)) % BigInt(m))
const ask = await engineOf(readFileSync(OUT, 'utf8'))
const size = Object.fromEntries((await ask('load')).map((f) => [f.name, f.size]))
const names = ['anthropic', 'openai', 'gemini', 'xai'].flatMap((x) => [x + '_trial', x])
const by = {}; const through = []
for (let i = 0; i < n; i++) {
  const name = names[draw(i, 'bundle', 8)]
  const r = await ask('forge', { kind: 'byte', name, at: draw(i, 'at', size[`bundle_${name}.json`]), now: 33 + draw(i, 'char', 90) })
  if (r.verdict === 'WHOLE_RUN_VERIFIED') { through.push(r); console.log(`NOT CAUGHT ${name} at ${r.at}: ${r.was} became ${r.now} in ${r.around}`) } else { const k = r.failed[0][0]; by[k] = (by[k] || 0) + 1 }
}
console.log(`flip: seed ${seed}, ${n} changes, ${through.length} not caught; first check to fail: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ')}`)
process.exit(through.length ? 1 : 0)
