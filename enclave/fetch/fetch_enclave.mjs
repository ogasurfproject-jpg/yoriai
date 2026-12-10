// SPDX-License-Identifier: Apache-2.0
// YORIAI enclave fetch (draft, yoriai-enclave-fetch-v1): the program that runs inside Confidential Space and calls a
// model provider itself. The requester never holds the TLS keys: it sends the API key sealed to the boot's X25519 key,
// and the enclave opens it, connects to the provider, checks the certificate's SCTs, sends the request, and signs a
// record of everything but the key into the per-boot hash chain. A run's start is put in the cosigned log, and the
// enclave makes no call before it has checked that it is there. Written new for YORIAI (Yakumo Co., Ltd.).
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import tls from 'node:tls'
import { checkCheckpoint, leafHash, verifyInclusion } from '../../js/log.js'
import { checkScts, hostMatches, logIndex, parseCert } from '../../js/x509ct.js'
import { QUESTIONS_FORMAT, SELECT_METHOD, asksQuestion, logEntry, selectQuestions } from '../../js/enclave_fetch.js'
import { canonicalBytes, recordHash, sha256hex, startBoot } from '../core/enclave_core.mjs'

export const VERSION = '0.1.0-draft'
export const PROVIDERS = {
  anthropic: { host: 'api.anthropic.com', path: '/v1/messages', key_header: 'x-api-key', key_format: 'raw', headers: [['anthropic-version', '2023-06-01'], ['content-type', 'application/json']] },
  openai: { host: 'api.openai.com', path: '/v1/chat/completions', key_header: 'authorization', key_format: 'bearer', headers: [['content-type', 'application/json']] },
  // Google's Gemini models through Google's own OpenAI-compatible path: one fixed path for every model (the model is in
  // the body), and the key in a header. The native path names the model in the path, and its key may ride in the URL,
  // where the record would keep it; neither is used.
  gemini: { host: 'generativelanguage.googleapis.com', path: '/v1beta/openai/chat/completions', key_header: 'authorization', key_format: 'bearer', headers: [['content-type', 'application/json']] },
  xai: { host: 'api.x.ai', path: '/v1/chat/completions', key_header: 'authorization', key_format: 'bearer', headers: [['content-type', 'application/json']] }
}
const MAX_RESPONSE = 8 * 1024 * 1024

// ---------- Bitcoin: the newest block two explorers agree on ----------
async function getText (url, { timeoutMs = 20000, trim = true } = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' })
  if (r.status !== 200) throw new Error(`${new URL(url).host}: HTTP ${r.status}`)
  const t = await r.text()
  return trim ? t.trim() : t
}
export async function blockAt (explorers, height) {
  const hashes = await Promise.all(explorers.map((e) => getText(`${e}/block-height/${height}`)))
  if (!/^[0-9a-f]{64}$/.test(hashes[0]) || hashes.some((h) => h !== hashes[0])) throw new Error(`the explorers disagree on block ${height}`)
  const headers = await Promise.all(explorers.map((e) => getText(`${e}/block/${hashes[0]}/header`)))
  if (!/^[0-9a-f]{160}$/.test(headers[0]) || headers.some((h) => h !== headers[0])) throw new Error(`the explorers disagree on the header of block ${height}`)
  if (sha256hex(Buffer.from(sha256hex(Buffer.from(headers[0], 'hex')), 'hex')).match(/../g).reverse().join('') !== hashes[0]) throw new Error('a header that does not hash to its block')
  return { height, hash: hashes[0], header: headers[0] }
}
export async function newestBlock (explorers) {
  const tips = await Promise.all(explorers.map((e) => getText(`${e}/blocks/tip/height`)))
  const h = Math.min(...tips.map((t) => { if (!/^\d{1,9}$/.test(t)) throw new Error('a tip that is not a height'); return Number(t) }))
  return blockAt(explorers, h)
}

