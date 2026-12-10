// SPDX-License-Identifier: Apache-2.0
// HPKE (RFC 9180), base mode, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, with AES-128-GCM (aead 1) or
// ChaCha20Poly1305 (aead 3). Single-shot seal and open (sequence number 0). node:crypto only.
// YORIAI uses suite 0x0020 / 0x0001 / 0x0003 to wrap a provider's API key to the enclave's per-boot X25519 key.
// Written new for YORIAI (Yakumo Co., Ltd.). Checked against RFC 9180 appendix A.1.1 and A.2.1 (test/test_hpke.mjs).
import { createCipheriv, createDecipheriv, createHmac, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, randomBytes } from 'node:crypto'

const i2osp = (n, w) => { const b = Buffer.alloc(w); let x = n; for (let i = w - 1; i >= 0; i--) { b[i] = x & 0xff; x = Math.floor(x / 256) } return b }
const cat = (...a) => Buffer.concat(a.map((x) => Buffer.from(x)))
const extract = (salt, ikm) => createHmac('sha256', salt.length ? salt : Buffer.alloc(32)).update(ikm).digest()
function expand (prk, info, L) {
  let t = Buffer.alloc(0); let out = Buffer.alloc(0)
  for (let i = 1; out.length < L; i++) { t = createHmac('sha256', prk).update(cat(t, info, [i])).digest(); out = cat(out, t) }
  return out.subarray(0, L)
}
const HPKE_V1 = Buffer.from('HPKE-v1')
const labeledExtract = (suite, salt, label, ikm) => extract(salt, cat(HPKE_V1, suite, Buffer.from(label), ikm))
const labeledExpand = (suite, prk, label, info, L) => expand(prk, cat(i2osp(L, 2), HPKE_V1, suite, Buffer.from(label), info), L)

const KEM_ID = 0x0020
const KDF_ID = 0x0001
export const AEADS = { 1: { name: 'aes-128-gcm', nk: 16 }, 3: { name: 'chacha20-poly1305', nk: 32 } }
export const SUITE = { kem: KEM_ID, kdf: KDF_ID, aead: 3 }
const kemSuite = cat(Buffer.from('KEM'), i2osp(KEM_ID, 2))
const hpkeSuite = (aead) => cat(Buffer.from('HPKE'), i2osp(KEM_ID, 2), i2osp(KDF_ID, 2), i2osp(aead, 2))

const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex')
const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex')
export const x25519Private = (raw) => createPrivateKey({ key: cat(X25519_PKCS8, raw), format: 'der', type: 'pkcs8' })
export const x25519Public = (raw) => createPublicKey({ key: cat(X25519_SPKI, raw), format: 'der', type: 'spki' })
export const rawPublic = (keyObject) => Buffer.from(createPublicKey(keyObject).export({ format: 'der', type: 'spki' }).subarray(12))
export function newX25519 () { const { privateKey } = generateKeyPairSync('x25519'); return { privateKey, publicRaw: rawPublic(privateKey) } }
// DeriveKeyPair of RFC 9180 section 7.1.3 for X25519 (used only to check the test vectors)
export function deriveX25519 (ikm) {
  const prk = labeledExtract(kemSuite, Buffer.alloc(0), 'dkp_prk', ikm)
  const sk = labeledExpand(kemSuite, prk, 'sk', Buffer.alloc(0), 32)
  const privateKey = x25519Private(sk)
  return { privateKey, publicRaw: rawPublic(privateKey), sk }
}

function extractAndExpand (dh, kemContext) {
  const prk = labeledExtract(kemSuite, Buffer.alloc(0), 'eae_prk', dh)
  return labeledExpand(kemSuite, prk, 'shared_secret', kemContext, 32)
}
function keySchedule (aead, sharedSecret, info) {
  const s = hpkeSuite(aead)
  const pskIdHash = labeledExtract(s, Buffer.alloc(0), 'psk_id_hash', Buffer.alloc(0))
  const infoHash = labeledExtract(s, Buffer.alloc(0), 'info_hash', info)
  const ctx = cat([0], pskIdHash, infoHash)
  const secret = labeledExtract(s, sharedSecret, 'secret', Buffer.alloc(0))
  return { key: labeledExpand(s, secret, 'key', ctx, AEADS[aead].nk), baseNonce: labeledExpand(s, secret, 'base_nonce', ctx, 12), keyScheduleContext: ctx }
}
// Seal to the recipient's raw X25519 public key. eph: an ephemeral key pair, only for test vectors.
export function seal (pkRRaw, info, aad, pt, { aead = SUITE.aead, eph = null } = {}) {
  const e = eph || newX25519()
  const dh = diffieHellman({ privateKey: e.privateKey, publicKey: x25519Public(pkRRaw) })
  const enc = e.publicRaw
  const shared = extractAndExpand(dh, cat(enc, pkRRaw))
  const { key, baseNonce } = keySchedule(aead, shared, Buffer.from(info))
  const c = createCipheriv(AEADS[aead].name, key, baseNonce, { authTagLength: 16 })
  c.setAAD(Buffer.from(aad))
  const ct = cat(c.update(Buffer.from(pt)), c.final(), c.getAuthTag())
  return { enc: Buffer.from(enc), ct, shared }
}
// Open with the recipient's private key object. Throws on any failure.
export function open (skR, enc, info, aad, ct, { aead = SUITE.aead } = {}) {
  const encB = Buffer.from(enc)
  if (encB.length !== 32) throw new Error('enc is 32 bytes')
  const ctB = Buffer.from(ct)
  if (ctB.length < 16) throw new Error('ciphertext too short')
  const dh = diffieHellman({ privateKey: skR, publicKey: x25519Public(encB) })
  if (dh.every((x) => x === 0)) throw new Error('low-order point')
  const shared = extractAndExpand(dh, cat(encB, rawPublic(skR)))
  const { key, baseNonce } = keySchedule(aead, shared, Buffer.from(info))
  const d = createDecipheriv(AEADS[aead].name, key, baseNonce, { authTagLength: 16 })
  d.setAAD(Buffer.from(aad))
  d.setAuthTag(ctB.subarray(ctB.length - 16))
  return Buffer.concat([d.update(ctB.subarray(0, ctB.length - 16)), d.final()])
}
export const _internal = { keySchedule, extractAndExpand, randomBytes }
