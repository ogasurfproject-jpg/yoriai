// SPDX-License-Identifier: Apache-2.0
// YORIAI attested judge (yoriai-attested-judge-v1): the program that runs inside Confidential Space, fetches a
// model's open weights from their publisher, checks their SHA-256 against the value fixed in the image's policy, starts
// a llama.cpp server on them (llama-server, or the portable judge of ../../portable), and answers through it with a fixed,
// greedy generation setting. Google's token (and the raw TDX evidence) is asked for over the boot's keys AND the weights'
// SHA-256, and every answer is signed into the per-boot hash chain of the shared skeleton (../core). Written new for YORIAI (Yakumo Co., Ltd.); no code of attestor-core or
// REMORA. Shared skeleton: ../core/enclave_core.mjs (Boot, Launcher, Chain, canonicalBytes).
import { createHash } from 'node:crypto'
import { chmodSync, createWriteStream, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import http from 'node:http'
import { dirname, join } from 'node:path'
import { spawn } from 'node:child_process'
import { Boot, Chain, canonicalBytes, recordHash, sha256hex, ZERO } from '../core/enclave_core.mjs'
import { newestBlock } from '../fetch/fetch_enclave.mjs'

export const VERSION = '0.3.0'
export const FORMAT = 'yoriai-attested-judge-v1'
export const BUNDLE_FORMAT = 'yoriai-attested-judge-bundle-v1'
export const JOB_FORMAT = 'yoriai-judge-job-v1'
export const WEIGHTS_NONCE_PREFIX = 'yoriai_weights:' // 15 + 64 = 79 bytes, next to the 78-byte keyset nonce
// What a client may send for one answer. Everything that shapes sampling is fixed by the enclave, not by the client.
const CLIENT_KEYS = ['id', 'messages', 'max_tokens']
const MAX_MESSAGES_BYTES = 256 * 1024
const MAX_RESPONSE = 4 * 1024 * 1024

// ---------- the weights: download from the publisher, hash while writing, refuse anything else ----------
// model: {name, url, size, sha256}. Follows the publisher's redirect (Hugging Face sends a 302 to its CDN).
export async function fetchWeights (model, path, { timeoutMs = 3 * 3600 * 1000, fetchImpl = fetch } = {}) {
  mkdirSync(dirname(path), { recursive: true })
  rmSync(path, { force: true })
  const t0 = Date.now()
  const r = await fetchImpl(model.url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) })
  if (r.status !== 200 || !r.body) throw new Error(`weights: HTTP ${r.status} from ${new URL(model.url).host}`)
  const h = createHash('sha256')
  let n = 0
  const out = createWriteStream(path, { mode: 0o600 })
  try {
    for await (const chunk of r.body) {
      n += chunk.length
      if (n > model.size) throw new Error(`weights: more than the pinned ${model.size} bytes`)
      h.update(chunk)
      if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve))
    }
  } finally { await new Promise((resolve) => out.end(resolve)) }
  const sha256 = h.digest('hex')
  if (n !== model.size || sha256 !== model.sha256) {
    rmSync(path, { force: true })
    throw new Error(`weights: got ${n} bytes with SHA-256 ${sha256}, the policy pins ${model.size} bytes with ${model.sha256}`)
  }
  chmodSync(path, 0o444) // read-only from here on; llama.cpp opens it read-only
  if (statSync(path).size !== n) throw new Error('weights: the file on disk is not what was hashed')
  return { name: model.name, url: model.url, size: n, sha256, seconds: Math.round((Date.now() - t0) / 1000) }
}

// ---------- llama.cpp's server, started by the enclave on the checked file, listening on loopback only ----------
export function llamaArgs (llama, weightsPath, port) {
  const s = llama.server
  return ['-m', weightsPath, '--host', '127.0.0.1', '--port', String(port),
    '-t', String(s.threads), '-tb', String(s.threads_batch), '-c', String(s.ctx_size), '-b', String(s.batch_size),
    '-ub', String(s.ubatch_size), '-np', '1', '--no-cont-batching', '--no-cache-prompt', '-fa', s.flash_attn,
    '--no-webui', '--no-slots', '--jinja', '--offline', '--log-disable']
}

