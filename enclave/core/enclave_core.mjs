// SPDX-License-Identifier: Apache-2.0
// YORIAI enclave skeleton, shared by the enclave fetch (ENCLAVE_FETCH.md) and the attested judge (ATTESTED_JUDGE.md): keys made at every boot
// and never stored, the Confidential Space launcher's token and raw evidence over those keys, HPKE opening of secrets
// wrapped to the boot's key, Ed25519 signatures over canonical JSON, and the per-boot hash chain with sequence numbers.
// node:crypto, node:http and nothing else. Written new for YORIAI (Yakumo Co., Ltd.); no code of attestor-core or REMORA.
//
// What B reuses: Boot (keys, keyset, nonces, sign, openSecret), Launcher (token, evidence), Chain (append, records),
// canonicalBytes, recordHash. B passes its own record kinds and adds its weights nonce with extraNonces.
import { createHash, createPrivateKey, generateKeyPairSync, sign as edSign } from 'node:crypto'
import http from 'node:http'
import { canonical } from '../../js/log.js'
import { newX25519, open as hpkeOpen, rawPublic, SUITE } from './hpke.mjs'

export const FORMAT = 'yoriai-enclave-fetch-v1'
export const KEM_SUITE = 'X25519-HKDF-SHA256-ChaCha20Poly1305'
export const NONCE_PREFIX = 'yoriai_keyset:' // 14 + 64 = 78 bytes; the launcher took an 83-byte nonce on 2026-12-08
export const ZERO = '0'.repeat(64)
export const SECRET_INFO = 'yoriai-enclave-fetch-v1 secret'
export const canonicalBytes = (v) => Buffer.from(canonical(v))
export const sha256hex = (b) => createHash('sha256').update(b).digest('hex')
export const recordHash = (r) => sha256hex(canonicalBytes(r))
const ED25519_PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex')

export class Boot {
  // testSeed: 32 bytes, ONLY for vectors and tests (a fixed signing key). An enclave never passes it.
  constructor ({ testSeed = null, extraKeyset = {} } = {}) {
    const sk = testSeed ? createPrivateKey({ key: Buffer.concat([ED25519_PKCS8, testSeed]), format: 'der', type: 'pkcs8' }) : generateKeyPairSync('ed25519').privateKey
    const signPub = Buffer.from(sk.export({ format: 'jwk' }).x, 'base64url')
    const kem = newX25519()
    // private keys live only in these closures; nothing writes, logs or returns them
    this._sign = (bytes) => edSign(null, bytes, sk)
    this._open = (encB, info, aad, ct) => hpkeOpen(kem.privateKey, encB, info, aad, ct, { aead: SUITE.aead })
    this.signPublic = signPub
    this.keyset = { suite: FORMAT, sign: signPub.toString('base64'), kem: kem.publicRaw.toString('base64'), kem_suite: KEM_SUITE, ...extraKeyset }
    this.id = sha256hex(canonicalBytes(this.keyset))
    this.kemPublic = rawPublic(kem.privateKey)
  }

  nonces (extra = []) { return [NONCE_PREFIX + this.id, ...extra] }
  // The signature object of LOG.md section 4 (checked by checkSig in js/log.js and check_sig in python/yoriai_log.py)
  sign (payload) {
    return { alg: 'Ed25519', kid: 'ed25519:' + sha256hex(this.signPublic).slice(0, 16), public_key: this.signPublic.toString('base64'), value: this._sign(canonicalBytes(payload)).toString('base64') }
  }

  // A secret (an API key) sealed with HPKE to this boot's X25519 key, for one purpose named in aad.
  // wrapped: {suite, enc, ct} in base64. Returns a Buffer the caller MUST NOT write anywhere.
  openSecret (wrapped, aadObject) {
    if (!wrapped || wrapped.suite !== KEM_SUITE) throw new Error('unknown wrapping suite')
    const aad = canonicalBytes({ boot: this.id, ...aadObject })
    return this._open(Buffer.from(wrapped.enc, 'base64'), Buffer.from(SECRET_INFO), aad, Buffer.from(wrapped.ct, 'base64'))
  }
}

