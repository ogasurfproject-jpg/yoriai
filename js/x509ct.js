// SPDX-License-Identifier: Apache-2.0
// YORIAI enclave fetch (draft): DER, X.509 facts, ECDSA P-256 and P-384, RSA PKCS#1 v1.5, Certificate Transparency
// SCTs (RFC 6962 section 3.2, embedded in the certificate) and Bitcoin block headers. No dependencies: SHA-2 comes from
// the public repo's js/enclave.js. Written new for YORIAI (Yakumo Co., Ltd.); no code of attestor-core or REMORA.
// Python twin: python/x509ct.py. Both give the same reasons in the same order.
import { sha256, sha384, sha512 } from './enclave.js'

export { sha256, sha384, sha512 }
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
export const unhex = (s) => { if (typeof s !== 'string' || !/^([0-9a-f]{2})*$/.test(s)) throw new Error('not lowercase hex'); return Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16)) }
export function cat (...parts) { const n = parts.reduce((t, p) => t + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length } return o }
export function eq (a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true }
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
// strict standard base64 with padding, as Python's base64.b64decode(s, validate=True) after a canonical check
export function unb64 (s) {
  if (typeof s !== 'string' || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('not base64')
  const out = []
  let bits = 0; let v = 0
  for (const c of s) { if (c === '=') break; v = (v << 6) | B64.indexOf(c); bits += 6; if (bits >= 8) { bits -= 8; out.push((v >> bits) & 0xff) } }
  const b = Uint8Array.from(out)
  if (b64(b) !== s) throw new Error('not canonical base64')
  return b
}
export function b64 (b) {
  let s = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0)
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=')
  }
  return s
}
const big = (b) => { let x = 0n; for (const c of b) x = (x << 8n) | BigInt(c); return x }

// ---------- DER ----------
export function tlv (b, off) {
  if (off + 2 > b.length) throw new Error('DER: short')
  const tag = b[off]
  if ((tag & 0x1f) === 0x1f) throw new Error('DER: long tag')
  let len = b[off + 1]; let s = off + 2
  if (len & 0x80) {
    const n = len & 0x7f
    if (n === 0 || n > 4 || s + n > b.length) throw new Error('DER: length')
    len = 0
    for (let i = 0; i < n; i++) len = len * 256 + b[s + i]
    if (b[s] === 0 || len < 128) throw new Error('DER: length not minimal')
    s += n
  }
  if (s + len > b.length) throw new Error('DER: overrun')
  return { tag, hs: off, s, e: s + len }
}
export function kids (b, item) { const out = []; let o = item.s; while (o < item.e) { const t = tlv(b, o); out.push(t); o = t.e } if (o !== item.e) throw new Error('DER: kids'); return out }
export function oidText (b, item) {
  if (item.tag !== 0x06) throw new Error('DER: not an OID')
  const c = b.subarray(item.s, item.e); const parts = []; let v = 0
  for (let i = 0; i < c.length; i++) { v = v * 128 + (c[i] & 0x7f); if (!(c[i] & 0x80)) { parts.push(v); v = 0 } }
  const first = parts.shift()
  return [Math.min(2, Math.floor(first / 40)), first - 40 * Math.min(2, Math.floor(first / 40)), ...parts].join('.')
}
function derLen (n) { if (n < 128) return [n]; const o = []; while (n > 0) { o.unshift(n & 0xff); n = Math.floor(n / 256) } return [0x80 | o.length, ...o] }
export const derTlv = (tag, body) => cat(Uint8Array.of(tag, ...derLen(body.length)), body)
function derTime (b, item) {
  const s = new TextDecoder().decode(b.subarray(item.s, item.e))
  let m
  if (item.tag === 0x17 && (m = /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s))) { const y = +m[1]; return Date.UTC(y < 50 ? 2000 + y : 1900 + y, +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000 }
  if (item.tag === 0x18 && (m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s))) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000
  throw new Error('DER: time')
}

export const OID = {
  ecPublicKey: '1.2.840.10045.2.1', p256: '1.2.840.10045.3.1.7', p384: '1.3.132.0.34', rsa: '1.2.840.113549.1.1.1',
  ecdsaSha256: '1.2.840.10045.4.3.2', ecdsaSha384: '1.2.840.10045.4.3.3', rsaSha256: '1.2.840.113549.1.1.11', rsaSha384: '1.2.840.113549.1.1.12', rsaSha512: '1.2.840.113549.1.1.13',
  san: '2.5.29.17', basic: '2.5.29.19', sctList: '1.3.6.1.4.1.11129.2.4.2', poison: '1.3.6.1.4.1.11129.2.4.3'
}

