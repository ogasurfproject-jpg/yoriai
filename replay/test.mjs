// SPDX-License-Identifier: Apache-2.0
// node replay/test.mjs : the hash of the page against Node.js's, and the folder that build.mjs makes against the repository.
import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Sha256 } from './sha256.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)); const ROOT = dirname(HERE); const sha = (b) => createHash('sha256').update(b).digest('hex')
for (let i = 0; i < 1200; i++) {
  const b = randomBytes(i % 400); const h = new Sha256()
  for (let p = 0; p < b.length;) { const k = 1 + Math.floor(Math.random() * 150); h.update(b.subarray(p, p + k)); p += k }
  if (h.hex() !== sha(b)) throw new Error(`sha256.mjs is wrong for ${b.length} bytes`)
}
const big = randomBytes((1 << 24) + 7); if (new Sha256().update(big).hex() !== sha(big)) throw new Error('sha256.mjs is wrong for 16 MB')
const page = readFileSync(join(HERE, 'page.html'), 'utf8')
if (!/<html[^>]* translate="no"/.test(page) || !page.includes('<meta name="google" content="notranslate">')) throw new Error('page.html lets a browser translate the signed text')
const folder = 'records/attested-judge-3'
if (existsSync(join(ROOT, folder, 'results.json'))) {
  const out = mkdtempSync(join(tmpdir(), 'yoriai-replay-'))
  execFileSync(process.execPath, [join(HERE, 'build.mjs'), out, folder], { stdio: 'inherit' })
  const m = JSON.parse(readFileSync(join(out, 'models.json'), 'utf8')).models; const pins = readFileSync(join(ROOT, 'portable/modules.sha256'), 'utf8')
  const pinned = JSON.parse(readFileSync(join(ROOT, 'portable/models.json'), 'utf8')).models
  for (const f of readdirSync(join(out, 'modules'))) if (!pins.includes(`${sha(readFileSync(join(out, 'modules', f)))}  ${f}`)) throw new Error(`${f} is not the pinned module`)
  for (const x of m) if (!pinned.some((p) => p.name === x.name && p.url === x.url && p.size === x.size && p.sha256 === x.sha256 && p.module === x.module)) throw new Error(`${x.name} is not the model of portable/models.json`)
  for (const d of ['js', 'bundles']) for (const f of readdirSync(join(out, d))) if (sha(readFileSync(join(out, d, f))) !== sha(readFileSync(join(ROOT, d === 'js' ? 'js' : folder, f)))) throw new Error(`${d}/${f} is not the repository's`)
  rmSync(out, { recursive: true })
}
// the same answers from the command line (npx yoriai replay): what it fetches is pinned, and the four signed records check
for (const a of [['pins', '--check'], ...JSON.parse(readFileSync(join(ROOT, 'portable/signed_answers.json'), 'utf8')).runs.flatMap((r) => r.models.map((m) => [m.name, '--check']))]) execFileSync(process.execPath, [join(ROOT, 'portable/repeat.mjs'), ...a], { stdio: 'inherit' })
// the pieces of a signed answer (pieces/README.md)
execFileSync(process.execPath, [join(ROOT, 'pieces/test.mjs')], { stdio: 'inherit' })
console.log('REPLAY_PAGE_OK')
