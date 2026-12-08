#!/usr/bin/env node
// YORIAI service witness caller (yoriai-witness-v1, WITNESS.md section 12).
//
// Calls the measurement service itself, through an attestor that sits in the TLS connection: a JSON-RPC tools/call to
// POST https://yoriai-ai.com/mcp. The attestor signs the request and the service's whole answer, so the record shows
// what yoriai-ai.com answered to that exact request, a refusal included, and after which Bitcoin block. Nothing is
// hidden from the attestor: there is no key to hide, and it reads the votes. Send only votes that may be read.
//
//   node yoriai_service_witness.mjs call <tool> <arguments.json> <out.json>   call once, write the record, check it
//   node yoriai_service_witness.mjs check <record.json>                       check a record again, here in JavaScript
//
// tool: measure_effective_voters (read-only) or measure_with_receipt (writes one entry to the public log, so it is asked
// once and never again after a failure). arguments.json: the tool's arguments, as one JSON object.
// options: --attestor <wss url>   default: Reclaim's public attestor
//          --js <dir>             the folder of witness.js and measure.js (default: ../js beside this file, else
//                                 ~/yoriai_public/js)
//          --no-time              do not name the newest Bitcoin block in the claim (WITNESS.md, section 11)
//          --attestors <file>     the pinned attestors (default: attestors.json beside this file)
// test only (never for real records): --base <https url> --extra-ca <pem> --owner-key <file> --after-block <height>:<hash>
//
// The requester's key is the one yoriai_witness.mjs uses: ~/.hs_yoriai_witness_key, made once if it is missing and
// never printed. The check reads the official list of Reclaim's attestors too, as yoriai_witness.mjs does, and prints
// whether the signer is pinned. Python checks the same record: python3 python/yoriai_witness.py service <record.json>.

