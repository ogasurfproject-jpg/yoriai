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
//
// How: two attestors from the fork run here with throwaway keys. A gets mock_attestation.mjs in place
// of the Confidential Space launcher, so it holds a token the lab made from a throwaway chain naming
// A's address. B gets nothing, so it holds no token. One claim about https://example.com/ goes through
// each. The lab's chain stands in for Google's: this run says nothing about Google's root, the real
// token's fields, or the hardware. BGP checks are off here so the run does not depend on a feed.
//
// Prints LAB_TEE_ATTESTOR_OK and exits 0 only when every expectation holds.

import { spawn } from 'node:child_process'
import { randomBytes, sign as rsaSign, X509Certificate } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { checkClaimAttestation, ISSUER, RECLAIM_AUDIENCE } from './cs_token.mjs'
import { claimAnswers } from './wire.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

function arg (name) {
  const i = process.argv.indexOf('--' + name)
  if (i < 0 || !process.argv[i + 1]) throw new Error('missing --' + name)
  return process.argv[i + 1]
}

const FORK = resolve(arg('fork'))
const PKI = resolve(arg('pki'))
const OUT = resolve(arg('out'))
const report = { lab: 'yoriai-tee-attestor-lab-1', time: new Date().toISOString(), node: process.version, checks: [] }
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

function mint ({ payload, key = 'leaf.key', x5c = ['leaf.pem', 'int.pem', 'root.pem'], alg = 'RS256' }) {
  const header = { alg, typ: 'JWT', kid: 'yoriai-lab', x5c: x5c.map(der64) }
  const h = Buffer.from(JSON.stringify(header)).toString('base64url')
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = alg === 'none' ? Buffer.alloc(0) : rsaSign('sha256', Buffer.from(h + '.' + p), pem(key))
  return h + '.' + p + '.' + sig.toString('base64url')
}

function claims (address, over = {}) {
  const now = Math.floor(Date.now() / 1000)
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
  const pv = checkClaimAttestation({ report: pa[0] && pa[0].report, attestorAddress: pa[0] && pa[0].attestorAddress, rootPem: ROOT, imageDigests: [DIGEST] })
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
      const v = a && checkClaimAttestation({ report: a.report, attestorAddress: a.attestorAddress, rootPem: ROOT, imageDigests: [DIGEST] })
      expect('the checker accepts A\'s claim', v && v.ok, v && v.errors)
      const moved = a && checkClaimAttestation({ report: a.report, attestorAddress: keyB.address, rootPem: ROOT, imageDigests: [DIGEST] })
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
      const v = checkClaimAttestation({ report: b && b.report, attestorAddress: b && b.attestorAddress, rootPem: ROOT, imageDigests: [DIGEST] })
      expect('the checker refuses B\'s claim as unattested', !v.ok && v.errors.includes('no_attestation'), v.errors)
    }
  }

  // ---------- the checker on tokens that must fail ----------
  const addr = keyA.address
  const now = Math.floor(Date.now() / 1000)
  const cases = [
    ['a good token', mint({ payload: claims(addr) }), null],
    ['nonce names another address', mint({ payload: claims(keyB.address) }), 'nonce_does_not_name_the_signer'],
    ['debugging on', mint({ payload: claims(addr, { dbgstat: 'enabled' }) }), 'debugging_not_disabled'],
    ['not the STABLE production image', mint({ payload: claims(addr, { submods: { container: { image_digest: DIGEST }, confidential_space: { support_attributes: [] } } }) }), 'not_the_stable_production_image'],
    ['image not allowed', mint({ payload: claims(addr, { submods: { container: { image_digest: OTHER_DIGEST }, confidential_space: { support_attributes: ['STABLE'] } } }) }), 'image_not_allowed'],
    ['not Confidential Space', mint({ payload: claims(addr, { swname: 'GCE' }) }), 'not_confidential_space'],
    ['unknown hardware', mint({ payload: claims(addr, { hwmodel: 'NONE' }) }), 'unknown_hardware'],
    ['wrong audience', mint({ payload: claims(addr, { aud: 'https://example.com' }) }), 'wrong_audience'],
    ['wrong issuer', mint({ payload: claims(addr, { iss: 'https://example.com' }) }), 'wrong_issuer'],
    ['expired', mint({ payload: claims(addr, { iat: now - 10800, nbf: now - 10800, exp: now - 7200 }) }), 'expired'],
    ['signed by an outsider chain', mint({ payload: claims(addr), key: 'oleaf.key', x5c: ['oleaf.pem', 'oroot.pem'] }), 'untrusted_root'],
    ['intermediate left out', mint({ payload: claims(addr), x5c: ['leaf.pem', 'root.pem'] }), 'chain_broken_at_0'],
    ['signed by a CA certificate', mint({ payload: claims(addr), key: 'int.key', x5c: ['int.pem', 'root.pem'] }), 'leaf_is_a_ca'],
    ['alg none', mint({ payload: claims(addr), alg: 'none' }), 'alg_not_rs256'],
    ['payload changed after signing', (() => {
      const [h, , s] = mint({ payload: claims(addr) }).split('.')
      const p = Buffer.from(JSON.stringify(claims(addr, { dbgstat: 'disabled-since-boot', swversion: ['changed'] }))).toString('base64url')
      return h + '.' + p + '.' + s
    })(), 'bad_signature'],
    ['no token at all', '', 'no_attestation']
  ]
  for (const [name, token, want] of cases) {
    const v = checkClaimAttestation({ report: token, attestorAddress: addr, rootPem: ROOT, imageDigests: [DIGEST] })
    if (want === null) expect('checker: ' + name + ' is accepted', v.ok, v.errors)
    else expect('checker: ' + name + ' is refused (' + want + ')', !v.ok && v.errors.includes(want), v.errors)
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
