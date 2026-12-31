// SPDX-License-Identifier: Apache-2.0
// node pieces/any_test.mjs : two small models answer three questions, numbers.mjs hands the numbers on to a server on this machine, and any.mjs does every
// piece of all six answers from there. Then the server lies, one bit at a time, and has to be caught. Nothing is fetched from anywhere else.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { open as judge } from '../portable/judge.mjs'
import { main } from './any.mjs'
import { parts } from './council.mjs'
import { layout, multiplications, piece } from './pieces.mjs'
import { files } from './shelf.mjs'
import { tiny } from './tiny.mjs'
import { trace } from './trace.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)), sha = (b) => createHash('sha256').update(b).digest('hex'), hold = (x, what) => { if (!x) throw new Error(what) }, tmp = mkdtempSync(join(tmpdir(), 'yoriai-any-')), shelf = join(tmp, 'shelf')
// the files of a long answer: no part is cut, none is above the limit, none is lost
const long = files({ model: 'm', item: 'F01', numbers: { parts: [...Array(30)].map(() => [90e6, 'x']) } }); hold(long.numbers.length === 2 && long.numbers[0].bytes === 1890e6 && long.numbers[1].at === 1890e6 && long.numbers[0].bytes + long.numbers[1].bytes === 2700e6, 'the files of a long answer')
let lie = null, sent = 0
const server = http.createServer((q, a) => {           // files with parts of them, as a release and a publisher give them out, sent on once as a release does
  const at = join(tmp, decodeURIComponent(q.url.replace(/^\/on/, ''))), g = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range ?? '')
  if (!existsSync(at)) return a.writeHead(404).end(); if (q.url.startsWith('/shelf/')) return a.writeHead(302, { location: '/on' + q.url }).end()
  const b = Buffer.from(readFileSync(at)), part = g ? b.subarray(Number(g[1]), Number(g[2]) + 1) : b; if (lie && lie.test(q.url) && (g || !/numbers|gguf/.test(q.url))) part[part.length >> 1] ^= 1
  sent += part.length; a.writeHead(g ? 206 : 200).end(part)
}).listen(0, '127.0.0.1'); await once(server, 'listening'); const at = `http://127.0.0.1:${server.address().port}`, say = console.log
try {
  mkdirSync(shelf); const c = { models: {}, answers: [] }
  for (const arch of ['mistral3', 'gemma4']) {           // the second question goes beyond the window of the layers of gemma4 that see only the nearest tokens
    const file = join(tmp, arch + '.gguf'), g = tiny(arch, { window: 64 }), J = (writeFileSync(file, g), await judge(file)), exchanges = []
    for (const [i, content] of ['One?', 'A second question, longer than the first one by some words so that its rows fill more than one block of numbers.', 'And a third?'].entries()) {
      const request = JSON.stringify({ messages: [{ role: 'user', content }], max_tokens: 6 + i, temperature: 0, top_k: 1 }), out = join(tmp, `${arch}${i}`), response = J.ask(request), r = await trace(file, request, out), plan = layout(JSON.parse(readFileSync(join(out, 'plan.json'))))
      let times = 0; for (let k = 0; k < plan.leaves; k++) times += multiplications(piece(plan, k))
      c.answers.push({ model: arch, item: `F0${i + 1}`, seq: i, pieces: r.pieces, multiplications: times, plan_sha256: r.plan_sha256, leaves_sha256: r.leaves_sha256, numbers: { bytes: plan.bytes, sha256: plan.values_sha256, parts: parts(plan, join(out, 'values.bin')) } })
      exchanges.push({ seq: i, request_b64: Buffer.from(request).toString('base64'), response_b64: Buffer.from(JSON.stringify({ choices: [{ message: { content: response.content } }], portable: response })).toString('base64') }); rmSync(out, { recursive: true })
    }
    writeFileSync(join(tmp, arch + '.json'), JSON.stringify({ exchanges })); c.models[arch] = { bundle: relative(dirname(HERE), join(tmp, arch + '.json')), url: `${at}/${arch}.gguf`, size: g.length, sha256: sha(g) }
  }
  const list = join(tmp, 'council.json'), put = join(tmp, 'put'), have = join(tmp, 'have.txt'), all = c.answers.reduce((s, x) => s + x.pieces, 0); writeFileSync(list, JSON.stringify(c)); writeFileSync(put, `#!/bin/sh\nmkdir -p '${shelf}/'$RELEASE && cp "$@" '${shelf}/'$RELEASE/\n`); chmodSync(put, 0o755)
  const node = (...a) => new Promise((ok) => { const p = spawn(process.execPath, a, { env: { ...process.env, YORIAI_COUNCIL_FOR_TESTS: list }, stdio: ['ignore', 'pipe', 'inherit'] }); let o = ''; p.stdout.on('data', (d) => { o += d }); p.on('close', (code) => ok([code, o])) })
  const maker = (m, part) => node(join(HERE, 'numbers.mjs'), m, part, join(tmp, 'work-' + m + part[0]), have, put)
  for (const m of ['mistral3', 'gemma4']) for (const part of ['1/2', '2/2']) { const [code, o] = await maker(m, part); hold(code === 0 && o.includes('NUMBERS_SHARD_DONE'), `the numbers of ${m} ${part}: ${o}`) }
  const names = (await node(join(HERE, 'numbers.mjs'), '--names'))[1].trim().split('\n').map((l) => l.split(' ')), all_ = () => readdirSync(shelf, { recursive: true }).map(String).filter((f) => /\.(numbers\.\d|bin|json)$/.test(f)), got = all_()
  hold(names.length === 24 && got.length === 24 && names.every(([r, n, size]) => got.includes(`${r}/${n}`) && (!size || statSync(join(shelf, r, n)).size === Number(size))), 'the names of the files')
  // started again, it does only what is not there
  writeFileSync(have, got.filter((n) => !n.includes('/gemma4.F02.numbers')).map((n) => `${n.split('/')[1]} ${statSync(join(shelf, n)).size}\n`).join('')); const [code, o] = await maker('gemma4', '2/2'); hold(code === 0 && /1 answers, 1 to do/.test(o), `started again: ${o}`)
  const said = [], read = async (...a) => { said.length = 0; console.log = (x) => said.push(String(x)); try { return await main([...a, '--at', `${at}/shelf/`, '--list', list, '--dir', join(tmp, 'keep')], 'x') } finally { console.log = say } }
  sent = 0; hold(await read(String(all)) === 3 && said.at(-1) === `\nPIECES_SAME_UNSIGNED ${all} of ${all}, from 6 answers, 6 of them without a signed record`, `every piece of every answer: ${said.at(-1)}`)
  hold(await read('4', '--of', 'gemma/f02') === 3 && /^\nPIECES_SAME_UNSIGNED 4 of 4, from 1 answer, 1 of them without a signed record$/.test(said.at(-1)) && said.filter((l) => l.startsWith('gemma4 F02, piece')).length === 4, 'pieces of one answer')
  hold(await read('4', '--of', 'gemma/f02', '--ends', '1') === 3 && said.filter((l) => /the last numbers have the signed fingerprint/.test(l)).length === 1 && await read('2', '--ends', '0') === 3 && !said.some((l) => /last numbers/.test(l)), 'the last numbers of an answer')
  hold(await read('4', '--of', 'nobody').then(() => false, (e) => /no answer/.test(e.message)), 'an answer that is not there')
  // a server that turns one bit of the numbers, of the list, of the fingerprints, of the model's file
  lie = /numbers/; const slow = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => slow(f, Math.min(ms, 1), ...a)
  hold(await read('3', '--of', 'mistral3/F02').then(() => false, (e) => /not the recorded ones/.test(e.message)), 'a changed bit in the numbers was not noticed')
  for (const l of [/plan/, /leaves/]) { lie = l; rmSync(join(tmp, 'keep'), { recursive: true, force: true }); hold(await read('1').then(() => false, (e) => /not the file/.test(e.message)), `a changed bit in the ${l} was not noticed`) }
  globalThis.setTimeout = slow; lie = /gguf/; rmSync(join(tmp, 'keep'), { recursive: true, force: true }); const n = c.answers[0].pieces; hold(await read(String(n), '--of', 'mistral3/F01') === 1 && said.some((l) => l.includes('DIFFERENT')), "a changed bit in the model's file was not noticed")
  // numbers.mjs hands nothing on that is not what the list says
  lie = null; rmSync(shelf, { recursive: true }); mkdirSync(shelf); rmSync(have); c.answers[0].numbers.sha256 = '0'.repeat(64); writeFileSync(list, JSON.stringify(c)); const [no, why] = await maker('mistral3', '1/2'); hold(no === 1 && /F01 NOT HANDED ON: not what council.json says/.test(why) && all_().every((f) => !f.includes('F01')), `other numbers were handed on: ${why}`)
  console.log(`ANY_OK ${all} pieces of 6 answers from ${got.length} files, 5 lies noticed`)
} finally { server.close(); server.closeAllConnections(); rmSync(tmp, { recursive: true, force: true }) }
process.exit(0)