// A public key from SubjectPublicKeyInfo DER: {kind: 'ec', curve, x, y} or {kind: 'rsa', n, e}.
export function parseSpki (der) {
  const top = tlv(der, 0)
  if (top.tag !== 0x30 || top.e !== der.length) throw new Error('SPKI: shape')
  const [alg, bits] = kids(der, top)
  const a = kids(der, alg)
  const algo = oidText(der, a[0])
  if (bits.tag !== 0x03 || der[bits.s] !== 0) throw new Error('SPKI: bits')
  const key = der.subarray(bits.s + 1, bits.e)
  if (algo === OID.ecPublicKey) {
    const curve = { [OID.p256]: 'p256', [OID.p384]: 'p384' }[oidText(der, a[1])]
    if (!curve) throw new Error('SPKI: curve')
    const L = CURVES[curve].len
    if (key.length !== 1 + 2 * L || key[0] !== 4) throw new Error('SPKI: point')
    const x = big(key.subarray(1, 1 + L)); const y = big(key.subarray(1 + L))
    if (!onCurve(CURVES[curve], x, y)) throw new Error('SPKI: not on curve')
    return { kind: 'ec', curve, x, y }
  }
  if (algo === OID.rsa) {
    const r = tlv(key, 0); const [n, e] = kids(key, r)
    if (n.tag !== 0x02 || e.tag !== 0x02) throw new Error('SPKI: rsa')
    return { kind: 'rsa', n: big(key.subarray(n.s, n.e)), e: big(key.subarray(e.s, e.e)) }
  }
  throw new Error('SPKI: algorithm ' + algo)
}

// The facts of a certificate a checker needs, with the byte ranges kept for the precertificate rebuild.
export function parseCert (der) {
  const top = tlv(der, 0)
  if (top.tag !== 0x30 || top.e !== der.length) throw new Error('certificate: shape')
  const [tbs, sigAlg, sig] = kids(der, top)
  if (tbs.tag !== 0x30 || sigAlg.tag !== 0x30 || sig.tag !== 0x03 || der[sig.s] !== 0) throw new Error('certificate: shape')
  const t = kids(der, tbs)
  let i = 0
  if (t[0].tag === 0xa0) i++
  const serial = t[i]; const issuer = t[i + 2]; const validity = t[i + 3]; const subject = t[i + 4]; const spki = t[i + 5]
  const [nb, na] = kids(der, validity)
  const exts = []; let extItem = null
  for (const x of t.slice(i + 6)) {
    if (x.tag === 0xa3) {
      extItem = x
      const seq = tlv(der, x.s)
      for (const e of kids(der, seq)) {
        const parts = kids(der, e)
        const oid = oidText(der, parts[0])
        const critical = parts.length === 3 && parts[1].tag === 0x01 && der[parts[1].s] === 0xff
        const val = parts[parts.length - 1]
        if (val.tag !== 0x04) throw new Error('certificate: extension value')
        if (exts.some((z) => z.oid === oid)) throw new Error('certificate: extension twice')
        exts.push({ oid, critical, item: e, value: der.subarray(val.s, val.e) })
      }
    }
  }
  const sigOid = oidText(der, kids(der, sigAlg)[0])
  const ext = (oid) => exts.find((z) => z.oid === oid)
  const san = []
  const sanExt = ext(OID.san)
  if (sanExt) { const v = sanExt.value; for (const g of kids(v, tlv(v, 0))) if (g.tag === 0x82) san.push(new TextDecoder().decode(v.subarray(g.s, g.e)).toLowerCase()) }
  let ca = false
  const bc = ext(OID.basic)
  if (bc) { const v = bc.value; const k = kids(v, tlv(v, 0)); ca = k.length > 0 && k[0].tag === 0x01 && v[k[0].s] === 0xff }
  return {
    der, tbsBytes: der.subarray(tbs.hs, tbs.e), tbsItem: tbs, tbsKids: t, extItem, exts,
    serial: hex(der.subarray(serial.s, serial.e)), issuer: der.subarray(issuer.hs, issuer.e), subject: der.subarray(subject.hs, subject.e),
    notBefore: derTime(der, nb), notAfter: derTime(der, na), spki: der.subarray(spki.hs, spki.e),
    sigOid, signature: der.subarray(sig.s + 1, sig.e), san, ca
  }
}

