// SPDX-License-Identifier: Apache-2.0
// Builds offline/enclave-h981144.html: one file that holds the published bundles of the counted enclave run, the
// repository's own JavaScript checker, and a page that runs it with no network. No dependencies.
//   node offline/build.mjs           writes the file
//   node offline/build.mjs --check   builds it again and compares; then runs the engine on it: every bundle must be
//                                    WHOLE_RUN_VERIFIED with the cosignatures of every pinned witness, the votes the
//                                    published ones, and a set of forgeries caught
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join as at } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from './bundle.mjs'
import { pack, unpack } from './pack.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = dirname(HERE)
const REC = at(ROOT, 'records/enclave-fetch-h981144-20261223_133544/publish')
export const OUT = at(HERE, 'enclave-h981144.html')
const read = (d, n) => ({ name: n, bytes: readFileSync(at(d, n)) })

function parts () {
  const files = readdirSync(REC).sort().map((n) => read(REC, n)).concat(['questions.json', 'people_counts.json'].map((n) => read(at(ROOT, 'datasets/grounding-60-en'), n)))
  const j = join('engine.mjs', (n) => (existsSync(at(HERE, n)) ? at(HERE, n) : at(ROOT, 'js', n)))
  const engine = `// The checker of github.com/ogasurfproject-jpg/yoriai, module by module as its files are, and what this page asks of it.
(() => {
const nativeCrypto = globalThis.crypto
let crypto = nativeCrypto
${j.code}
const E = ${j.entry}
const unpack = ${unpack.toString()}
const worker = typeof document === 'undefined'
const post = (m) => (worker ? self.postMessage(m) : self.YORIAI_POST(m))
const DO = {
  load: async (packed) => { crypto = await E.useCrypto(nativeCrypto); E.S.signatures = 0; return E.load(packed, unpack) },
  wall: () => E.wall(), check: (n) => E.check(n), count: () => E.count(), forge: (o) => E.forge(o), file: (n) => E.S.files[n]
}
const run = async (m) => {
  try {
    const value = await DO[m.cmd](m.cmd === 'load' ? PACKED : m.arg)
    if (m.cmd === 'check') post({ ev: 'sigs', n: E.S.signatures })
    post({ id: m.id, value })
  } catch (e) { post({ id: m.id, error: String((e && e.message) || e) }) }
}
if (worker) self.onmessage = (e) => run(e.data); else self.YORIAI_RUN = run
})()
`
  return { files, engine, modules: j.modules }
}
function html ({ files, engine }) {
  const packed = JSON.stringify(pack(files))
  const code = engine.replace('PACKED', () => 'JSON.parse(DATA)').replace("(() => {\n", () => `(() => {\nconst DATA = '${packed.replace(/'/g, "\\'")}'\n`)
  if (/<\/script/i.test(code)) throw new Error('the engine holds a closing script tag')
  return readFileSync(at(HERE, 'page.html'), 'utf8').replace(/<script type="application\/json" id="data">.*?<\/script>\n/s, '').replace('/*ENGINE*/', () => code)
}
// gzip's bytes differ between zlib versions, so the data is compared unpacked and everything else byte for byte
const split = (h) => { const m = /const DATA = '(.*)'\n/.exec(h); return [h.slice(0, m.index) + h.slice(m.index + m[0].length), JSON.parse(m[1])] }

// starts the engine text of a built page here, as the page's worker does, and returns ask(cmd, arg)
export async function engineOf (h) {
  const file = at(mkdtempSync(at(tmpdir(), 'yoriai-offline-')), 'engine.mjs')
  writeFileSync(file, /<script type="text\/plain" id="engine">(.*?)<\/script>/s.exec(h)[1])
  const calls = new Map(); let id = 0
  globalThis.self = { postMessage: (m) => { if (m.id) { const c = calls.get(m.id); m.error ? c[1](new Error(m.error)) : c[0](m.value) } } }
  await import(pathToFileURL(file).href)
  return (cmd, arg) => new Promise((resolve, reject) => { calls.set(++id, [resolve, reject]); globalThis.self.onmessage({ data: { id, cmd, arg } }) })
}

export async function check (say = console.log) {
  const p = parts(); const have = readFileSync(OUT, 'utf8')
  const [a, da] = split(have); const [b] = split(html(p))
  if (a !== b) throw new Error('offline/enclave-h981144.html is not what offline/build.mjs builds: run node offline/build.mjs')
  const got = await unpack(da)
  for (const f of p.files) if (!got[f.name] || Buffer.compare(Buffer.from(got[f.name]), f.bytes)) throw new Error(f.name + ' in the page is not the published file')
  if (Object.keys(got).length !== p.files.length) throw new Error('the page holds other files')
  const ask = await engineOf(have)
  const list = await ask('load'); if (!list.every((f) => f.ok) || list.length !== 17) throw new Error('SHA256SUMS')
  const w = await ask('wall'); if (!w.ok || !w.same) throw new Error('the selection')
  const names = ['anthropic', 'openai', 'gemini', 'xai'].flatMap((x) => [x + '_trial', x])
  for (const n of names) { const r = await ask('check', n); if (r.verdict !== 'WHOLE_RUN_VERIFIED') throw new Error(n + ' ' + r.verdict) }
  const c = await ask('count'); if (c.same !== c.n || c.n !== 160 || c.effective !== c.published) throw new Error('the votes')
  const seed = Uint8Array.from({ length: 32 }, (x, i) => i)
  const cell = { model: 'gpt-5.5', question: 'G04' }; const vote = { from: c.votes['gpt-5.5'].G04, to: 'contradicted' }
  const cases = [[{ kind: 'answer', ...cell, ...vote }, 'signatures'], [{ kind: 'answer', ...cell, ...vote, resign: true, seed }, 'attestation'], [{ kind: 'drop', ...cell }, 'sequence'], [{ kind: 'drop', ...cell, resign: true, seed }, 'start_logged'], [{ kind: 'question', name: 'openai', question: 'G04', to: 'G01' }, 'selection'], [{ kind: 'question', name: 'openai', question: 'G04', to: 'G01', resign: true, seed }, 'selection']]
  for (const [o, by] of cases) { const r = await ask('forge', o); if (r.verdict === 'WHOLE_RUN_VERIFIED' || !r.failed.some((x) => x[0] === by)) throw new Error(`${o.kind}${o.resign ? ' signed again' : ''}: not caught by ${by}`) }
  say(`offline page: rebuilt the same, ${names.length} bundles WHOLE_RUN_VERIFIED, ${c.n} votes the published ones, ${cases.length} forgeries caught`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { await check(); console.log('OFFLINE_PAGE_OK') } else { const h = html(parts()); writeFileSync(OUT, h); console.log(`${OUT}: ${h.length} bytes`) }
}