// ---------- the log: append an entry, then wait for a cosigned checkpoint that includes it ----------
export class LogClient {
  constructor ({ base, origin, vkey, witnesses, minCosigners = 1, pollMs = 60000, waitMs = 3 * 3600 * 1000 }) { Object.assign(this, { base, origin, vkey, witnesses, minCosigners, pollMs, waitMs }) }
  // The log takes an entry only with what shows where it came from (LOG.md section 12): the boot record, the record the
  // entry names, and the boot's attestation.
  async append (entry, { boot, record, attestation } = {}) {
    const r = await fetch(`${this.base}/log/enclave`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry, boot, record, attestation }), signal: AbortSignal.timeout(30000) })
    if (r.status !== 200) { let why = ''; try { why = String((await r.json()).error || '').slice(0, 200) } catch {} throw new Error(`log append: HTTP ${r.status}${why ? ': ' + why : ''}`) }
    const j = await r.json()
    if (!Number.isSafeInteger(j.index)) throw new Error('log append: no index')
    return j.index
  }

  // One look: the newest checkpoint, checked against the pinned log key and witnesses, and an inclusion proof under it.
  async proofOnce (entry, index) {
    // before any witness has cosigned, the log has no checkpoint to serve (404): not yet, not an error
    const cr = await fetch(`${this.base}/log/checkpoint`, { signal: AbortSignal.timeout(20000), redirect: 'error' })
    if (cr.status === 404) return null
    if (cr.status !== 200) throw new Error(`${new URL(this.base).host}: HTTP ${cr.status}`)
    const checkpoint = await cr.text()
    const c = await checkCheckpoint(checkpoint, { logVkey: this.vkey, witnesses: this.witnesses, origin: this.origin })
    if (!c.ok) throw new Error('the log served a checkpoint that does not hold: ' + c.why)
    if (c.size <= index || c.cosigners.length < this.minCosigners) return null
    const j = JSON.parse(await getText(`${this.base}/log/inclusion?index=${index}&size=${c.size}`))
    if (!Array.isArray(j.path) || !verifyInclusion(index, c.size, leafHash(entry), j.path.map((x) => Uint8Array.from(Buffer.from(x, 'hex'))), c.root)) throw new Error('the log served an inclusion proof that does not hold')
    return { entry, index, size: c.size, path: j.path, checkpoint }
  }

  async proof (entry, index) {
    const until = Date.now() + this.waitMs
    for (;;) {
      const p = await this.proofOnce(entry, index)
      if (p) return p
      if (Date.now() + this.pollMs > until) throw new Error('no cosigned checkpoint includes the entry in time')
      await new Promise((resolve) => setTimeout(resolve, this.pollMs))
    }
  }
}

// ---------- the TLS call, made by the enclave itself ----------
// tlsTest: {ca, lookup, port} ONLY in local tests (a throwaway CA and a local fake provider). An enclave never sets it.
export function callProvider ({ provider, bodyBytes, apiKey, logs, minScts, tlsTest = null, timeoutMs = 180000 }) {
  const p = PROVIDERS[provider]
  const keyValue = p.key_format === 'bearer' ? 'Bearer ' + apiKey.toString('utf8') : apiKey.toString('utf8')
  const publicHeaders = [['host', p.host], ...p.headers, ['content-length', String(bodyBytes.length)], ['connection', 'close']]
  const request = { method: 'POST', host: p.host, path: p.path, headers: publicHeaders, key_header: p.key_header, body_b64: bodyBytes.toString('base64') }
  return new Promise((resolve) => {
    const out = { request, sent: false, tls: null, ct: null, response: null, error: null }
    let settled = false
    const finish = (err) => { if (settled) return; settled = true; if (err && !out.error) out.error = String(err.message || err).slice(0, 300); resolve(out) }
    const opts = { host: p.host, port: 443, servername: p.host, ALPNProtocols: ['http/1.1'], rejectUnauthorized: true, minVersion: 'TLSv1.2' }
    if (tlsTest) Object.assign(opts, { ca: tlsTest.ca, lookup: tlsTest.lookup, port: tlsTest.port })
    const s = tls.connect(opts, () => {
      try {
        const chain = []; const seen = new Set(); let c = s.getPeerCertificate(true)
        while (c && c.raw && !seen.has(c.fingerprint256)) { seen.add(c.fingerprint256); chain.push(c.raw.toString('base64')); c = c.issuerCertificate }
        out.tls = { version: s.getProtocol(), cipher: s.getCipher().name, alpn: s.alpnProtocol || null, servername: p.host, remote: s.remoteAddress || null, chain_der_b64: chain }
        const certs = chain.map((x) => parseCert(Buffer.from(x, 'base64')))
        if (!hostMatches(certs[0].san, p.host)) throw new Error('certificate: not for ' + p.host)
        if (certs.length < 2) throw new Error('certificate: the server sent no issuer')
        const sc = checkScts(certs[0], certs[1], logs)
        out.ct = { valid: sc.valid.map((v) => ({ log: v.log, operator: v.operator, timestamp: v.timestamp })), problems: sc.problems }
        if (sc.valid.length < minScts) throw new Error(`ct: ${sc.valid.length} valid SCTs from distinct listed logs, ${minScts} needed; the request was not sent`)
      } catch (e) { out.error = String(e.message || e).slice(0, 300); s.destroy(); return finish() }
      // the key goes into the encrypted stream only; it is never kept, logged or put in the record
      const head = publicHeaders.slice(0, -1).map(([k, v]) => `${k}: ${v}\r\n`).join('') + `${p.key_header}: ${keyValue}\r\nconnection: close\r\n\r\n`
      s.write(Buffer.concat([Buffer.from(`POST ${p.path} HTTP/1.1\r\n` + head), bodyBytes]))
      out.sent = true
    })
    const parts = []; let n = 0
    s.on('data', (d) => { n += d.length; if (n > MAX_RESPONSE) { out.error = 'response larger than 8 MB'; s.destroy() } else parts.push(d) })
    s.on('end', () => {
      const raw = Buffer.concat(parts)
      const m = /^HTTP\/1\.1 (\d{3}) /.exec(raw.subarray(0, 64).toString('latin1'))
      if (out.sent) out.response = { raw_b64: raw.toString('base64'), bytes: raw.length, status: m ? Number(m[1]) : null }
      if (out.sent && !m) out.error = 'no HTTP status line in the response'
      finish()
    })
    s.on('error', (e) => finish(e))
    s.setTimeout(timeoutMs, () => { s.destroy(new Error('timeout')) })
    s.on('close', () => finish())
  })
}