// What answers for this model: llama-server, or, for a model whose policy entry says engine "portable", the portable judge
// (portable/serve.mjs), the same llama.cpp as WebAssembly behind the same addresses. The portable judge is used only when
// its module's files are the pinned ones, and its build_info has to name that module.
export function engineOf (policy, model) {
  if ((model.engine ?? 'llama-server') === 'llama-server') {
    const l = policy.llama
    return { binary: l.binary, args: (weights, port) => llamaArgs(l, weights, port),
      check: (info) => { const built = info.split('-')[1] || ''; return !l.commit || (built.length >= 7 && l.commit.startsWith(built)) } }
  }
  const p = policy.portable; const pin = p?.modules?.[model.module]
  if (model.engine !== 'portable' || !pin) throw new Error(`the policy names no engine for ${model.name}`)
  for (const [ext, want] of [['wasm', pin.wasm_sha256], ['mjs', pin.js_sha256]]) {
    const got = sha256hex(readFileSync(join(p.dir, `yoriai-judge-${model.module}.${ext}`)))
    if (got !== want) throw new Error(`the ${ext} file of the module ${model.module} is ${got}, the policy pins ${want}`)
  }
  const s = p.server
  return { binary: p.binary === 'node' ? process.execPath : p.binary, // the Node.js this program itself runs on
    args: (weights, port) => [p.script, '-m', weights, '--host', '127.0.0.1', '--port', String(port), '-t', String(s.threads), '-tb', String(s.threads_batch), '-c', String(s.ctx_size),
      '-b', String(s.batch_size), '-ub', String(s.ubatch_size), '-np', '1', '--no-cont-batching', '--no-cache-prompt', '-fa', s.flash_attn, '--module', model.module, '--dir', p.dir],
    check: (info) => info === `wasm-${p.commit.slice(0, 7)}-${model.module}-${pin.wasm_sha256}` }
}

export class Llama {
  constructor ({ binary, args, port, startTimeoutMs = 15 * 60 * 1000 }) { Object.assign(this, { binary, args, port, startTimeoutMs }) }
  async start () {
    this.proc = spawn(this.binary, this.args, { stdio: ['ignore', 'ignore', 'pipe'] })
    this.exited = null
    this.proc.on('exit', (code, sig) => { this.exited = `llama-server exited (${code === null ? sig : code})` })
    this.proc.stderr.on('data', () => {}) // never echoed: a prompt must not reach the serial console
    const until = Date.now() + this.startTimeoutMs
    for (;;) {
      if (this.exited) throw new Error(this.exited)
      try { const r = await this.get('/health'); if (r.status === 200) break } catch {}
      if (Date.now() > until) throw new Error('llama-server did not become healthy')
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    const p = await this.get('/props')
    if (p.status !== 200) throw new Error(`llama-server /props: HTTP ${p.status}`)
    this.props = JSON.parse(p.body.toString('utf8'))
    return this.props
  }

  request (method, path, body = null) {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: this.port, method, path, headers: body ? { 'content-type': 'application/json', 'content-length': body.length } : {}, timeout: 30 * 60 * 1000 }, (res) => {
        const parts = []; let n = 0
        res.on('data', (d) => { n += d.length; if (n > MAX_RESPONSE) req.destroy(new Error('llama-server answer too long')); else parts.push(d) })
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts) }))
      })
      req.on('timeout', () => req.destroy(new Error('llama-server timeout')))
      req.on('error', reject)
      req.end(body || undefined)
    })
  }

  get (path) { return this.request('GET', path) }
  post (path, bytes) { return this.request('POST', path, bytes) }
  stop () { if (this.proc && !this.exited) this.proc.kill('SIGTERM') }
}

