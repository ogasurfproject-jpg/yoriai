#!/usr/bin/env node
// YORIAI lab: the TEE attestor fork, end to end, outside Google's hardware.
//
//   node lab/tee-attestor/run_lab.mjs --fork <fork checkout> --pki <dir from make_test_pki.sh> --out <report.json>
//
// Questions it answers:
//   1. Does the fork's attestor (attestor-core 5.0.5 with the TEE parts) work with the client YORIAI's
//      witness uses (attestor-core 5.2.0)?
//   2. When the attestor holds an attestation, does its answer to a claim carry it, so a client can
//      read it from the raw answer (wire.mjs)?
//   3. Does the checker (cs_token.mjs) accept that claim, refuse a claim from an attestor with no
//      attestation, refuse the token when it is moved to another signer, and refuse every bad token
//      below?
//   4. Does the Python checker (cs_token.py, standard library only) give the same answer as the JS one
//      on every token here, error for error?
//   5. Is confidential_space_root.crt the pinned certificate, and (on GitHub's runners, or with
//      --fetch-root) does Google's PKI endpoint serve the same root to this machine?
//   6. Is intel_trust_authority_root.crt the pinned certificate, and (same switch) does Intel Trust
//      Authority serve the same root here? A fetch that does not get through is printed and is not a
//      failure of the lab; a root that differs is.
//
// How: two attestors from the fork run here with throwaway keys. A gets mock_attestation.mjs in place
// of the Confidential Space launcher, so it holds a token the lab made from a throwaway chain naming
// A's address. B gets nothing, so it holds no token. One claim about https://example.com/ goes through
// each. The lab's chain stands in for Google's: this run says nothing about Google's root, the real
// token's fields, or the hardware. BGP checks are off here so the run does not depend on a feed.
//
// Prints LAB_TEE_ATTESTOR_OK and exits 0 only when every expectation holds.
//
//   --checker-only   skip the attestors (questions 3 to 5 only)
//   --fuzz N         also ask both checkers N tokens changed at random (fuzz.mjs; 2000 on GitHub's
//                    runners, 0 elsewhere unless given); YORIAI_LAB_SEED repeats a run's cases
//   --fetch-root     fetch Google's root even off GitHub (on by default when GITHUB_ACTIONS is true)
//   --no-fetch-root  never fetch

import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes, sign as rsaSign, X509Certificate } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { fetchRoot, PINNED_DER_SHA1, PINNED_DER_SHA256, PINNED_SUBJECT_CN, readPinnedRoot } from './cs_root.mjs'
import { fetchItaRoot, PINNED_ITA_DER_SHA256, PINNED_ITA_SUBJECT_CN, readPinnedItaRoot } from './ita_root.mjs'
import { checkClaimAttestation, ISSUER, parseCertDer, RECLAIM_AUDIENCE } from './cs_token.mjs'
import { makeFuzzCases } from './fuzz.mjs'
import { claimAnswers } from './wire.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

function arg (name) {
  const i = process.argv.indexOf('--' + name)
  if (i < 0 || !process.argv[i + 1]) throw new Error('missing --' + name)
  return process.argv[i + 1]
}
const optArg = (name, otherwise) => (process.argv.includes('--' + name) ? arg(name) : otherwise)

const FORK = resolve(arg('fork'))
const PKI = resolve(arg('pki'))
const OUT = resolve(arg('out'))
// One clock for every check, so the Python checker can be asked the same question.
const NOW = new Date()
const report = { lab: 'yoriai-tee-attestor-lab-2', time: NOW.toISOString(), node: process.version, checks: [] }
let failed = 0

function expect (name, pass, detail) {
  report.checks.push({ name, pass: Boolean(pass), detail })
  if (!pass) failed++
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail)))
}

// ---------- tokens from the throwaway chain ----------

const pem = (f) => readFileSync(join(PKI, f), 'utf8')
const der64 = (f) => new X509Certificate(pem(f)).raw.toString('base64')
const ROOT = pem('root.pem')
const DIGEST = 'sha256:' + randomBytes(32).toString('hex')
const OTHER_DIGEST = 'sha256:' + randomBytes(32).toString('hex')