// ---------- ECDSA over P-256 and P-384 ----------
export const CURVES = {
  p256: { len: 32, p: 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn, n: 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n, b: 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn, gx: 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n, gy: 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n },
  p384: { len: 48, p: 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffeffffffff0000000000000000ffffffffn, n: 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973n, b: 0xb3312fa7e23ee7e4988e056be3f82d19181d9c6efe8141120314088f5013875ac656398d8a2ed19d2a85c8edd3ec2aefn, gx: 0xaa87ca22be8b05378eb1c71ef320ad746e1d3b628ba79b9859f741e082542a385502f25dbf55296c3a545e3872760ab7n, gy: 0x3617de4a96262c6f5d9e98bf9292dc29f8f41dbd289a147ce9da3113b5f0b8c00a60b1ce1d7e819d7a431d7c90ea0e5fn }
}
const md = (a, m) => { const r = a % m; return r < 0n ? r + m : r }
function inv (a, m) { let [x, y, u, v] = [md(a, m), m, 1n, 0n]; while (x !== 0n) { const q = y / x; [x, y] = [y - q * x, x]; [u, v] = [v - q * u, u] } if (y !== 1n) throw new Error('no inverse'); return md(v, m) }
function onCurve (c, x, y) { return x >= 0n && x < c.p && y >= 0n && y < c.p && md(y * y - (x * x * x - 3n * x + c.b), c.p) === 0n }
// Jacobian coordinates, a = -3
function jDouble (c, P) {
  const [X, Y, Z] = P; const p = c.p
  if (Y === 0n || Z === 0n) return [0n, 1n, 0n]
  const d = md(Y * Y, p); const s = md(4n * X * d, p); const z2 = md(Z * Z, p)
  const m = md(3n * (X - z2) * (X + z2), p)
  const x3 = md(m * m - 2n * s, p)
  return [x3, md(m * (s - x3) - 8n * d * d, p), md(2n * Y * Z, p)]
}
function jAdd (c, P, Q) {
  if (P[2] === 0n) return Q
  if (Q[2] === 0n) return P
  const p = c.p
  const z1 = md(P[2] * P[2], p); const z2 = md(Q[2] * Q[2], p)
  const u1 = md(P[0] * z2, p); const u2 = md(Q[0] * z1, p)
  const s1 = md(P[1] * z2 * Q[2], p); const s2 = md(Q[1] * z1 * P[2], p)
  if (u1 === u2) return s1 === s2 ? jDouble(c, P) : [0n, 1n, 0n]
  const h = md(u2 - u1, p); const r = md(s2 - s1, p); const h2 = md(h * h, p); const h3 = md(h2 * h, p)
  const x3 = md(r * r - h3 - 2n * u1 * h2, p)
  return [x3, md(r * (u1 * h2 - x3) - s1 * h3, p), md(h * P[2] * Q[2], p)]
}
function mul2 (c, k1, P1, k2, P2) {
  let R = [0n, 1n, 0n]; const S = jAdd(c, P1, P2)
  for (let i = BigInt(Math.max(k1.toString(2).length, k2.toString(2).length)) - 1n; i >= 0n; i--) {
    R = jDouble(c, R)
    const b1 = (k1 >> i) & 1n; const b2 = (k2 >> i) & 1n
    if (b1 && b2) R = jAdd(c, R, S); else if (b1) R = jAdd(c, R, P1); else if (b2) R = jAdd(c, R, P2)
  }
  return R
}
export function ecdsaVerify (key, digest, r, s) {
  const c = CURVES[key.curve]
  if (r <= 0n || r >= c.n || s <= 0n || s >= c.n) return false
  const nBits = c.n.toString(2).length
  let z = big(digest)
  if (digest.length * 8 > nBits) z >>= BigInt(digest.length * 8 - nBits)
  const w = inv(s, c.n)
  const R = mul2(c, md(z * w, c.n), [c.gx, c.gy, 1n], md(r * w, c.n), [key.x, key.y, 1n])
  if (R[2] === 0n) return false
  const zi = inv(R[2], c.p)
  return md(md(R[0] * zi * zi, c.p), c.n) === r
}
export function ecdsaDerSig (sig) {
  const top = tlv(sig, 0)
  if (top.tag !== 0x30 || top.e !== sig.length) throw new Error('ECDSA signature: shape')
  const [r, s] = kids(sig, top)
  if (r.tag !== 0x02 || s.tag !== 0x02) throw new Error('ECDSA signature: shape')
  return [big(sig.subarray(r.s, r.e)), big(sig.subarray(s.s, s.e))]
}
// ---------- RSA PKCS#1 v1.5 ----------
function modPow (b, e, m) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n } return r }
const DIGEST_INFO = { sha256: '3031300d060960864801650304020105000420', sha384: '3041300d060960864801650304020205000430', sha512: '3051300d060960864801650304020305000440' }
export function rsaVerify (key, hashName, digest, sig) {
  const k = Math.ceil(key.n.toString(2).length / 8)
  if (sig.length !== k || key.n.toString(2).length < 2048) return false
  const m = modPow(big(sig), key.e, key.n)
  const t = cat(unhex(DIGEST_INFO[hashName]), digest)
  if (k < t.length + 11) return false
  let want = 0x01n; for (let i = 0; i < k - t.length - 3; i++) want = (want << 8n) | 0xffn
  want = (want << 8n); want = (want << BigInt(8 * t.length)) | big(t)
  return m === want
}
const HASH = { sha256, sha384, sha512 }
// One signature by a public key (SPKI DER) over message, with the algorithm OID of an X.509 signature.
export function verifyWithSpki (spkiDer, sigOid, message, signature) {
  const key = parseSpki(spkiDer)
  const alg = { [OID.ecdsaSha256]: ['ec', 'sha256'], [OID.ecdsaSha384]: ['ec', 'sha384'], [OID.rsaSha256]: ['rsa', 'sha256'], [OID.rsaSha384]: ['rsa', 'sha384'], [OID.rsaSha512]: ['rsa', 'sha512'] }[sigOid]
  if (!alg || alg[0] !== key.kind) return false
  const d = HASH[alg[1]](message)
  if (key.kind === 'ec') { let rs; try { rs = ecdsaDerSig(signature) } catch { return false } return ecdsaVerify(key, d, rs[0], rs[1]) }
  return rsaVerify(key, alg[1], d, signature)
}