// The OpenAI-shaped answer text of llama-server, or null.
export function outputText (responseBytes) {
  try { const j = JSON.parse(responseBytes.toString('utf8')); const c = j.choices[0].message.content; return typeof c === 'string' ? c : null } catch { return null }
}

// The exact body sent to llama-server: the client's messages and the fixed generation setting, nothing else.
export function llamaBody (generation, messages, maxTokens) {
  const g = generation.request
  return canonicalBytes({ messages, max_tokens: maxTokens, stream: false, ...g })
}

// The chain of this app: the skeleton's Chain with this format in every record (the skeleton's Chain writes the enclave fetch format).
class JudgeChain extends Chain {
  append (kind, body) {
    const run = async () => {
      const r = { format: FORMAT, boot: this.boot.id, seq: this.records.length, prev: this.head, kind, body }
      r.sig = this.boot.sign(r)
      canonicalBytes(r)
      this.records.push(r)
      return r
    }
    const p = this.lock.then(run)
    this.lock = p.catch(() => {})
    return p
  }
}

// ---------- the app ----------
// policy (baked into the image): {audience, explorers, block_refresh_s, models: [{name, url, size, sha256}],
//   llama: {binary, server: {...}}, portable: {binary, script, dir, commit, modules: {<kind>: {wasm_sha256, js_sha256}}, server: {...}},
//   generation: {request: {...}, max_tokens_cap}}. A model with engine "portable" and a module runs on the portable judge.
export class JudgeEnclave {
  constructor ({ launcher, policy, modelName, weightsPath, llamaPort = 8091, testSeed = null }) {
    Object.assign(this, { launcher, policy, modelName, weightsPath, llamaPort, testSeed })
    this.lock = Promise.resolve()
    this.lastBlock = null; this.lastBlockAt = 0
    this.exchanges = []
    this.ended = false
  }

  async block () {
    const ttl = (this.policy.block_refresh_s ?? 300) * 1000
    if (!this.lastBlock || Date.now() - this.lastBlockAt >= ttl) {
      let b = null; let why = null
      // An explorer that does not have the newest block yet (it answers 404), or a short loss of the network, is asked again.
      for (let k = 0; k < 4 && !b; k++) {
        if (k) await new Promise((resolve) => setTimeout(resolve, this.policy.block_retry_ms ?? 15000))
        try {
          b = await newestBlock(this.policy.explorers)
          if (this.lastBlock && b.height < this.lastBlock.height) { b = null; throw new Error('the explorers went back to an older block') }
        } catch (e) { why = e }
      }
      if (b) { this.lastBlock = b; this.lastBlockAt = Date.now() } else {
        // Still nothing: a run goes on under the block it has, for at most an hour, and asks again after the usual time.
        if (!this.lastBlock || Date.now() - (this.lastBlockSeen ?? this.lastBlockAt) > 3600 * 1000) throw why
        this.lastBlockSeen ??= this.lastBlockAt; this.lastBlockAt = Date.now()
        return this.lastBlock
      }
      this.lastBlockSeen = null
    }
    return this.lastBlock
  }

