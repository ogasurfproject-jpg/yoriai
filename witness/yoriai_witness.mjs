#!/usr/bin/env node
// YORIAI witness caller (yoriai-witness-v1).
//
// Asks a model the way election.py does, but through an attestor that sits in the TLS connection.
// The attestor relays the encrypted bytes, checks the provider's certificate and handshake, then
// signs the request (the API key stays hidden from it) and the whole response body. Anyone can
// then check the reply against the provider's own TLS answer: see WITNESS.md and js/witness.js.
//
//   node yoriai_witness.mjs ask <request.json> <out.json>   ask once, write the witness record
//   node yoriai_witness.mjs check <witness.json> [<request.json>]   check a record again
//   node yoriai_witness.mjs owner                            print the requester address
//
// request.json: {"provider":"anthropic","model":"...","system":"...","user":"...","max_tokens":1024}
// options: --attestor <wss url>   default: Reclaim's public attestor
// test only (never for real records): --base <https url> --extra-ca <pem> --key-file <file>
//                                     --attestors <file> --owner-key <file>
//
// API keys are read the way election.py reads them (env, then ~/.hs_<name>_key and ~/.hs_keys/...)
// and are passed only to the attestor client as hidden headers. Nothing here prints a key.

import { readFileSync, writeFileSync, writeSync, existsSync, mkdirSync, renameSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { randomBytes, createECDH } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const W = await import(existsSync(join(HERE, 'witness.js')) ? join(HERE, 'witness.js') : join(HERE, '..', 'js', 'witness.js'))

export const DEFAULT_ATTESTOR = 'wss://attestor.reclaimprotocol.org/ws'
const UA = 'yoriai-witness/1 (+https://yoriai-ai.com)'
const OFFICIAL_LIST = 'https://api.reclaimprotocol.org/api/attestors'

// ------------------------------------------------------------------------------------------
// arguments
// ------------------------------------------------------------------------------------------
const argv = process.argv.slice(2)
const opts = {}
const pos = []
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { opts[argv[i].slice(2)] = argv[i + 1]; i++ } else pos.push(argv[i])
}
const TEST = !!(opts.base || opts['extra-ca'] || opts['key-file'])

// fd writes are synchronous everywhere (a pipe on macOS is not, for console.log), so nothing is lost at exit
const say = (text) => writeSync(1, text + '\n')
function die(msg, code = 2) { writeSync(2, 'WITNESS_ERROR ' + msg + '\n'); process.exit(code) }

// ------------------------------------------------------------------------------------------
// keys: same places and order as election.py
// ------------------------------------------------------------------------------------------
const KEY_CANDIDATES = {
  anthropic: [['ANTHROPIC_API_KEY'], ['anthropic']],
  openai: [['OPENAI_API_KEY'], ['openai', 'chatgpt']],
  gemini: [['GEMINI_API_KEY', 'GOOGLE_API_KEY'], ['gemini', 'google', 'google_ai', 'googleai', 'aistudio', 'ai_studio']],
  xai: [['XAI_API_KEY'], ['xai', 'grok']],
  mistral: [['MISTRAL_API_KEY'], ['mistral']],
  deepseek: [['DEEPSEEK_API_KEY'], ['deepseek']],
}
function keyPaths(name) {
  const h = homedir()
  return [join(h, `.hs_${name}_key`), join(h, '.hs_keys', name), join(h, '.hs_keys', name + '_key'),
    join(h, '.hs_keys', name + '.key'), join(h, '.hs_keys', name + '_api_key'), join(h, '.hs_keys', `.hs_${name}_key`)]
}
function findKey(prov) {
  if (opts['key-file']) return readFileSync(opts['key-file'], 'utf8').trim()
  const [envs, names] = KEY_CANDIDATES[prov] || [[], []]
  for (const e of envs) { const v = (process.env[e] || '').trim(); if (v.length >= 20) return v }
  for (const n of names) {
    for (const p of keyPaths(n)) {
      try { const v = readFileSync(p, 'utf8').trim(); if (v.length >= 20) return v } catch { /* next */ }
    }
  }
  return null
}