// ---------- host names ----------
export function hostMatches (san, host) {
  host = host.toLowerCase()
  return san.some((n) => n === host || (n.startsWith('*.') && host.indexOf('.') > 0 && host.slice(host.indexOf('.') + 1) === n.slice(2)))
}

// ---------- Certificate Transparency ----------
// The precertificate TBS of RFC 6962 section 3.2: the TBSCertificate with the SCT list extension taken out.
export function precertTbs (c) {
  const der = c.der
  if (!c.extItem) throw new Error('no extensions')
  const kept = c.exts.filter((e) => e.oid !== OID.sctList).map((e) => der.subarray(e.item.hs, e.item.e))
  const parts = []
  for (const k of c.tbsKids) {
    if (k === c.extItem) { if (kept.length) parts.push(derTlv(0xa3, derTlv(0x30, cat(...kept)))) } else parts.push(der.subarray(k.hs, k.e))
  }
  return derTlv(0x30, cat(...parts))
}
export function parseSctList (value) {
  // the extension value is an OCTET STRING that holds the TLS-encoded SignedCertificateTimestampList
  const o = tlv(value, 0)
  if (o.tag !== 0x04 || o.e !== value.length) throw new Error('SCT list: not an octet string')
  const b = value.subarray(o.s, o.e)
  const total = (b[0] << 8) | b[1]
  if (total + 2 !== b.length) throw new Error('SCT list: length')
  const out = []; let p = 2
  while (p < b.length) {
    const n = (b[p] << 8) | b[p + 1]; p += 2
    if (p + n > b.length || n < 47) throw new Error('SCT list: entry length')
    const s = b.subarray(p, p + n); p += n
    if (s[0] !== 0) throw new Error('SCT: version')
    const logId = s.subarray(1, 33)
    let ts = 0; for (let i = 33; i < 41; i++) ts = ts * 256 + s[i]
    const el = (s[41] << 8) | s[42]
    const ext = s.subarray(43, 43 + el)
    let q = 43 + el
    const hashAlg = s[q]; const sigAlg = s[q + 1]; const sl = (s[q + 2] << 8) | s[q + 3]; q += 4
    if (q + sl !== s.length) throw new Error('SCT: signature length')
    out.push({ logId, timestamp: ts, extensions: ext, hashAlg, sigAlg, signature: s.subarray(q) })
  }
  return out
}
// Data signed for an SCT over a precertificate (RFC 6962 section 3.2, digitally-signed struct).
export function sctSignedData (sct, issuerSpki, tbs) {
  const ts = new Uint8Array(8); let t = sct.timestamp
  for (let i = 7; i >= 0; i--) { ts[i] = t % 256; t = Math.floor(t / 256) }
  return cat(Uint8Array.of(0, 0), ts, Uint8Array.of(0, 1), sha256(issuerSpki), Uint8Array.of((tbs.length >> 16) & 255, (tbs.length >> 8) & 255, tbs.length & 255), tbs,
    Uint8Array.of(sct.extensions.length >> 8, sct.extensions.length & 255), sct.extensions)
}
// The logs of a Chrome log list (v3): logs and tiled_logs of every operator, by log ID (base64).
export function logIndex (list) {
  const out = new Map()
  for (const op of list.operators || []) {
    for (const l of [...(op.logs || []), ...(op.tiled_logs || [])]) {
      const [state, v] = Object.entries(l.state || {})[0] || ['unknown', {}]
      out.set(l.log_id, { description: l.description, operator: op.name, key: l.key, state, stateTime: v && v.timestamp ? Date.parse(v.timestamp) : null })
    }
  }
  return out
}
const SCT_STATES = ['usable', 'qualified', 'readonly']
// The SCTs of a leaf, checked against its issuer and the pinned log list. Returns {valid: [{log, operator}], problems: [..]}.
export function checkScts (leaf, issuer, logs) {
  const ext = leaf.exts.find((e) => e.oid === OID.sctList)
  if (!ext) return { valid: [], problems: ['no SCT in the certificate'] }
  let list
  try { list = parseSctList(ext.value) } catch (e) { return { valid: [], problems: ['SCT list unreadable: ' + e.message] } }
  const tbs = precertTbs(leaf)
  const valid = []; const problems = []
  for (const s of list) {
    const id = b64(s.logId)
    const log = logs.get(id)
    if (!log) { problems.push('SCT of a log not in the list: ' + id); continue }
    const stateOk = SCT_STATES.includes(log.state) || (log.state === 'retired' && log.stateTime !== null && s.timestamp < log.stateTime)
    if (!stateOk) { problems.push(`SCT of ${log.description}, a log in state ${log.state}`); continue }
    if (s.hashAlg !== 4) { problems.push(`SCT of ${log.description}: hash is not SHA-256`); continue }
    let ok = false
    try {
      const spki = unb64(log.key)
      const key = parseSpki(spki)
      const d = sha256(sctSignedData(s, issuer.spki, tbs))
      if (s.sigAlg === 3 && key.kind === 'ec') { const [r, ss] = ecdsaDerSig(s.signature); ok = ecdsaVerify(key, d, r, ss) } else if (s.sigAlg === 1 && key.kind === 'rsa') ok = rsaVerify(key, 'sha256', d, s.signature)
    } catch { ok = false }
    if (!ok) { problems.push(`SCT of ${log.description} does not verify`); continue }
    if (!valid.some((v) => v.logId === id)) valid.push({ logId: id, log: log.description, operator: log.operator, timestamp: s.timestamp })
  }
  return { valid, problems }
}