  // Weights first: no key, no token and no record exists unless the weights are the pinned ones.
  async start () {
    const model = (this.policy.models || []).find((m) => m.name === this.modelName)
    if (!model) throw new Error(`no model named ${String(this.modelName).slice(0, 60)} in the policy`)
    const engine = engineOf(this.policy, model)
    this.weights = await fetchWeights(model, this.weightsPath, { fetchImpl: this.policy.fetchImpl || fetch })
    this.llama = new Llama({ binary: engine.binary, args: engine.args(this.weightsPath, this.llamaPort), port: this.llamaPort })
    const props = await this.llama.start()
    if (props.model_path !== this.weightsPath) throw new Error('llama-server serves another file than the checked one')
    if (!engine.check(String(props.build_info ?? ''))) throw new Error('llama-server is not the pinned build')
    const block = await this.block()
    const boot = new Boot({ testSeed: this.testSeed, extraKeyset: { suite: FORMAT } })
    const nonces = boot.nonces([WEIGHTS_NONCE_PREFIX + this.weights.sha256])
    const token = await this.launcher.token(this.policy.audience, nonces)
    const ev = await this.launcher.evidence(nonces)
    this.attestations = { format: FORMAT, boot: boot.id, keyset: boot.keyset, nonces, gcp: token, ...(ev.evidence ? { evidence: ev.evidence } : { evidence_error: ev.error }) }
    this.boot = boot
    this.chain = new JudgeChain(boot)
    const attestation = { token_sha256: sha256hex(Buffer.from(token)), evidence_sha256: ev.evidence ? sha256hex(canonicalBytes(ev.evidence)) : null, evidence_error: ev.evidence ? null : ev.error }
    this.bootRecord = await this.chain.append('boot', {
      keyset: boot.keyset, attestation, code: { name: 'yoriai-attested-judge', version: VERSION },
      weights: { name: this.weights.name, url: this.weights.url, size: this.weights.size, sha256: this.weights.sha256 },
      llama: { build_info: String(props.build_info ?? ''), args: engine.args('<weights>', '<port>'), total_slots: props.total_slots ?? null },
      generation: this.policy.generation, explorers: this.policy.explorers, block
    })
    return this.bootRecord
  }