// x5cRaw puts strings into the header as they are; payloadText signs text that need not be JSON.
function mint ({ payload, payloadText, key = 'leaf.key', x5c = ['leaf.pem', 'int.pem', 'root.pem'], x5cRaw, alg = 'RS256' }) {
  const header = { alg, typ: 'JWT', kid: 'yoriai-lab', x5c: x5cRaw || x5c.map(der64) }
  const h = Buffer.from(JSON.stringify(header)).toString('base64url')
  const p = Buffer.from(payloadText !== undefined ? payloadText : JSON.stringify(payload)).toString('base64url')
  const sig = alg === 'none' ? Buffer.alloc(0) : rsaSign('sha256', Buffer.from(h + '.' + p), pem(key))
  return h + '.' + p + '.' + sig.toString('base64url')
}

// Every question put to the JS checker is kept, with its answer, for the Python checker.
const vectors = { lab: 'yoriai-tee-attestor-vectors-1', now_ms: NOW.getTime(), root_pem: '', image_digests: [], cases: [] }

function judge (name, { report: rep, address, rootPem = ROOT, imageDigests = [DIGEST], nowMs }) {
  const now = nowMs === undefined ? NOW : new Date(nowMs)
  const v = checkClaimAttestation({ report: rep, attestorAddress: address, rootPem, imageDigests, now })
  const c = {
    name,
    report_b64: rep === undefined || rep === null ? null : Buffer.from(rep).toString('base64'),
    attestor_address: address === undefined ? null : address,
    js: { ok: v.ok, errors: v.errors }
  }
  if (rootPem !== ROOT) c.root_pem = rootPem
  if (nowMs !== undefined) c.now_ms = nowMs
  if (imageDigests.length !== 1 || imageDigests[0] !== DIGEST) c.image_digests = imageDigests
  vectors.cases.push(c)
  return v
}

function claims (address, over = {}) {
  const now = Math.floor(NOW.getTime() / 1000)
  return {
    iss: ISSUER,
    aud: RECLAIM_AUDIENCE,
    iat: now,
    nbf: now,
    exp: now + 3600,
    eat_nonce: ['attestor_public_key:' + address, 'attestor_cert_hash:' + 'ab'.repeat(32)],
    hwmodel: 'GCP_AMD_SEV',
    swname: 'CONFIDENTIAL_SPACE',
    swversion: ['yoriai-lab'],
    dbgstat: 'disabled-since-boot',
    secboot: true,
    submods: {
      container: { image_reference: 'lab/attestor-core@' + DIGEST, image_digest: DIGEST, restart_policy: 'Never' },
      confidential_space: { support_attributes: ['LATEST', 'STABLE', 'USABLE'] }
    },
    ...over
  }
}

// ---------- the two attestors ----------

const { Wallet } = await import('ethers')
const keyA = Wallet.createRandom()
const keyB = Wallet.createRandom()
const tokenA = mint({ payload: claims(keyA.address) })
const tokenFile = join(tmpdir(), 'yoriai-lab-token-' + process.pid)
writeFileSync(tokenFile, tokenA)

const servers = []
function startAttestor (name, port, key, withToken) {
  const args = ['--experimental-strip-types', '--experimental-test-module-mocks']
  if (withToken) args.push('--import', pathToFileURL(join(HERE, 'mock_attestation.mjs')).href)
  args.push('src/scripts/start-server.ts')
  const env = {
    ...process.env,
    PRIVATE_KEY: key.privateKey,
    PORT: String(port),
    DISABLE_BGP_CHECKS: '1',
    LOG_LEVEL: 'warn',
    YORIAI_LAB_FORK_DIR: FORK,
    YORIAI_LAB_TOKEN_FILE: tokenFile
  }
  delete env.ENCLAVE_MODE
  const child = spawn(process.execPath, args, { cwd: FORK, env, stdio: ['ignore', 'pipe', 'pipe'] })
  const s = { name, port, child, log: '' }
  const keep = (d) => { s.log = (s.log + d.toString()).slice(-6000) }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  servers.push(s)
  return s
}

async function waitForAddress (s, want, seconds = 180) {
  const until = Date.now() + seconds * 1000
  while (Date.now() < until) {
    if (s.child.exitCode !== null) return { error: 'exited ' + s.child.exitCode }
    try {
      const r = await fetch(`http://127.0.0.1:${s.port}/address`)
      if (r.ok) {
        const j = await r.json()
        return { address: j.address, match: String(j.address).toLowerCase() === want.toLowerCase() }
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 1000))
  }
  return { error: 'no answer on /address in ' + seconds + ' s' }
}