// The Confidential Space launcher's local server (go-tpm-tools launcher/teeserver): POST /v1/token and /v1/evidence.
export class Launcher {
  constructor ({ socketPath = '/run/container_launcher/teeserver.sock', timeoutMs = 30000 } = {}) { this.socketPath = socketPath; this.timeoutMs = timeoutMs }
  post (path, body) {
    return new Promise((resolve, reject) => {
      const data = Buffer.from(JSON.stringify(body))
      const req = http.request({ socketPath: this.socketPath, path, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': data.length }, timeout: this.timeoutMs }, (res) => {
        const parts = []
        res.on('data', (d) => parts.push(d))
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts).toString('utf8') }))
      })
      req.on('timeout', () => req.destroy(new Error('launcher timeout')))
      req.on('error', reject)
      req.end(data)
    })
  }

  // A PKI token: its header carries the certificate chain (x5c), which a reader checks against the pinned Confidential Space
  // root (WITNESS.md section 13). The launcher's OIDC token carries no chain, and no pinned root can check it.
  async token (audience, nonces) {
    const r = await this.post('/v1/token', { audience, token_type: 'PKI', nonces })
    if (r.status !== 200 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(r.body.trim())) throw new Error(`launcher token: HTTP ${r.status}`)
    return r.body.trim()
  }

  // Raw TDX evidence with the same nonces (the same request as the attestor fork's /tee/attestations): challenge = the nonces joined by "\n".
  async evidence (nonces) {
    try {
      const r = await this.post('/v1/evidence', { challenge: Buffer.from(nonces.join('\n')).toString('base64') })
      if (r.status !== 200) return { error: `HTTP ${r.status}: ${r.body.slice(0, 200)}` }
      const e = JSON.parse(r.body)
      if (!e || typeof e !== 'object' || !e.quote) return { error: 'HTTP 200 without a quote' }
      return { evidence: e }
    } catch (e) { return { error: String(e.message || e).slice(0, 200) } }
  }
}

// The per-boot chain. Every record names the hash of the one before it; seq counts from 0 at the boot record.
export class Chain {
  constructor (boot) { this.boot = boot; this.records = []; this.lock = Promise.resolve() }
  get head () { return this.records.length ? recordHash(this.records[this.records.length - 1]) : ZERO }
  // Appends one record; appends are serialized so seq and prev never race.
  append (kind, body) {
    const run = async () => {
      const r = { format: FORMAT, boot: this.boot.id, seq: this.records.length, prev: this.head, kind, body }
      r.sig = this.boot.sign(r)
      canonicalBytes(r) // throws on a value with no canonical bytes, before the record exists
      this.records.push(r)
      return r
    }
    const p = this.lock.then(run)
    this.lock = p.catch(() => {})
    return p
  }

  from (seq) { return this.records.slice(Math.max(0, seq | 0)) }
}

// Boot sequence for any YORIAI enclave app: keys, token and evidence over them, and the boot record.
export async function startBoot ({ launcher, audience, extraNonces = [], extraKeyset = {}, testSeed = null, bootBody = {} }) {
  const boot = new Boot({ testSeed, extraKeyset })
  const nonces = boot.nonces(extraNonces)
  const token = await launcher.token(audience, nonces)
  const ev = await launcher.evidence(nonces)
  const attestations = { format: FORMAT, boot: boot.id, keyset: boot.keyset, nonces, gcp: token, ...(ev.evidence ? { evidence: ev.evidence } : { evidence_error: ev.error }) }
  const chain = new Chain(boot)
  const attestation = { token_sha256: sha256hex(Buffer.from(token)), evidence_sha256: ev.evidence ? sha256hex(canonicalBytes(ev.evidence)) : null, evidence_error: ev.evidence ? null : ev.error }
  const record = await chain.append('boot', { keyset: boot.keyset, attestation, ...bootBody })
  return { boot, chain, attestations, record }
}