  // One answer. Serialized: one prompt at a time through one slot.
  answer (req) {
    const run = async () => {
      if (this.ended) throw httpError(409, 'this boot has ended')
      if (!req || typeof req !== 'object' || Array.isArray(req)) throw httpError(400, 'not an object')
      const extra = Object.keys(req).filter((k) => !CLIENT_KEYS.includes(k))
      if (extra.length) throw httpError(400, `the enclave fixes the generation; not accepted: ${extra.slice(0, 5).join(', ')}`)
      const msgs = req.messages
      if (!Array.isArray(msgs) || !msgs.length || !msgs.every((m) => m && typeof m === 'object' && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string' && Object.keys(m).length === 2)) throw httpError(400, 'messages must be [{role, content}] with string content')
      // A system message first: templates such as Ministral 3's put today's date in when there is none.
      if (msgs[0].role !== 'system') throw httpError(400, 'the first message must be the system message')
      if (Buffer.byteLength(JSON.stringify(msgs)) > MAX_MESSAGES_BYTES) throw httpError(413, 'messages too long')
      const cap = this.policy.generation.max_tokens_cap
      const maxTokens = req.max_tokens === undefined ? cap : req.max_tokens
      if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > cap) throw httpError(400, `max_tokens must be 1 to ${cap}`)
      const item = req.id === undefined ? null : String(req.id).slice(0, 80)
      const sent = llamaBody(this.policy.generation, msgs, maxTokens)
      const block = await this.block()
      let res; let error = null
      try { res = await this.llama.post('/v1/chat/completions', sent) } catch (e) { error = String(e.message || e).slice(0, 200); res = { status: 0, body: Buffer.alloc(0) } }
      if (!error && res.status !== 200) error = `llama-server HTTP ${res.status}`
      const text = outputText(res.body)
      const rec = await this.chain.append('answer', {
        item, request_sha256: sha256hex(sent), response_sha256: sha256hex(res.body),
        output_sha256: text === null ? null : sha256hex(Buffer.from(text, 'utf8')),
        weights_sha256: this.weights.sha256, generation_sha256: sha256hex(canonicalBytes(this.policy.generation)),
        max_tokens: maxTokens, status: res.status, error, block
      })
      this.exchanges.push({ seq: rec.seq, request_b64: sent.toString('base64'), response_b64: res.body.toString('base64') })
      return { record: rec, output: text, request_b64: sent.toString('base64'), response_b64: res.body.toString('base64') }
    }
    const p = this.lock.then(run)
    this.lock = p.catch(() => {})
    return p
  }

  // A job (batch mode): {format, items: [{id, messages, max_tokens?}]}. One job record, every item once, one end.
  async runJob (job, jobBytes) {
    if (!job || job.format !== JOB_FORMAT || !Array.isArray(job.items) || !job.items.length) throw new Error('not a ' + JOB_FORMAT)
    const ids = job.items.map((x) => x && x.id)
    if (!ids.every((x) => typeof x === 'string' && x.length && x.length <= 80) || new Set(ids).size !== ids.length) throw new Error('job items need distinct string ids')
    const jobRec = await this.chain.append('job', { job_sha256: sha256hex(jobBytes), items: ids.length, block: await this.block() })
    let errors = 0
    for (const it of job.items) {
      try { const a = await this.answer(it); if (a.record.body.error) errors++ } catch (e) {
        errors++
        await this.chain.append('answer', { item: it.id, request_sha256: null, response_sha256: null, output_sha256: null, weights_sha256: this.weights.sha256, generation_sha256: sha256hex(canonicalBytes(this.policy.generation)), max_tokens: null, status: 0, error: 'refused: ' + String(e.message || e).slice(0, 160), block: await this.block() })
      }
    }
    return this.end({ job_seq: jobRec.seq, errors })
  }

  async end (extra = {}) {
    const run = async () => {
      if (this.ended) throw httpError(409, 'already ended')
      const answers = this.chain.records.filter((r) => r.kind === 'answer').length
      const rec = await this.chain.append('end', { answers, ...extra, block: await this.block() })
      this.ended = true
      return rec
    }
    const p = this.lock.then(run)
    this.lock = p.catch(() => {})
    return p
  }

  // jobBytes: the job file exactly as read, so that its SHA-256 can be checked against the job record.
  bundle (jobBytes = null) {
    const a = this.attestations
    return { format: BUNDLE_FORMAT, attestation: { gcp: a.gcp, ...(a.evidence ? { evidence: a.evidence } : { evidence_error: a.evidence_error }) }, records: this.chain.records, exchanges: this.exchanges, ...(jobBytes ? { job_b64: jobBytes.toString('base64') } : {}) }
  }

  listen (port = 8080, host = '0.0.0.0') {
    const routes = async (req, body) => {
      const u = new URL(req.url, 'http://x')
      if (req.method === 'GET' && u.pathname === '/tee/attestations') return this.attestations
      if (req.method === 'GET' && u.pathname === '/records') return { records: this.chain.from(Number(u.searchParams.get('from') || 0)) }
      if (req.method === 'GET' && u.pathname === '/bundle') return this.bundle()
      if (req.method === 'POST' && u.pathname === '/answer') return this.answer(body)
      if (req.method === 'POST' && u.pathname === '/end') return { end: await this.end() }
      throw httpError(404, 'not found')
    }
    this.server = http.createServer((req, res) => {
      const parts = []; let n = 0
      req.on('data', (d) => { n += d.length; if (n < MAX_MESSAGES_BYTES * 2) parts.push(d) })
      req.on('end', async () => {
        let status = 200; let out
        try { out = await routes(req, parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}) } catch (e) { status = e.status || 500; out = { error: String(e.message || e).slice(0, 300) } }
        const data = Buffer.from(JSON.stringify(out))
        res.writeHead(status, { 'content-type': 'application/json', 'content-length': data.length })
        res.end(data)
      })
    })
    return new Promise((resolve) => this.server.listen(port, host, () => resolve(this.server.address().port)))
  }

  close () { if (this.server) this.server.close(); if (this.llama) this.llama.stop() }
}
function httpError (status, msg) { const e = new Error(msg); e.status = status; return e }
export { recordHash, ZERO }