// ---------- the client YORIAI's witness uses ----------

let frames = []
let createClaimOnAttestor = null

async function setupClient () {
  const Native = globalThis.WebSocket
  globalThis.WebSocket = class extends Native {
    constructor (...a) {
      super(...a)
      this.addEventListener('message', (ev) => {
        const d = ev.data
        if (d instanceof ArrayBuffer) frames.push(Buffer.from(new Uint8Array(d)))
        else if (ArrayBuffer.isView(d)) frames.push(Buffer.from(d.buffer, d.byteOffset, d.byteLength))
        else if (typeof d === 'string') frames.push(Buffer.from(d, 'utf8'))
        else if (d && typeof d.arrayBuffer === 'function') d.arrayBuffer().then((ab) => frames.push(Buffer.from(new Uint8Array(ab))))
      })
    }
  }
  const { setCryptoImplementation } = await import('@reclaimprotocol/tls')
  const { webcryptoCrypto } = await import('@reclaimprotocol/tls/webcrypto')
  setCryptoImplementation(webcryptoCrypto)
  createClaimOnAttestor = (await import('@reclaimprotocol/attestor-core')).createClaimOnAttestor
  report.client = JSON.parse(readFileSync(join(HERE, 'node_modules/@reclaimprotocol/attestor-core/package.json'), 'utf8')).version
}

async function claimThrough (s) {
  frames = []
  const res = await Promise.race([
    createClaimOnAttestor({
      name: 'http',
      params: {
        url: 'https://example.com/',
        method: 'GET',
        body: '',
        headers: { accept: 'text/html' },
        responseMatches: [{ type: 'contains', value: 'Example Domain' }],
        responseRedactions: []
      },
      secretParams: { headers: {} },
      context: { yoriai_lab: 'tee-attestor-1' },
      ownerPrivateKey: '0x' + randomBytes(32).toString('hex'),
      client: { url: `ws://127.0.0.1:${s.port}/ws` },
      zkEngine: 'stwo'
    }),
    new Promise((_r, reject) => setTimeout(() => reject(new Error('no claim answer in 240 s')), 240000))
  ])
  await new Promise((r) => setTimeout(r, 500))
  const answers = frames.flatMap((f) => claimAnswers(f))
  return { res, answers }
}