// the requester's own key: made once, kept in ~/.hs_yoriai_witness_key, never printed
function ownerKey() {
  const p = opts['owner-key'] || join(homedir(), '.hs_yoriai_witness_key')
  if (!existsSync(p)) {
    let k
    do { k = randomBytes(32) } while (k.every((b) => b === 0))
    writeFileSync(p + '.tmp', '0x' + k.toString('hex') + '\n', { mode: 0o600 })
    renameSync(p + '.tmp', p)
  }
  try { chmodSync(p, 0o600) } catch { /* not ours to change */ }
  return readFileSync(p, 'utf8').trim()
}
function addressOf(privHex) {
  const ecdh = createECDH('secp256k1')
  ecdh.setPrivateKey(Buffer.from(privHex.replace(/^0x/, ''), 'hex'))
  const pub = ecdh.getPublicKey(null, 'uncompressed').subarray(1)
  return '0x' + W.bytesToHex(W.keccak256(pub).slice(12))
}

// ------------------------------------------------------------------------------------------
// the request, built as election.py builds it
// ------------------------------------------------------------------------------------------
const OPENAI_COMPAT = {
  openai: 'https://api.openai.com/v1', xai: 'https://api.x.ai/v1',
  mistral: 'https://api.mistral.ai/v1', deepseek: 'https://api.deepseek.com',
}
function testBase(url) { return opts.base ? url.replace(/^https:\/\/[^/]+/, opts.base) : url }

export function buildRequest(r, key, withFormat = true) {
  const p = r.provider
  if (p === 'anthropic') {
    return {
      url: testBase('https://api.anthropic.com/v1/messages'),
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'user-agent': UA },
      secret: { 'x-api-key': key },
      body: { model: r.model, max_tokens: r.max_tokens ?? 12000, system: r.system, messages: [{ role: 'user', content: r.user }] },
    }
  }
  if (p === 'gemini') {
    if (!/^models\/[A-Za-z0-9._-]+$/.test(r.model)) die('gemini model must look like models/<id>')
    return {
      url: testBase(`https://generativelanguage.googleapis.com/v1beta/${r.model}:generateContent`),
      headers: { 'content-type': 'application/json', 'user-agent': UA },
      secret: { 'x-goog-api-key': key },
      body: {
        systemInstruction: { parts: [{ text: r.system }] },
        contents: [{ role: 'user', parts: [{ text: r.user }] }],
        generationConfig: { maxOutputTokens: r.max_tokens ?? 16384, responseMimeType: 'application/json' },
      },
    }
  }
  if (OPENAI_COMPAT[p]) {
    const body = { model: r.model, messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.user }] }
    if (withFormat) body.response_format = { type: 'json_object' }
    if (p === 'openai') body.max_completion_tokens = r.max_tokens ?? 25000
    else body.max_tokens = r.max_tokens ?? 8000
    return { url: testBase(OPENAI_COMPAT[p] + '/chat/completions'), headers: { 'content-type': 'application/json', 'user-agent': UA }, secret: { authorization: 'Bearer ' + key }, body }
  }
  die('unknown provider ' + p)
}