// ---------- the app ----------
export class FetchEnclave {
  // policy: {audience, explorers: [base, base], ctLogList (object), ctLogListSha256, minScts, log: LogClient options}
  constructor ({ launcher, policy, testSeed = null, tlsTest = null, port = 8080, host = '0.0.0.0' }) {
    Object.assign(this, { launcher, policy, testSeed, tlsTest, port, host })
    this.logs = logIndex(policy.ctLogList)
    this.log = new LogClient(policy.log)
    this.run = null
  }

  async start () {
    const block = await newestBlock(this.policy.explorers)
    const policyPublic = {
      providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { host: v.host, path: v.path, key_header: v.key_header }])),
      ct_log_list_sha256: this.policy.ctLogListSha256, min_scts: this.policy.minScts,
      log: { origin: this.policy.log.origin, vkey: this.policy.log.vkey, witnesses: this.policy.log.witnesses, min_cosigners: this.policy.log.minCosigners },
      explorers: this.policy.explorers, trust: this.tlsTest ? 'test-ca' : 'system-roots'
    }
    const b = await startBoot({ launcher: this.launcher, audience: this.policy.audience, testSeed: this.testSeed, bootBody: { code: { name: 'yoriai-enclave-fetch', version: VERSION }, policy: policyPublic, block } })
    Object.assign(this, b)
    return b.record
  }

  // POST /runs: {plan, questions, wrapped_key}
  async startRun ({ plan, questions, wrapped_key: wrapped }) {
    if (this.run && !this.run.ended) throw httpError(409, 'a run is open')
    if (!plan || !PROVIDERS[plan.provider]) throw httpError(400, 'unknown provider')
    const s = plan.selection || {}
    if (s.method !== SELECT_METHOD || !Number.isSafeInteger(s.height) || !Number.isSafeInteger(s.k) || s.k < 1) throw httpError(400, 'the plan names no selection')
    if (!questions || questions.format !== QUESTIONS_FORMAT || !Array.isArray(questions.questions) || s.k > questions.questions.length) throw httpError(400, 'no question bundle')
    const bundleSha = sha256hex(canonicalBytes(questions))
    if (!questions.selection || sha256hex(canonicalBytes(questions.selection)) !== sha256hex(canonicalBytes(s))) throw httpError(400, 'the plan\'s selection is not the one fixed in the question bundle')
    if (bundleSha !== plan.bundle_sha256) throw httpError(400, 'the question bundle is not the one the plan names')
    let apiKey
    try { apiKey = this.boot.openSecret(wrapped, { purpose: 'api_key', provider: plan.provider }) } catch { throw httpError(400, 'the wrapped key does not open for this boot and provider') }
    const now = await newestBlock(this.policy.explorers)
    if (now.height < s.height) { apiKey.fill(0); throw httpError(425, `the selection block ${s.height} is not mined yet (newest ${now.height})`) }
    const selectionBlock = await blockAt(this.policy.explorers, s.height)
    const selected = selectQuestions(questions.questions.map((q) => q.id), selectionBlock.hash, s.k)
    const id = randomBytes(16).toString('hex')
    const start = await this.chain.append('run_start', { run: id, plan, bundle_sha256: bundleSha, selection_block: selectionBlock, selected, block: now })
    const entry = logEntry('start', start)
    const index = await this.log.append(entry, this.provenance(start))
    this.run = { id, plan, questions, texts: Object.fromEntries(questions.questions.map((q) => [q.id, q.text])), selected, start, entry, index, apiKey, open: null, calls: [], ended: false }
    return { run: id, selected, start, log_index: index }
  }

  // POST /runs/:id/open: waits until a cosigned checkpoint includes the start entry, then records that it saw it.
  async openRun (id) {
    const r = this.mustRun(id)
    if (r.open) return { open: r.open }
    const proof = await this.log.proof(r.entry, r.index)
    r.open = await this.chain.append('run_open', { run: id, start_seq: r.start.seq, start_hash: recordHash(r.start), log: proof, block: await newestBlock(this.policy.explorers) })
    return { open: r.open }
  }

  // POST /runs/:id/calls: {question_id, body}
  async call (id, { question_id: qid, body }) {
    const r = this.mustRun(id)
    if (!r.open) throw httpError(409, 'the start of the run is not yet confirmed in the cosigned log')
    if (!r.selected.includes(qid)) throw httpError(400, 'that question was not selected')
    const bodyBytes = Buffer.from(JSON.stringify(body))
    if (!asksQuestion(bodyBytes.toString('utf8'), r.texts[qid])) throw httpError(400, 'the body does not ask that question')
    const block = await newestBlock(this.policy.explorers)
    const res = await callProvider({ provider: r.plan.provider, bodyBytes, apiKey: r.apiKey, logs: this.logs, minScts: this.policy.minScts, tlsTest: this.tlsTest })
    const rec = await this.chain.append('call', { run: id, call_no: r.calls.length, provider: r.plan.provider, question_id: qid, block, ...res })
    r.calls.push(rec)
    return { record: rec }
  }

  // POST /runs/:id/end
  async endRun (id) {
    const r = this.mustRun(id)
    if (!r.open) throw httpError(409, 'the run was never opened')
    r.apiKey.fill(0); r.apiKey = null
    const answered = new Set(r.calls.filter((c) => c.body.sent === true && c.body.error === null).map((c) => c.body.question_id))
    const complete = r.selected.every((q) => answered.has(q))
    const end = await this.chain.append('run_end', { run: id, start_seq: r.start.seq, calls: r.calls.length, complete, block: await newestBlock(this.policy.explorers) })
    r.ended = true
    const entry = logEntry('end', end)
    const index = await this.log.append(entry, this.provenance(end))
    r.end = { record: end, entry, index }
    return { end, log_index: index }
  }

  async endProof (id) { const r = this.mustRun(id, true); if (!r.end) throw httpError(409, 'not ended'); return { proof: await this.log.proofOnce(r.end.entry, r.end.index) } }
  provenance (record) { return { boot: this.chain.records[0], record, attestation: this.attestations } }
  mustRun (id, ended = false) { if (!this.run || this.run.id !== id || (this.run.ended && !ended)) throw httpError(404, 'no such open run'); return this.run }

  listen () {
    const routes = async (req, body) => {
      const u = new URL(req.url, 'http://x')
      const m = u.pathname.match(/^\/runs\/([0-9a-f]{32})\/(open|calls|end|end_proof)$/)
      if (req.method === 'GET' && u.pathname === '/tee/attestations') return this.attestations
      if (req.method === 'GET' && u.pathname === '/records') return { records: this.chain.from(Number(u.searchParams.get('from') || 0)) }
      if (req.method === 'POST' && u.pathname === '/runs') return this.startRun(body)
      if (m && req.method === 'POST' && m[2] === 'open') return this.openRun(m[1])
      if (m && req.method === 'POST' && m[2] === 'calls') return this.call(m[1], body)
      if (m && req.method === 'POST' && m[2] === 'end') return this.endRun(m[1])
      if (m && req.method === 'GET' && m[2] === 'end_proof') return this.endProof(m[1])
      throw httpError(404, 'not found')
    }
    this.server = http.createServer((req, res) => {
      const parts = []; let n = 0
      req.on('data', (d) => { n += d.length; if (n < 4 * 1024 * 1024) parts.push(d) })
      req.on('end', async () => {
        let status = 200; let out
        try { out = await routes(req, parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}) } catch (e) { status = e.status || 500; out = { error: String(e.message || e).slice(0, 300) } }
        const data = Buffer.from(JSON.stringify(out))
        res.writeHead(status, { 'content-type': 'application/json', 'content-length': data.length })
        res.end(data)
      })
    })
    return new Promise((resolve) => this.server.listen(this.port, this.host, () => resolve(this.server.address().port)))
  }
}
function httpError (status, msg) { const e = new Error(msg); e.status = status; return e }