// ---------- Bitcoin block headers ----------
export function dsha256 (b) { return sha256(sha256(b)) }
export function readHeader (headerHex) {
  const h = unhex(headerHex)
  if (h.length !== 80) throw new Error('a header is 80 bytes')
  const le32 = (o) => h[o] | (h[o + 1] << 8) | (h[o + 2] << 16) | (h[o + 3] * 16777216)
  const hash = hex(dsha256(h).reverse())
  const bits = le32(72); const exp = bits >>> 24; const mant = BigInt(bits & 0x7fffff)
  const target = exp <= 3 ? mant >> BigInt(8 * (3 - exp)) : mant << BigInt(8 * (exp - 3))
  return { hash, prev: hex(h.slice(4, 36).reverse()), time: le32(68), bits, target, negative: (bits & 0x800000) !== 0 }
}
// A pinned floor on the work of a header: its target MUST NOT be above the target of difficulty 10^13 (the main
// chain's difficulty was about 1.45 x 10^14 at block 979449, 2026-12-09). A header with less work is not taken for a Bitcoin block.
export const MAX_TARGET = 0xffffn * (1n << 208n) / 10000000000000n
export function checkHeader (block, maxTarget = MAX_TARGET) {
  // block: {height, hash, header}
  const problems = []
  let h
  try { h = readHeader(block.header) } catch (e) { return { ok: false, problems: ['header unreadable: ' + e.message] } }
  if (h.hash !== block.hash) problems.push('the header does not hash to the block hash')
  if (h.negative || h.target === 0n || big(unhex(h.hash)) > h.target) problems.push('the header does not meet its own target')
  if (h.target > maxTarget) problems.push('the header has less work than the pinned floor')
  return { ok: problems.length === 0, problems, time: h.time, prev: h.prev }
}