// The attestor reads {{name}} in a request body as a template slot. "{{" only ever sits inside a
// JSON string here, so it is written as "{\u007b": the same text once the provider parses it.
export function bodyText(body) {
  let s = JSON.stringify(body)
  while (s.includes('{{')) s = s.replace(/\{\{/g, '{\\u007b')
  return s
}

// ------------------------------------------------------------------------------------------
// attestors
// ------------------------------------------------------------------------------------------
async function officialAttestors() {
  try {
    const r = await fetch(OFFICIAL_LIST, { signal: AbortSignal.timeout(15000) })
    if (!r.ok) return { ok: false, why: 'HTTP ' + r.status, list: [] }
    const js = await r.json()
    return { ok: true, list: (js.data || []).map((a) => String(a.address).toLowerCase()) }
  } catch (e) { return { ok: false, why: String(e && e.message || e).slice(0, 120), list: [] } }
}
function pinnedAttestors() {
  const f = opts.attestors || join(HERE, 'attestors.json')
  try { return JSON.parse(readFileSync(f, 'utf8')).attestors.map((a) => a.address.toLowerCase()) } catch { return [] }
}

// ------------------------------------------------------------------------------------------
// a quiet logger for the attestor client that keeps what TLS was spoken (YW_DEBUG=1 shows the rest)
// ------------------------------------------------------------------------------------------
function makeLogger(seen, bindings = {}) {
  const show = (lvl) => (obj, msg) => {
    if (obj && typeof obj === 'object' && obj.connTlsVersion) { seen.version = obj.connTlsVersion; seen.cipher = obj.cipherSuite }
    const text = (typeof obj === 'string' ? obj : '') + ' ' + (typeof msg === 'string' ? msg : '')
    if (text.includes('defaulting to zk') || seen.version === 'TLS1_2') seen.redaction = 'zk' // TLS 1.2 has no key update
    if (process.env.YW_DEBUG) writeSync(2, JSON.stringify({ lvl, ...bindings, ...(obj && typeof obj === 'object' ? obj : { obj }), msg }) + '\n')
  }
  return {
    level: process.env.YW_DEBUG ? 'debug' : 'info',
    child: (b) => makeLogger(seen, { ...bindings, ...b }),
    trace: show('trace'), debug: show('debug'), info: show('info'), warn: show('warn'), error: show('error'), fatal: show('fatal'),
  }
}

// ------------------------------------------------------------------------------------------
// ask
// ------------------------------------------------------------------------------------------
async function ask(reqFile, outFile) {
  const r = JSON.parse(readFileSync(reqFile, 'utf8'))
  for (const f of ['provider', 'model', 'system', 'user']) if (typeof r[f] !== 'string') die('request.json needs ' + f)
  const key = findKey(r.provider)
  if (!key) die('no API key for ' + r.provider + ' (looked where election.py looks)')
  const owner = ownerKey()
  const attestorUrl = opts.attestor || DEFAULT_ATTESTOR

  if (opts['extra-ca']) (globalThis.TLS_ADDITIONAL_ROOT_CA_LIST ||= []).push(readFileSync(opts['extra-ca'], 'utf8'))
  if (!process.env.LOG_LEVEL) process.env.LOG_LEVEL = 'error'
  const { setCryptoImplementation } = await import('@reclaimprotocol/tls')
  const { webcryptoCrypto } = await import('@reclaimprotocol/tls/webcrypto')
  setCryptoImplementation(webcryptoCrypto)
  const { createClaimOnAttestor } = await import('@reclaimprotocol/attestor-core')

  const tries = []
  let res = null
  let built = null
  // key-update hides the key without zero-knowledge proofs (TLS 1.3); zk is the fallback.
  // OpenAI-style APIs that refuse response_format are asked once more without it, as election.py does.
  let mode = 'key-update'
  let withFormat = true
  const t0 = Date.now()
  let tls = {}
  for (let attempt = 0; attempt < 3; attempt++) {
    built = buildRequest(r, key, withFormat)
    tls = { redaction: mode }
    try {
      res = await createClaimOnAttestor({
        name: 'http',
        params: {
          url: built.url, method: 'POST', body: bodyText(built.body), headers: built.headers,
          responseMatches: [{ type: 'regex', value: W.BODY_REGEX }], responseRedactions: [],
          ...(mode === 'zk' ? { writeRedactionMode: 'zk' } : {}),
        },
        secretParams: { headers: built.secret },
        ownerPrivateKey: owner,
        client: { url: attestorUrl },
        zkEngine: 'stwo',
        maxRetries: 1,
        logger: makeLogger(tls),
      })
    } catch (e) {
      res = { error: { message: String(e && e.message || e) } }
    }
    const msg = res && res.error ? String(res.error.message || res.error).replaceAll(key, '[key]').slice(0, 300) : null
    tries.push({ mode: tls.redaction, tls: tls.version, cipher: tls.cipher, response_format: OPENAI_COMPAT[r.provider] ? withFormat : undefined, ok: !msg, error: msg })
    if (!msg) break
    if (/error 400/i.test(msg) && OPENAI_COMPAT[r.provider] && withFormat) { withFormat = false; continue }
    if (/provider returned error|did not start with "HTTP\/1.1 2/i.test(msg)) break // the provider answered; asking again would cost a call
    if (mode === 'key-update') { mode = 'zk'; continue }
    break
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10
  if (!res || res.error || !res.claim) {
    say(JSON.stringify({ witness: 'failed', provider: r.provider, model: r.model, tries, seconds }))
    die('no witness: ' + (tries.at(-1) || {}).error, 3)
  }

  const record = {
    witness: W.WITNESS_VERSION,
    provider: r.provider,
    attestor: attestorUrl,
    claim: {
      provider: res.claim.provider, parameters: res.claim.parameters, owner: res.claim.owner,
      timestampS: res.claim.timestampS, context: res.claim.context, identifier: res.claim.identifier, epoch: res.claim.epoch,
    },
    signature: '0x' + Buffer.from(res.signatures.claimSignature).toString('hex'),
    signer: String(res.signatures.attestorAddress || '').toLowerCase(),
  }
  if (record.claim.parameters.includes(key) || record.claim.context.includes(key)) die('the API key appears in the claim; not writing it', 4)
  mkdirSync(dirname(outFile) || '.', { recursive: true })
  writeFileSync(outFile + '.tmp', JSON.stringify(record, null, 1) + '\n')
  renameSync(outFile + '.tmp', outFile)
  return report(record, r, { tries, seconds })
}

// ------------------------------------------------------------------------------------------
// check and report
// ------------------------------------------------------------------------------------------
async function report(record, r, extra = {}) {
  const pinned = pinnedAttestors()
  const official = TEST ? { ok: false, why: 'test run', list: [] } : await officialAttestors()
  const allowed = [...new Set([...pinned, ...official.list, ...(TEST ? [record.signer] : [])])]
  const endpoints = opts.base ? Object.fromEntries(Object.entries(W.PROVIDER_URLS).map(([k, v]) => [k, testBase(v)])) : null
  const expect = r ? { provider: r.provider, model: r.model, system: r.system, user: r.user } : null
  const res = W.checkWitness(record, { attestors: allowed, expect, endpoints })
  const ok = res.checks.every((c) => c[1])
  const summary = {
    witness: ok ? 'ok' : 'failed',
    provider: record.provider,
    requested_model: res.request && res.request.model,
    reported_model: res.reply && res.reply.model,
    reply_id: res.reply && res.reply.id,
    text: res.reply && res.reply.text,
    signer: res.signer,
    signer_pinned: pinned.includes(res.signer),
    signer_in_official_list: official.ok ? official.list.includes(res.signer) : null,
    official_list: official.ok ? 'fetched' : 'not fetched: ' + official.why,
    time_utc: new Date(record.claim.timestampS * 1000).toISOString(),
    checks: res.checks,
    ...extra,
    max_rss_mb: Math.round(process.resourceUsage().maxRSS / 1024),
  }
  say(JSON.stringify(summary))
  if (!ok) process.exitCode = 5
  return summary
}

const cmd = pos[0]
if (cmd === 'ask') {
  if (pos.length < 3) die('usage: ask <request.json> <out.json>')
  await ask(pos[1], pos[2])
} else if (cmd === 'check') {
  if (pos.length < 2) die('usage: check <witness.json> [<request.json>]')
  const rec = JSON.parse(readFileSync(pos[1], 'utf8'))
  const r = pos[2] ? JSON.parse(readFileSync(pos[2], 'utf8')) : null
  await report(rec, r)
} else if (cmd === 'owner') {
  say(addressOf(ownerKey()))
} else {
  die('usage: ask | check | owner')
}
// the attestor client keeps sockets open; the work is done, so leave now
process.exit(process.exitCode ?? 0)