import { readFileSync, writeFileSync, writeSync, existsSync, mkdirSync, renameSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ATTESTOR = 'wss://attestor.reclaimprotocol.org/ws'
const UA = 'yoriai-witness/1 (+https://yoriai-ai.com)'
const OFFICIAL_LIST = 'https://api.reclaimprotocol.org/api/attestors'
const EXPLORERS = ['https://mempool.space/api', 'https://blockstream.info/api']
const FLAGS = new Set(['no-time'])

// ------------------------------------------------------------------------------------------
// arguments
// ------------------------------------------------------------------------------------------
const argv = process.argv.slice(2)
const opts = {}
const pos = []
for (let i = 0; i < argv.length; i++) {
  if (FLAGS.has(argv[i].slice(2))) opts[argv[i].slice(2)] = true
  else if (argv[i].startsWith('--')) { opts[argv[i].slice(2)] = argv[i + 1]; i++ } else pos.push(argv[i])
}
const TEST = !!(opts.base || opts['extra-ca'])

// fd writes are synchronous everywhere (a pipe on macOS is not, for console.log), so nothing is lost at exit
const say = (text) => writeSync(1, text + '\n')
function die(msg, code = 2) {
  writeSync(2, 'SERVICE_WITNESS_ERROR ' + msg + '\n')
  process.exit(code)
}
const tilde = (p) => resolve(String(p).replace(/^~(?=$|\/)/, homedir()))

// ------------------------------------------------------------------------------------------
// the checkers: js/witness.js and js/measure.js of the public repository, with the service witness of section 12
// ------------------------------------------------------------------------------------------
const JS = opts.js ? tilde(opts.js) : (existsSync(join(HERE, '..', 'js', 'witness.js')) ? join(HERE, '..', 'js') : join(homedir(), 'yoriai_public', 'js'))
for (const f of ['witness.js', 'measure.js']) if (!existsSync(join(JS, f))) die('no ' + f + ' in ' + JS + ' (give the folder with --js)')
const W = await import(join(JS, 'witness.js'))
const M = await import(join(JS, 'measure.js'))
const { attestationFor, captureFrames, itaFor } = await import(join(HERE, 'claim_attestation.mjs'))
if (typeof W.checkServiceWitness !== 'function') die(join(JS, 'witness.js') + ' has no checkServiceWitness (WITNESS.md, section 12): update the repository')
if (typeof M.measure !== 'function') die(join(JS, 'measure.js') + ' has no measure')
const ENDPOINT = opts.base ? String(opts.base).replace(/\/+$/, '') + '/mcp' : W.SERVICE_URL

// ------------------------------------------------------------------------------------------
// the requester's own key: the same file as yoriai_witness.mjs, made once, never printed
// ------------------------------------------------------------------------------------------
function ownerKey() {
  const p = opts['owner-key'] ? tilde(opts['owner-key']) : join(homedir(), '.hs_yoriai_witness_key')
  if (!existsSync(p)) {
    let k
    do { k = randomBytes(32) } while (k.every((b) => b === 0))
    writeFileSync(p + '.tmp', '0x' + k.toString('hex') + '\n', { mode: 0o600 })
    renameSync(p + '.tmp', p)
  }
  try { chmodSync(p, 0o600) } catch { /* not ours to change */ }
  return readFileSync(p, 'utf8').trim()
}

// The attestor reads {{name}} in a request body as a template slot. "{{" only ever sits inside a
// JSON string here, so it is written as "{{": the same text once the service parses it.
function bodyText(body) {
  let s = JSON.stringify(body)
  while (s.includes('{{')) s = s.replace(/\{\{/g, '{\\u007b')
  return s
}

// ------------------------------------------------------------------------------------------
// the newest Bitcoin block (WITNESS.md, section 11), read as yoriai_witness.mjs reads it
// ------------------------------------------------------------------------------------------
async function tipBlock() {
  if (opts['after-block']) {
    if (!TEST) die('--after-block is for tests only')
    const [h, x] = String(opts['after-block']).split(':')
    return { height: Number(h), hash: x }
  }
  if (TEST) return null
  for (const base of EXPLORERS) {
    try {
      const r = await fetch(base + '/blocks/tip/hash', { signal: AbortSignal.timeout(8000) })
      if (!r.ok) continue
      const hash = (await r.text()).trim()
      if (!/^[0-9a-f]{64}$/.test(hash)) continue
      const b = await fetch(base + '/block/' + hash, { signal: AbortSignal.timeout(8000) })
      if (!b.ok) continue
      const js = await b.json()
      if (js && js.id === hash && Number.isSafeInteger(js.height) && js.height >= 0) return { height: js.height, hash }
    } catch { /* the next explorer */ }
  }
  return null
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
  const f = opts.attestors ? tilde(opts.attestors) : join(HERE, 'attestors.json')
  try { return JSON.parse(readFileSync(f, 'utf8')).attestors.map((a) => a.address.toLowerCase()) } catch { return [] }
}
// The enclaves of the attestors file (WITNESS.md, section 13), each with its root certificate read from the
// file it names, next to the attestors file. The checker refuses a root that is not the one root_sha256 names.
function listedEnclaves() {
  const f = opts.attestors ? tilde(opts.attestors) : join(HERE, 'attestors.json')
  try {
    return (JSON.parse(readFileSync(f, 'utf8')).enclaves || []).map((e) => ({
      ...e,
      root_pem: readFileSync(join(dirname(f), e.root), 'utf8'),
      ...(e.ita && typeof e.ita === 'object' ? { ita: { ...e.ita, root_pem: readFileSync(join(dirname(f), e.ita.root), 'utf8') } } : {})
    }))
  } catch { return [] }
}

// a quiet logger for the attestor client that keeps what TLS was spoken (YW_DEBUG=1 shows the rest)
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
// call
// ------------------------------------------------------------------------------------------
async function call(tool, argsFile, outFile) {
  if (!W.SERVICE_TOOLS.includes(tool)) die('the tool is ' + W.SERVICE_TOOLS.join(' or ') + ', not ' + tool)
  let args = null
  try { args = JSON.parse(readFileSync(argsFile, 'utf8')) } catch (e) { die('cannot read ' + argsFile + ' as JSON: ' + String(e && e.message || e).slice(0, 120)) }
  if (!args || typeof args !== 'object' || Array.isArray(args)) die(argsFile + ' must hold one JSON object: the arguments of ' + tool)
  const owner = ownerKey()
  const attestorUrl = opts.attestor || DEFAULT_ATTESTOR

  if (opts['extra-ca']) (globalThis.TLS_ADDITIONAL_ROOT_CA_LIST ||= []).push(readFileSync(tilde(opts['extra-ca']), 'utf8'))
  if (!process.env.LOG_LEVEL) process.env.LOG_LEVEL = 'error'
  const { setCryptoImplementation } = await import('@reclaimprotocol/tls')
  const { webcryptoCrypto } = await import('@reclaimprotocol/tls/webcrypto')
  setCryptoImplementation(webcryptoCrypto)
  const frames = captureFrames() // before the client loads: it keeps the attestation the client drops
  const { createClaimOnAttestor } = await import('@reclaimprotocol/attestor-core')

  const block = opts['no-time'] ? null : await tipBlock()
  const body = { jsonrpc: '2.0', id: 'yw-' + Date.now(), method: 'tools/call', params: { name: tool, arguments: args } }
  const headers = { 'content-type': 'application/json', accept: 'application/json', 'user-agent': UA }
  const once = tool === 'measure_with_receipt' // a second try could write a second log entry
  const tries = []
  let res = null
  let mode = 'key-update' // nothing is hidden, so key-update and zk differ only in how the attestor gets the bytes
  let tls = {}
  const t0 = Date.now()
  for (let attempt = 0; attempt < 2; attempt++) {
    frames.clear()
    tls = { redaction: mode }
    try {
      res = await createClaimOnAttestor({
        name: 'http',
        params: {
          url: ENDPOINT, method: 'POST', body: bodyText(body), headers,
          responseMatches: [{ type: 'regex', value: W.BODY_REGEX }], responseRedactions: [],
          ...(mode === 'zk' ? { writeRedactionMode: 'zk' } : {}),
        },
        secretParams: { headers: {} },
        ...(block ? { context: { yoriai: { after_block: block } } } : {}),
        ownerPrivateKey: owner,
        client: { url: attestorUrl },
        zkEngine: 'stwo',
        maxRetries: 1,
        logger: makeLogger(tls),
      })
    } catch (e) {
      res = { error: { message: String(e && e.message || e) } }
    }
    const msg = res && res.error ? String(res.error.message || res.error).slice(0, 300) : null
    tries.push({ mode: tls.redaction, tls: tls.version, cipher: tls.cipher, ok: !msg, error: msg })
    if (!msg) break
    if (once) break
    if (/provider returned error|did not start with "HTTP\/1.1 2/i.test(msg)) break // the service answered with an HTTP error
    if (mode === 'key-update') { mode = 'zk'; continue }
    break
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10
  if (!res || res.error || !res.claim) {
    say(JSON.stringify({ service_witness: 'failed', tool, tries, seconds }))
    die('no witness: ' + (tries.at(-1) || {}).error, 3)
  }

  const record = {
    witness: W.WITNESS_VERSION,
    provider: W.SERVICE_PROVIDER,
    attestor: attestorUrl,
    claim: {
      provider: res.claim.provider, parameters: res.claim.parameters, owner: res.claim.owner,
      timestampS: res.claim.timestampS, context: res.claim.context, identifier: res.claim.identifier, epoch: res.claim.epoch,
    },
    signature: '0x' + Buffer.from(res.signatures.claimSignature).toString('hex'),
    signer: String(res.signatures.attestorAddress || '').toLowerCase(),
  }
  const attestation = attestationFor(frames.frames, record.signer) // an attestor in an enclave sends one (section 13)
  if (attestation) {
    const ita = await itaFor(attestorUrl, record.signer) // and, on Intel TDX, Intel's token about the same boot
    if (ita) attestation.ita = ita
    record.attestation = attestation
  }
  mkdirSync(dirname(resolve(outFile)), { recursive: true })
  writeFileSync(outFile + '.tmp', JSON.stringify(record, null, 1) + '\n')
  renameSync(outFile + '.tmp', outFile)
  const kept = W.afterBlockOf(record)
  const time = block
    ? (kept && kept.height === block.height && kept.hash === block.hash ? 'signed after Bitcoin block ' + block.height : 'the attestor did not keep the block in the signed context')
    : (opts['no-time'] ? 'no block named (--no-time)' : 'no explorer answered, so the record names no block')
  return report(record, { tries, seconds, time })
}

// ------------------------------------------------------------------------------------------
// check and report
// ------------------------------------------------------------------------------------------
async function report(record, extra = {}) {
  const pinned = pinnedAttestors()
  const official = TEST ? { ok: false, why: 'test run', list: [] } : await officialAttestors()
  const allowed = [...new Set([...pinned, ...official.list])]
  const res = W.checkServiceWitness(record, { attestors: allowed, endpoint: ENDPOINT, measure: M.measure, enclaves: listedEnclaves() })
  const ok = res.checks.every((c) => c[1])
  const ts = record && record.claim && record.claim.timestampS
  const summary = {
    service_witness: ok ? 'ok' : 'failed',
    tool: res.call ? res.call.tool : null,
    finding: res.finding,
    signer: res.signer,
    signer_pinned: pinned.includes(res.signer),
    signer_attested: record.attestation === undefined ? null : !!(res.checks.find((c) => c[0] === 'enclave attestation') || [])[1],
    signer_in_official_list: official.ok ? official.list.includes(res.signer) : null,
    official_list: official.ok ? 'fetched' : 'not fetched: ' + official.why,
    time_utc: Number.isSafeInteger(ts) ? new Date(ts * 1000).toISOString() : null,
    after_block: res.afterBlock ?? null,
    checks: res.checks,
    ...extra,
  }
  say(JSON.stringify(summary))
  say(ok ? 'SERVICE_WITNESS_OK ' + (res.finding || 'every check passes') : 'SERVICE_WITNESS_FAILED ' + res.checks.filter((c) => !c[1]).map((c) => c[0]).join(', '))
  if (!ok) process.exitCode = 5
  return summary
}

const cmd = pos[0]
if (cmd === 'call') {
  if (pos.length !== 4) die('usage: call <tool> <arguments.json> <out.json>')
  await call(pos[1], pos[2], pos[3])
} else if (cmd === 'check') {
  if (pos.length !== 2) die('usage: check <record.json>')
  let rec = null
  try { rec = JSON.parse(readFileSync(pos[1], 'utf8')) } catch (e) { die('cannot read ' + pos[1] + ' as JSON: ' + String(e && e.message || e).slice(0, 120)) }
  await report(rec)
} else {
  die('usage: call <tool> <arguments.json> <out.json> | check <record.json>')
}
// the attestor client keeps sockets open; the work is done, so leave now
process.exit(process.exitCode ?? 0)