let code = 1
const CHECKER_ONLY = process.argv.includes('--checker-only')
try {
  report.fork_commit = readFileSync(join(HERE, 'FORK_COMMIT'), 'utf8').trim()

  // A real answer from Reclaim's public attestor (port 443, 2026-12-08 01:46 JST, YORIAI's probe):
  // signed, and no attestation in it.
  const pub = Buffer.from(readFileSync(join(HERE, 'fixtures/reclaim_public_443_claim_answer.b64'), 'utf8').trim(), 'base64')
  const pa = claimAnswers(pub)
  expect('fixture: the public attestor\'s answer reads as one claim answer', pa.length === 1, pa.length)
  expect('fixture: it is signed by 0x2448…9072', pa[0] && pa[0].attestorAddress === '0x244897572368eadf65bfbc5aec98d8e5443a9072', pa[0] && pa[0].attestorAddress)
  expect('fixture: it carries no attestation', pa[0] && !pa[0].hasAttestation)
  vectors.root_pem = ROOT
  vectors.image_digests = [DIGEST]
  const pv = judge('the public attestor\'s answer', { report: pa[0] && pa[0].report, address: pa[0] && pa[0].attestorAddress })
  expect('fixture: the checker refuses it as unattested', !pv.ok && pv.errors.includes('no_attestation'), pv.errors)

  if (!CHECKER_ONLY) await setupClient()
  const A = CHECKER_ONLY ? null : startAttestor('A (holds the lab token)', 8011, keyA, true)
  const B = CHECKER_ONLY ? null : startAttestor('B (holds no token)', 8012, keyB, false)
  const upA = CHECKER_ONLY ? {} : await waitForAddress(A, keyA.address)
  const upB = CHECKER_ONLY ? {} : await waitForAddress(B, keyB.address)
  if (!CHECKER_ONLY) {
    expect('attestor A is up and serves its own address', upA.match, upA)
    expect('attestor B is up and serves its own address', upB.match, upB)
  }

  if (upA.match) {
    let r
    try {
      r = await claimThrough(A)
    } catch (e) {
      r = { error: String(e && e.message ? e.message : e) }
    }
    expect('client 5.2.0 makes a claim through A without error', r.res && !r.res.error, r.error || (r.res && r.res.error && String(r.res.error.message || r.res.error)))
    if (r.answers) {
      const a = r.answers[0]
      expect('A answers with exactly one claim answer', r.answers.length === 1, r.answers.length)
      expect('A signs as its own address', a && a.attestorAddress && a.attestorAddress.toLowerCase() === keyA.address.toLowerCase(), a && a.attestorAddress)
      expect('A attaches signatures.claimAttestation of type gcp', a && a.hasAttestation && a.attestationType === 'gcp', a && a.attestationType)
      expect('the attached report is the token A was given, byte for byte', a && a.report && a.report.toString('utf8') === tokenA)
      const v = a && judge('A\'s claim', { report: a.report, address: a.attestorAddress })
      expect('the checker accepts A\'s claim', v && v.ok, v && v.errors)
      const moved = a && judge('A\'s token for another signer', { report: a.report, address: keyB.address })
      expect('the checker refuses A\'s token for another signer', moved && !moved.ok && moved.errors.includes('nonce_does_not_name_the_signer'), moved && moved.errors)
    }
  }

  if (upB.match) {
    let r
    try {
      r = await claimThrough(B)
    } catch (e) {
      r = { error: String(e && e.message ? e.message : e) }
    }
    expect('client 5.2.0 makes a claim through B without error', r.res && !r.res.error, r.error || (r.res && r.res.error && String(r.res.error.message || r.res.error)))
    if (r.answers) {
      const b = r.answers[0]
      expect('B attaches no attestation', b && !b.hasAttestation)
      const v = judge('B\'s claim', { report: b && b.report, address: b && b.attestorAddress })
      expect('the checker refuses B\'s claim as unattested', !v.ok && v.errors.includes('no_attestation'), v.errors)
    }
  }

  // ---------- the checker on tokens that must pass or fail ----------
  const addr = keyA.address
  const now = Math.floor(NOW.getTime() / 1000)
  const good = mint({ payload: claims(addr) })
  const b64der = (f) => new X509Certificate(pem(f)).raw
  const twentyYears = NOW.getTime() + 20 * 365 * 86400 * 1000
  const has = (f) => existsSync(join(PKI, f))
  const cases = [
    ['a good token', good, null],
    ['nonce names another address', mint({ payload: claims(keyB.address) }), ['nonce_does_not_name_the_signer']],
    ['the nonce in upper case', mint({ payload: claims(addr, { eat_nonce: [('attestor_public_key:' + addr).toUpperCase()] }) }), null],
    ['eat_nonce as one string', mint({ payload: claims(addr, { eat_nonce: 'attestor_public_key:' + addr }) }), null],
    ['aud as a list', mint({ payload: claims(addr, { aud: ['https://example.com', RECLAIM_AUDIENCE] }) }), null],
    ['Intel TDX', mint({ payload: claims(addr, { hwmodel: 'GCP_INTEL_TDX' }) }), null],
    ['the chain stops at the intermediate', mint({ payload: claims(addr), x5c: ['leaf.pem', 'int.pem'] }), null],
    ['debugging on', mint({ payload: claims(addr, { dbgstat: 'enabled' }) }), ['debugging_not_disabled']],
    ['not the STABLE production image', mint({ payload: claims(addr, { submods: { container: { image_digest: DIGEST }, confidential_space: { support_attributes: [] } } }) }), ['not_the_stable_production_image']],
    ['support attributes missing', mint({ payload: claims(addr, { submods: { container: { image_digest: DIGEST } } }) }), ['not_the_stable_production_image']],
    ['submods is a string', mint({ payload: claims(addr, { submods: 'x' }) }), ['not_the_stable_production_image', 'image_not_allowed']],
    ['image not allowed', mint({ payload: claims(addr, { submods: { container: { image_digest: OTHER_DIGEST }, confidential_space: { support_attributes: ['STABLE'] } } }) }), ['image_not_allowed']],
    ['not Confidential Space', mint({ payload: claims(addr, { swname: 'GCE' }) }), ['not_confidential_space']],
    ['swname as a list', mint({ payload: claims(addr, { swname: ['CONFIDENTIAL_SPACE'] }) }), ['not_confidential_space']],
    ['unknown hardware', mint({ payload: claims(addr, { hwmodel: 'NONE' }) }), ['unknown_hardware']],
    ['wrong audience', mint({ payload: claims(addr, { aud: 'https://example.com' }) }), ['wrong_audience']],
    ['wrong issuer', mint({ payload: claims(addr, { iss: 'https://example.com' }) }), ['wrong_issuer']],
    ['expired', mint({ payload: claims(addr, { iat: now - 10800, nbf: now - 10800, exp: now - 7200 }) }), ['expired']],
    ['not yet valid', mint({ payload: claims(addr, { nbf: now + 7200 }) }), ['not_yet_valid']],
    ['issued in the future', mint({ payload: claims(addr, { iat: now + 7200 }) }), ['issued_in_the_future']],
    ['no exp', mint({ payload: claims(addr, { exp: undefined }) }), ['no_exp']],
    ['exp is true', mint({ payload: claims(addr, { exp: true }) }), ['no_exp']],
    ['NaN in the payload', mint({ payloadText: '{"exp": NaN}' }), ['undecodable']],
    ['the payload is a JSON array', mint({ payloadText: '[1]' }), ['undecodable']],
    ['two parts only', good.split('.').slice(0, 2).join('.'), ['undecodable']],
    ['no x5c', mint({ payload: claims(addr), x5cRaw: [] }), ['no_x5c']],
    ['an x5c entry is not base64', mint({ payload: claims(addr), x5cRaw: ['@@@'] }), ['x5c_unparsable']],
    ['bytes after a certificate', mint({ payload: claims(addr), x5cRaw: [Buffer.concat([b64der('leaf.pem'), Buffer.from([0])]).toString('base64'), der64('int.pem'), der64('root.pem')] }), ['x5c_unparsable']],
    ['signed by an outsider chain', mint({ payload: claims(addr), key: 'oleaf.key', x5c: ['oleaf.pem', 'oroot.pem'] }), ['untrusted_root']],
    ['intermediate left out', mint({ payload: claims(addr), x5c: ['leaf.pem', 'root.pem'] }), ['chain_broken_at_0']],
    ['signed by a CA certificate', mint({ payload: claims(addr), key: 'int.key', x5c: ['int.pem', 'root.pem'] }), ['leaf_is_a_ca']],
    ['signed with a key the leaf does not hold', mint({ payload: claims(addr), key: 'int.key' }), ['bad_signature']],
    ['alg none', mint({ payload: claims(addr), alg: 'none' }), ['alg_not_rs256']],
    ['payload changed after signing', (() => {
      const [h, , s] = good.split('.')
      const p = Buffer.from(JSON.stringify(claims(addr, { dbgstat: 'disabled-since-boot', swversion: ['changed'] }))).toString('base64url')
      return h + '.' + p + '.' + s
    })(), ['bad_signature']],
    ['no token at all', '', ['no_attestation']]
  ]
  if (has('sha1leaf.pem')) cases.push(['a signer certified with SHA-1', mint({ payload: claims(addr), key: 'sha1leaf.key', x5c: ['sha1leaf.pem', 'int.pem', 'root.pem'] }), ['chain_broken_at_0', 'signature_algorithm_not_allowed']])
  if (has('smallleaf.pem')) cases.push(['a 1024-bit signer', mint({ payload: claims(addr), key: 'smallleaf.key', x5c: ['smallleaf.pem', 'int.pem', 'root.pem'] }), ['key_not_rsa_2048']])
  for (const [name, token, want] of cases) {
    const v = judge(name, { report: token, address: addr })
    if (want === null) expect('checker: ' + name + ' is accepted', v.ok, v.errors)
    else expect('checker: ' + name + ' is refused (' + want.join(', ') + ')', !v.ok && want.every((w) => v.errors.includes(w)), v.errors)
  }
  {
    const v = judge('a good token, checked 20 years on', { report: good, address: addr, nowMs: twentyYears })
    expect('checker: a good token checked 20 years on is refused (certificate_out_of_time, expired)', !v.ok && v.errors.includes('certificate_out_of_time') && v.errors.includes('expired'), v.errors)
    const w = judge('a good token, another root pinned', { report: good, address: addr, rootPem: pem('oroot.pem') })
    expect('checker: a good token under another pinned root is refused (untrusted_root)', !w.ok && w.errors.includes('untrusted_root'), w.errors)
    const x = judge('a malformed signer address', { report: good, address: '0x1234' })
    expect('checker: a malformed signer address is refused (no_signer_address)', !x.ok && x.errors.includes('no_signer_address'), x.errors)
  }

  // ---------- Google's root, pinned ----------
  let pin = null
  try {
    pin = readPinnedRoot()
  } catch (e) {
    expect('confidential_space_root.crt is the pinned certificate', false, String(e.message || e))
  }
  if (pin) {
    const k = pin.cert.publicKey.asymmetricKeyDetails || {}
    expect('confidential_space_root.crt is the pinned certificate', true, { der_sha256: pin.der_sha256, der_sha1: pin.der_sha1 })
    expect('it is Google\'s ' + PINNED_SUBJECT_CN + ', a CA, signed by itself with RSA 4096 and SHA-256',
      pin.cert.subject.split('\n').includes('CN=' + PINNED_SUBJECT_CN) && pin.cert.ca && pin.cert.checkIssued(pin.cert) &&
      pin.cert.verify(pin.cert.publicKey) && k.modulusLength === 4096 && parseCertDer(pin.cert.raw).signatureAlgorithm === '1.2.840.113549.1.1.11',
      { subject: pin.subject, modulus: k.modulusLength })
    expect('it is valid now', pin.cert.validFromDate <= NOW && NOW <= pin.cert.validToDate, { from: pin.valid_from, to: pin.valid_to })
    vectors.google_root = { pem: pin.pem, der_sha256: PINNED_DER_SHA256, der_sha1: PINNED_DER_SHA1 }
  }

  const FETCH = process.argv.includes('--fetch-root') || (process.env.GITHUB_ACTIONS === 'true' && !process.argv.includes('--no-fetch-root'))
  if (FETCH) {
    let f
    try {
      f = await fetchRoot()
    } catch (e) {
      f = { error: String(e && e.message ? e.message : e) }
    }
    report.cs_root_fetch = f
    console.log('CS_ROOT_FETCHED ' + (f.error ? 'error=' + f.error : 'root_ca_uri=' + f.root_ca_uri + ' der_sha256=' + f.der_sha256 + ' der_sha1=' + f.der_sha1 + ' file_sha256=' + f.file_sha256 + ' well_known_sha256=' + f.well_known_sha256))
    expect('Google\'s PKI endpoint, asked from here, serves the pinned root', f.matches_pin === true, f.error || { root_ca_uri: f.root_ca_uri, same_file_as_pinned: f.same_file_as_pinned })
  }

  // ---------- Intel Trust Authority's root, pinned ----------
  try {
    const p = readPinnedItaRoot()
    expect('intel_trust_authority_root.crt is the pinned certificate', true, { der_sha256: p.der_sha256 })
    expect('it is ' + PINNED_ITA_SUBJECT_CN + ', a CA, signed by itself, RSA 3072, valid now',
      p.subject.split('\n').includes('CN=' + PINNED_ITA_SUBJECT_CN) && p.cert.ca && p.cert.checkIssued(p.cert) && p.cert.verify(p.cert.publicKey) &&
      (p.cert.publicKey.asymmetricKeyDetails || {}).modulusLength === 3072 && p.cert.validFromDate <= NOW && NOW <= p.cert.validToDate,
      { subject: p.subject, from: p.valid_from, to: p.valid_to })
  } catch (e) {
    expect('intel_trust_authority_root.crt is the pinned certificate', false, String(e.message || e))
  }
  if (FETCH) {
    let g
    try {
      g = await fetchItaRoot()
    } catch (e) {
      g = { error: String(e && e.message ? e.message : e) }
    }
    report.ita_root_fetch = g
    console.log('ITA_ROOT_FETCHED ' + (g.error ? 'error=' + g.error : 'status=' + g.status + ' body_bytes=' + g.body_bytes + ' body_sha256=' + g.body_sha256 + ' root_der_sha256=' + g.root_der_sha256.join(',') + ' kids_name_their_certificates=' + g.keys.every((k) => k.kid_names_the_signing_certificate) + ' pinned=' + PINNED_ITA_DER_SHA256))
    if (!g.error) expect('Intel Trust Authority, asked from here, serves the pinned root', g.matches_pin === true, { root_der_sha256: g.root_der_sha256 })
  }

  // ---------- the Python checker, on every question above ----------
  const vfile = join(tmpdir(), 'yoriai-lab-vectors-' + process.pid + '.json')
  const vtext = JSON.stringify(vectors, null, 1) + '\n'
  writeFileSync(vfile, vtext)
  report.vectors_sha256 = createHash('sha256').update(vtext).digest('hex')
  report.vectors = vectors
  const py = spawnSync('python3', ['-I', join(HERE, 'cs_token.py'), '--vectors', vfile], { encoding: 'utf8', timeout: 300000 })
  const pyOut = (py.stdout || '') + (py.stderr || '')
  report.python = { status: py.status, tail: pyOut.slice(-4000) }
  const diffs = pyOut.split('\n').filter((l) => l.startsWith('DIFF ') || l.startsWith('FAIL '))
  expect('the Python checker gives the same answer on all ' + vectors.cases.length + ' questions, and reads the Google root alike',
    py.status === 0 && pyOut.includes('PY_CS_TOKEN_PARITY_OK ' + vectors.cases.length), diffs.length ? diffs : (py.error ? String(py.error) : pyOut.trim().split('\n').pop()))

  // ---------- both checkers, on tokens changed at random ----------
  const FUZZ = Number(optArg('fuzz', process.env.GITHUB_ACTIONS === 'true' ? '2000' : '0'))
  if (FUZZ > 0) {
    const seed = process.env.YORIAI_LAB_SEED || randomBytes(16).toString('hex')
    const fz = makeFuzzCases({ pki: PKI, count: FUZZ, seed, now: NOW, address: keyA.address, digest: DIGEST })
    const ffile = join(tmpdir(), 'yoriai-lab-fuzz-' + process.pid + '.json')
    writeFileSync(ffile, JSON.stringify(fz))
    const fpy = spawnSync('python3', ['-I', join(HERE, 'cs_token.py'), '--vectors', ffile], { encoding: 'utf8', timeout: 900000, maxBuffer: 64 * 1024 * 1024 })
    const fout = (fpy.stdout || '') + (fpy.stderr || '')
    const fdiffs = fout.split('\n').filter((l) => l.startsWith('DIFF '))
    const accepted = fz.cases.filter((c) => c.js.ok).length
    report.fuzz = {
      seed,
      count: FUZZ,
      accepted_by_both: fdiffs.length ? null : accepted,
      status: fpy.status,
      diffs: fdiffs.slice(0, 20),
      diff_tokens: fz.cases.filter((c) => fdiffs.some((d) => d.startsWith('DIFF ' + c.name + '  '))).slice(0, 20)
    }
    console.log('FUZZ seed=' + seed + ' count=' + FUZZ + ' accepted=' + accepted + ' diffs=' + fdiffs.length)
    expect('both checkers give the same answer on ' + FUZZ + ' tokens changed at random (seed ' + seed + ')',
      fpy.status === 0 && fout.includes('PY_CS_TOKEN_PARITY_OK ' + FUZZ), fdiffs.length ? fdiffs.slice(0, 5) : fout.trim().split('\n').pop())
  }
  code = failed === 0 ? 0 : 1
} catch (e) {
  expect('the lab ran to the end', false, String(e && e.stack ? e.stack : e).slice(0, 1500))
  code = 1
} finally {
  for (const s of servers) {
    if (failed) report['log_' + s.port] = s.log
    try { s.child.kill('SIGTERM') } catch {}
  }
  report.pass = failed === 0
  report.failed = failed
  writeFileSync(OUT, JSON.stringify(report, null, 1) + '\n')
  console.log(failed === 0 ? 'LAB_TEE_ATTESTOR_OK ' + OUT : 'LAB_TEE_ATTESTOR_FAILED ' + failed + ' ' + OUT)
  process.exit(code)
}
