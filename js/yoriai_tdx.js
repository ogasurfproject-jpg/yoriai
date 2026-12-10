// YORIAI: raw Intel TDX evidence checked against Intel's root (draft for WITNESS.md section 13). No dependencies.
//
// The same check as python/yoriai_tdx.py, written again: SHA-2 and ECDSA P-256 are written out here with
// BigInt, the DER is read here. It runs in node, in a browser and in a Worker. See the Python file for what is
// checked; the vectors hold both to the same reasons in the same order.

const INTEL_QE_VENDOR_ID = '939a7233f79c4ca9940a0db3957f0607'
const TEE_TYPE_TDX = 0x81
const ATT_KEY_TYPE_ECDSA_P256 = 2
const ROOT_CN = 'Intel SGX Root CA'
const PCK_PLATFORM_CA_CN = 'Intel SGX PCK Platform CA'
const PCK_CN = 'Intel SGX PCK Certificate'
const TCB_SIGNING_CN = 'Intel SGX TCB Signing'
const LABEL = utf8('WORKLOAD_ATTESTATION')
const KERNEL_CMDLINE = utf8('kernel_cmdline: ')
const REFERENCE_FIELDS = ['mr_td', 'rtmr0', 'rtmr1', 'rtmr2']
const OID_ECDSA_SHA256 = '1.2.840.10045.4.3.2'
const OID_EC_PUBLIC_KEY = '1.2.840.10045.2.1'
const OID_P256 = '1.2.840.10045.3.1.7'
const OID_CN = '2.5.4.3'
const OID_BASIC_CONSTRAINTS = '2.5.29.19'
const OID_SGX = '1.2.840.113741.1.13.1'
const OID_SGX_TCB = OID_SGX + '.2'
const OID_SGX_PCEID = OID_SGX + '.3'
const OID_SGX_FMSPC = OID_SGX + '.4'

// ---------- bytes ----------

function utf8(s) { return new TextEncoder().encode(s) }
function utf8Strict(b) { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b) }
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}
function equal(a, b) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
export function hex(b) { let h = ''; for (const x of b) h += x.toString(16).padStart(2, '0'); return h }
function fromHex(s) {
  if (typeof s !== 'string' || !/^(?:[0-9a-fA-F]{2})*$/.test(s)) throw new Error('not hex')
  const out = new Uint8Array(s.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16)
  return out
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function fromB64(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4) throw new Error('not base64')
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0
  const body = s.slice(0, s.length - pad)
  const out = []
  let acc = 0
  let bits = 0
  for (const ch of body) {
    acc = (acc << 6) | B64.indexOf(ch)
    bits += 6
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff) }
  }
  return Uint8Array.from(out)
}
const u16 = (b, o) => { if (o + 2 > b.length) throw new Error('short'); return b[o] | (b[o + 1] << 8) }
const u32 = (b, o) => { if (o + 4 > b.length) throw new Error('short'); return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 }
const big = (b) => { let v = 0n; for (const x of b) v = (v << 8n) | BigInt(x); return v }

// ---------- SHA-2 (as worker/src/enclave.js) ----------

const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]
export function sha256(msg) {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const total = Math.ceil((msg.length + 9) / 64) * 64
  const m = new Uint8Array(total)
  m.set(msg)
  m[msg.length] = 0x80
  const bitLen = BigInt(msg.length) * 8n
  for (let i = 0; i < 8; i++) m[total - 1 - i] = Number((bitLen >> BigInt(8 * i)) & 0xffn)
  const w = new Uint32Array(64)
  const rotr = (x, n) => (x >>> n) | (x << (32 - n))
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (m[o + 4 * i] << 24) | (m[o + 4 * i + 1] << 16) | (m[o + 4 * i + 2] << 8) | m[o + 4 * i + 3]
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0
  }
  const out = new Uint8Array(32)
  h.forEach((x, i) => { out[4 * i] = x >>> 24; out[4 * i + 1] = (x >>> 16) & 0xff; out[4 * i + 2] = (x >>> 8) & 0xff; out[4 * i + 3] = x & 0xff })
  return out
}
const K512 = [
  '428a2f98d728ae22', '7137449123ef65cd', 'b5c0fbcfec4d3b2f', 'e9b5dba58189dbbc', '3956c25bf348b538', '59f111f1b605d019', '923f82a4af194f9b', 'ab1c5ed5da6d8118',
  'd807aa98a3030242', '12835b0145706fbe', '243185be4ee4b28c', '550c7dc3d5ffb4e2', '72be5d74f27b896f', '80deb1fe3b1696b1', '9bdc06a725c71235', 'c19bf174cf692694',
  'e49b69c19ef14ad2', 'efbe4786384f25e3', '0fc19dc68b8cd5b5', '240ca1cc77ac9c65', '2de92c6f592b0275', '4a7484aa6ea6e483', '5cb0a9dcbd41fbd4', '76f988da831153b5',
  '983e5152ee66dfab', 'a831c66d2db43210', 'b00327c898fb213f', 'bf597fc7beef0ee4', 'c6e00bf33da88fc2', 'd5a79147930aa725', '06ca6351e003826f', '142929670a0e6e70',
  '27b70a8546d22ffc', '2e1b21385c26c926', '4d2c6dfc5ac42aed', '53380d139d95b3df', '650a73548baf63de', '766a0abb3c77b2a8', '81c2c92e47edaee6', '92722c851482353b',
  'a2bfe8a14cf10364', 'a81a664bbc423001', 'c24b8b70d0f89791', 'c76c51a30654be30', 'd192e819d6ef5218', 'd69906245565a910', 'f40e35855771202a', '106aa07032bbd1b8',
  '19a4c116b8d2d0c8', '1e376c085141ab53', '2748774cdf8eeb99', '34b0bcb5e19b48a8', '391c0cb3c5c95a63', '4ed8aa4ae3418acb', '5b9cca4f7763e373', '682e6ff3d6b2b8a3',
  '748f82ee5defb2fc', '78a5636f43172f60', '84c87814a1f0ab72', '8cc702081a6439ec', '90befffa23631e28', 'a4506cebde82bde9', 'bef9a3f7b2c67915', 'c67178f2e372532b',
  'ca273eceea26619c', 'd186b8c721c0c207', 'eada7dd6cde0eb1e', 'f57d4f7fee6ed178', '06f067aa72176fba', '0a637dc5a2c898a6', '113f9804bef90dae', '1b710b35131c471b',
  '28db77f523047d84', '32caab7b40c72493', '3c9ebe0a15c9bebc', '431d67c49c100d4c', '4cc5d4becb3e42b6', '597f299cfc657e2a', '5fcb6fab3ad6faec', '6c44198c4a475817'
].map((x) => BigInt('0x' + x))
const IV512 = ['6a09e667f3bcc908', 'bb67ae8584caa73b', '3c6ef372fe94f82b', 'a54ff53a5f1d36f1', '510e527fade682d1', '9b05688c2b3e6c1f', '1f83d9abfb41bd6b', '5be0cd19137e2179']
const IV384 = ['cbbb9d5dc1059ed8', '629a292a367cd507', '9159015a3070dd17', '152fecd8f70e5939', '67332667ffc00b31', '8eb44a8768581511', 'db0c2e0d64f98fa7', '47b5481dbefa4fa4']
function sha512Family(msg, iv, outBytes) {
  const M = (1n << 64n) - 1n
  const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & M
  const h = iv.map((x) => BigInt('0x' + x))
  const total = Math.ceil((msg.length + 17) / 128) * 128
  const m = new Uint8Array(total)
  m.set(msg)
  m[msg.length] = 0x80
  const bitLen = BigInt(msg.length) * 8n
  for (let i = 0; i < 16; i++) m[total - 1 - i] = Number((bitLen >> BigInt(8 * i)) & 0xffn)
  const w = new Array(80)
  for (let o = 0; o < total; o += 128) {
    for (let i = 0; i < 16; i++) {
      let v = 0n
      for (let j = 0; j < 8; j++) v = (v << 8n) | BigInt(m[o + 8 * i + j])
      w[i] = v
    }
    for (let i = 16; i < 80; i++) {
      const s0 = rotr(w[i - 15], 1n) ^ rotr(w[i - 15], 8n) ^ (w[i - 15] >> 7n)
      const s1 = rotr(w[i - 2], 19n) ^ rotr(w[i - 2], 61n) ^ (w[i - 2] >> 6n)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & M
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 80; i++) {
      const t1 = (hh + (rotr(e, 14n) ^ rotr(e, 18n) ^ rotr(e, 41n)) + ((e & f) ^ (~e & M & g)) + K512[i] + w[i]) & M
      const t2 = ((rotr(a, 28n) ^ rotr(a, 34n) ^ rotr(a, 39n)) + ((a & b) ^ (a & c) ^ (b & c))) & M
      hh = g; g = f; f = e; e = (d + t1) & M; d = c; c = b; b = a; a = (t1 + t2) & M
    }
    const v = [a, b, c, d, e, f, g, hh]
    for (let i = 0; i < 8; i++) h[i] = (h[i] + v[i]) & M
  }
  const out = new Uint8Array(64)
  h.forEach((x, i) => { for (let j = 0; j < 8; j++) out[8 * i + j] = Number((x >> BigInt(56 - 8 * j)) & 0xffn) })
  return out.slice(0, outBytes)
}
export const sha512 = (msg) => sha512Family(msg, IV512, 64)
export const sha384 = (msg) => sha512Family(msg, IV384, 48)

// SHA-1 only for a CEL record that carries a SHA-1 digest beside its SHA-384 one
function sha1(msg) {
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
  const total = Math.ceil((msg.length + 9) / 64) * 64
  const m = new Uint8Array(total)
  m.set(msg)
  m[msg.length] = 0x80
  const bitLen = BigInt(msg.length) * 8n
  for (let i = 0; i < 8; i++) m[total - 1 - i] = Number((bitLen >> BigInt(8 * i)) & 0xffn)
  const w = new Uint32Array(80)
  const rotl = (x, n) => (x << n) | (x >>> (32 - n))
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (m[o + 4 * i] << 24) | (m[o + 4 * i + 1] << 16) | (m[o + 4 * i + 2] << 8) | m[o + 4 * i + 3]
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1)
    let [a, b, c, d, e] = h
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6]
      const t = (rotl(a, 5) + f + e + k + w[i]) >>> 0
      e = d; d = c; c = rotl(b, 30) >>> 0; b = a; a = t
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0; h[4] = (h[4] + e) >>> 0
  }
  const out = new Uint8Array(20)
  h.forEach((x, i) => { out[4 * i] = x >>> 24; out[4 * i + 1] = (x >>> 16) & 0xff; out[4 * i + 2] = (x >>> 8) & 0xff; out[4 * i + 3] = x & 0xff })
  return out
}

// ---------- P-256 ----------

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn
const A = P - 3n
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
const GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n
const GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n
const mod = (a, m) => { const r = a % m; return r < 0n ? r + m : r }
function inv(a, m) { // extended Euclid
  let [r0, r1] = [mod(a, m), m]
  let [s0, s1] = [1n, 0n]
  while (r1 !== 0n) { const q = r0 / r1;[r0, r1] = [r1, r0 - q * r1];[s0, s1] = [s1, s0 - q * s1] }
  if (r0 !== 1n) throw new Error('not invertible')
  return mod(s0, m)
}
function onCurve(x, y) { return x >= 0n && x < P && y >= 0n && y < P && mod(y * y - (x * x * x + A * x + B), P) === 0n }
function jdouble([x, y, z]) {
  if (y === 0n || z === 0n) return [0n, 1n, 0n]
  const yy = y * y % P
  const s = 4n * x * yy % P
  const zz = z * z % P
  const m = mod(3n * (x - zz) * (x + zz), P)
  const x3 = mod(m * m - 2n * s, P)
  const y3 = mod(m * (s - x3) - 8n * yy * yy, P)
  return [x3, y3, 2n * y * z % P]
}
function jadd(p1, p2) {
  const [x1, y1, z1] = p1
  const [x2, y2, z2] = p2
  if (z1 === 0n) return p2
  if (z2 === 0n) return p1
  const z1z1 = z1 * z1 % P
  const z2z2 = z2 * z2 % P
  const u1 = x1 * z2z2 % P
  const u2 = x2 * z1z1 % P
  const s1 = y1 * z2 % P * z2z2 % P
  const s2 = y2 * z1 % P * z1z1 % P
  if (u1 === u2) return s1 !== s2 ? [0n, 1n, 0n] : jdouble(p1)
  const h = mod(u2 - u1, P)
  const r = mod(s2 - s1, P)
  const hh = h * h % P
  const hhh = h * hh % P
  const v = u1 * hh % P
  const x3 = mod(r * r - hhh - 2n * v, P)
  const y3 = mod(r * (v - x3) - s1 * hhh, P)
  return [x3, y3, h * z1 % P * z2 % P]
}
function jmul2(k1, p1, k2, p2) {
  const both = jadd(p1, p2)
  let acc = [0n, 1n, 0n]
  const n = Math.max(k1.toString(2).length, k2.toString(2).length)
  for (let i = n - 1; i >= 0; i--) {
    acc = jdouble(acc)
    const b1 = (k1 >> BigInt(i)) & 1n
    const b2 = (k2 >> BigInt(i)) & 1n
    if (b1 && b2) acc = jadd(acc, both)
    else if (b1) acc = jadd(acc, p1)
    else if (b2) acc = jadd(acc, p2)
  }
  return acc
}
export function ecdsaP256Verify(qx, qy, digest, r, s) {
  if (!onCurve(qx, qy) || (qx === 0n && qy === 0n)) return false
  if (!(r >= 1n && r < N && s >= 1n && s < N)) return false
  const e = big(digest)
  const w = inv(s, N)
  const [x, , z] = jmul2(e * w % N, [GX, GY, 1n], r * w % N, [qx, qy, 1n])
  if (z === 0n) return false
  const zi = inv(z, P)
  return (x * zi % P * zi % P) % N === r
}
function verifyRawSig(pub64, message, sig64) {
  if (pub64.length !== 64 || sig64.length !== 64) return false
  return ecdsaP256Verify(big(pub64.subarray(0, 32)), big(pub64.subarray(32)), sha256(message), big(sig64.subarray(0, 32)), big(sig64.subarray(32)))
}

// ---------- DER ----------

function derError(m) { return new Error('DER: ' + m) }
function tlv(b, off) {
  if (off + 2 > b.length) throw derError('short')
  const tag = b[off]
  if ((tag & 0x1f) === 0x1f) throw derError('high tag number')
  let n = b[off + 1]
  let start = off + 2
  if (n & 0x80) {
    const k = n & 0x7f
    if (k === 0 || k > 4 || start + k > b.length) throw derError('bad length')
    n = 0
    for (let i = 0; i < k; i++) n = n * 256 + b[start + i]
    if (n < 0x80 || b[start] === 0) throw derError('length not minimal')
    start += k
  }
  const end = start + n
  if (end > b.length) throw derError('past the end')
  return [tag, start, end, off]
}
function kids(b, start, end) {
  const out = []
  let p = start
  while (p < end) {
    const item = tlv(b, p)
    if (item[2] > end) throw derError('child past its parent')
    out.push(item)
    p = item[2]
  }
  return out
}
function expect(item, tag) { if (!item || item[0] !== tag) throw derError('unexpected tag'); return item }
function oidText(c) {
  if (c.length === 0 || (c[c.length - 1] & 0x80)) throw derError('bad OID')
  const out = []
  let v = 0n
  for (const x of c) {
    v = (v << 7n) | BigInt(x & 0x7f)
    if (!(x & 0x80)) {
      if (out.length === 0) { const first = v < 40n ? 0n : (v < 80n ? 1n : 2n); out.push(first, v - first * 40n) } else out.push(v)
      v = 0n
    }
  }
  return out.join('.')
}
function oidAt(b, item) { expect(item, 0x06); return oidText(b.subarray(item[1], item[2])) }
function derUint(b, item) {
  const [tag, s, e] = item
  if (tag !== 0x02 || s === e) throw derError('not an INTEGER')
  if (e - s > 1 && ((b[s] === 0 && !(b[s + 1] & 0x80)) || (b[s] === 0xff && (b[s + 1] & 0x80)))) throw derError('INTEGER not minimal')
  if (b[s] & 0x80) throw derError('negative INTEGER')
  return big(b.subarray(s, e))
}
function utcSeconds(y, mo, d, h, mi, s) { return Date.UTC(y, mo - 1, d, h, mi, s) / 1000 }
function derTime(b, item) {
  const [tag, s, e] = item
  const t = String.fromCharCode(...b.subarray(s, e))
  let y, rest
  if (tag === 0x17 && /^\d{12}Z$/.test(t)) { y = +t.slice(0, 2); y += y < 50 ? 2000 : 1900; rest = t.slice(2) } else if (tag === 0x18 && /^\d{14}Z$/.test(t)) { y = +t.slice(0, 4); rest = t.slice(4) } else throw derError('bad time')
  const f = [0, 2, 4, 6, 8].map((i) => +rest.slice(i, i + 2))
  if (f[0] < 1 || f[0] > 12 || f[1] < 1 || f[1] > 31 || f[2] > 23 || f[3] > 59 || f[4] > 59) throw derError('bad time')
  const v = utcSeconds(y, ...f)
  if (new Date(v * 1000).getUTCDate() !== f[1]) throw derError('bad time')
  return v
}
function ecdsaDerSig(b) {
  const sq = expect(tlv(b, 0), 0x30)
  if (sq[2] !== b.length) throw derError('trailing bytes after signature')
  const parts = kids(b, sq[1], sq[2])
  if (parts.length !== 2) throw derError('signature not two INTEGERs')
  return [derUint(b, parts[0]), derUint(b, parts[1])]
}
function nameCn(b, item) {
  const cns = []
  for (const rdn of kids(b, item[1], item[2])) {
    expect(rdn, 0x31)
    for (const atv of kids(b, rdn[1], rdn[2])) {
      expect(atv, 0x30)
      const k = kids(b, atv[1], atv[2])
      if (k.length !== 2) throw derError('bad attribute')
      if (oidAt(b, k[0]) === OID_CN) cns.push(utf8Strict(b.subarray(k[1][1], k[1][2])))
    }
  }
  if (cns.length !== 1) throw derError('not one commonName')
  return cns[0]
}
function algOf(b, item) { const k = kids(b, expect(item, 0x30)[1], item[2]); return oidAt(b, k[0]) }

class Cert {
  constructor(der) {
    const b = this.der = Uint8Array.from(der)
    const top = expect(tlv(b, 0), 0x30)
    if (top[2] !== b.length) throw derError('trailing bytes after certificate')
    const parts = kids(b, top[1], top[2])
    if (parts.length !== 3) throw derError('certificate not three parts')
    const [tbs, alg, sig] = parts
    expect(tbs, 0x30)
    this.tbs = b.subarray(tbs[3], tbs[2])
    this.sigAlg = algOf(b, alg)
    expect(sig, 0x03)
    if (b[sig[1]] !== 0) throw derError('unused bits in signature')
    this.sig = ecdsaDerSig(b.subarray(sig[1] + 1, sig[2]))
    const t = kids(b, tbs[1], tbs[2])
    let i = 0
    this.version = 1
    if (t[0][0] === 0xa0) {
      const v = kids(b, t[0][1], t[0][2])
      if (v.length !== 1) throw derError('bad version')
      this.version = Number(derUint(b, v[0])) + 1
      i = 1
    }
    this.serial = derUint(b, t[i])
    if (algOf(b, t[i + 1]) !== this.sigAlg) throw derError('inner and outer algorithms differ')
    this.issuer = b.subarray(t[i + 2][3], t[i + 2][2])
    this.issuerCn = nameCn(b, expect(t[i + 2], 0x30))
    const val = kids(b, expect(t[i + 3], 0x30)[1], t[i + 3][2])
    if (val.length !== 2) throw derError('bad validity')
    this.notBefore = derTime(b, val[0])
    this.notAfter = derTime(b, val[1])
    this.subject = b.subarray(t[i + 4][3], t[i + 4][2])
    this.subjectCn = nameCn(b, expect(t[i + 4], 0x30))
    const spki = kids(b, expect(t[i + 5], 0x30)[1], t[i + 5][2])
    if (spki.length !== 2) throw derError('bad key info')
    const kalg = kids(b, expect(spki[0], 0x30)[1], spki[0][2])
    this.keyAlg = oidAt(b, kalg[0])
    this.curve = kalg.length === 2 && kalg[1][0] === 0x06 ? oidText(b.subarray(kalg[1][1], kalg[1][2])) : null
    expect(spki[1], 0x03)
    const pt = b.subarray(spki[1][1], spki[1][2])
    if (pt.length !== 66 || pt[0] !== 0 || pt[1] !== 4) throw derError('not an uncompressed P-256 point')
    this.pub = pt.subarray(2)
    this.ext = {}
    this.isCa = false
    for (const extra of t.slice(i + 6)) {
      if (extra[0] !== 0xa3) continue
      const inner = expect(kids(b, extra[1], extra[2])[0], 0x30)
      for (const ex of kids(b, inner[1], inner[2])) {
        const k = kids(b, ex[1], ex[2])
        const oid = oidAt(b, k[0])
        if (oid in this.ext) throw derError('extension twice')
        const v = expect(k[k.length - 1], 0x04)
        this.ext[oid] = b.subarray(v[1], v[2])
      }
    }
    const bc = this.ext[OID_BASIC_CONSTRAINTS]
    if (bc !== undefined) {
      const s = expect(tlv(bc, 0), 0x30)
      const items = kids(bc, s[1], s[2])
      if (items.length && items[0][0] === 0x01) this.isCa = bc[items[0][1]] !== 0
    }
  }
}
function signedBy(tbs, [r, s], pub) {
  return ecdsaP256Verify(big(pub.subarray(0, 32)), big(pub.subarray(32)), sha256(tbs), r, s)
}
class Crl {
  constructor(der) {
    const b = this.der = Uint8Array.from(der)
    const top = expect(tlv(b, 0), 0x30)
    if (top[2] !== b.length) throw derError('trailing bytes after CRL')
    const parts = kids(b, top[1], top[2])
    if (parts.length !== 3) throw derError('CRL not three parts')
    const [tbs, alg, sig] = parts
    expect(tbs, 0x30)
    this.tbs = b.subarray(tbs[3], tbs[2])
    this.sigAlg = algOf(b, alg)
    expect(sig, 0x03)
    if (b[sig[1]] !== 0) throw derError('unused bits in signature')
    this.sig = ecdsaDerSig(b.subarray(sig[1] + 1, sig[2]))
    const t = kids(b, tbs[1], tbs[2])
    const i = t[0][0] === 0x02 ? 1 : 0
    if (algOf(b, t[i]) !== this.sigAlg) throw derError('inner and outer algorithms differ')
    this.issuer = b.subarray(t[i + 1][3], t[i + 1][2])
    this.thisUpdate = derTime(b, t[i + 2])
    this.nextUpdate = null
    let j = i + 3
    if (j < t.length && (t[j][0] === 0x17 || t[j][0] === 0x18)) { this.nextUpdate = derTime(b, t[j]); j++ }
    this.revoked = []
    if (j < t.length && t[j][0] === 0x30) for (const e of kids(b, t[j][1], t[j][2])) this.revoked.push(derUint(b, kids(b, e[1], e[2])[0]))
  }
}
const PEM_BLOCK = '-----BEGIN CERTIFICATE-----([A-Za-z0-9+/= \\t\\r\\n]+?)-----END CERTIFICATE-----'
function pemCerts(text) { // nothing but blocks and white space is allowed
  if (!new RegExp('^[ \\t\\r\\n]*(?:' + PEM_BLOCK + '[ \\t\\r\\n]*)+$').test(text)) throw new Error('not only PEM certificates')
  const out = []
  for (const m of text.matchAll(new RegExp(PEM_BLOCK, 'g'))) out.push(fromB64(m[1].replace(/[ \t\r\n]+/g, '')))
  return out
}

function sgxExtension(cert) {
  const raw = cert.ext[OID_SGX]
  if (raw === undefined) throw derError('no SGX extension')
  const top = expect(tlv(raw, 0), 0x30)
  const out = {}
  for (const item of kids(raw, top[1], top[2])) {
    const k = kids(raw, item[1], item[2])
    const oid = oidAt(raw, k[0])
    const v = k[1]
    if (oid === OID_SGX_TCB) {
      const comps = new Array(16).fill(null)
      for (const c of kids(raw, v[1], v[2])) {
        const ck = kids(raw, c[1], c[2])
        const n = Number(oidAt(raw, ck[0]).split('.').pop())
        if (n >= 1 && n <= 16) comps[n - 1] = Number(derUint(raw, ck[1]))
        else if (n === 17) out.pcesvn = Number(derUint(raw, ck[1]))
        else if (n === 18) out.cpusvn = raw.subarray(ck[1][1], ck[1][2])
      }
      if (comps.includes(null)) throw derError('missing SGX TCB component')
      out.sgxTcb = comps
    } else if (oid === OID_SGX_FMSPC) out.fmspc = hex(raw.subarray(v[1], v[2]))
    else if (oid === OID_SGX_PCEID) out.pceid = hex(raw.subarray(v[1], v[2]))
  }
  for (const k of ['sgxTcb', 'pcesvn', 'fmspc', 'pceid']) if (!(k in out)) throw derError('SGX extension without ' + k)
  return out
}

// ---------- the quote ----------

const BODY_FIELDS = [['tee_tcb_svn', 16], ['mr_seam', 48], ['mr_signer_seam', 48], ['seam_attributes', 8], ['td_attributes', 8], ['xfam', 8],
  ['mr_td', 48], ['mr_config_id', 48], ['mr_owner', 48], ['mr_owner_config', 48], ['rtmr0', 48], ['rtmr1', 48], ['rtmr2', 48], ['rtmr3', 48], ['report_data', 64]]
function parseTdBody(b, size) {
  const names = size === 648 ? [...BODY_FIELDS, ['tee_tcb_svn_2', 16], ['mr_servicetd', 48]] : BODY_FIELDS
  const out = {}
  let o = 0
  for (const [k, n] of names) { out[k] = b.subarray(o, o + n); o += n }
  return out
}
export function parseQuote(q) {
  q = Uint8Array.from(q)
  if (q.length < 48) throw new Error('shorter than a header')
  const version = u16(q, 0)
  if (version !== 4 && version !== 5) throw new Error('quote version')
  if (u16(q, 2) !== ATT_KEY_TYPE_ECDSA_P256) throw new Error('attestation key type')
  if (u32(q, 4) !== TEE_TYPE_TDX) throw new Error('TEE type')
  if (hex(q.subarray(12, 28)) !== INTEL_QE_VENDOR_ID) throw new Error('QE vendor')
  let o = 48
  let bodySize
  if (version === 4) bodySize = 584
  else {
    const bt = u16(q, o)
    bodySize = u32(q, o + 2)
    if (!((bt === 2 && bodySize === 584) || (bt === 3 && bodySize === 648))) throw new Error('TD body type')
    o += 6
  }
  const signedEnd = o + bodySize
  if (q.length < signedEnd + 4) throw new Error('short body')
  const body = parseTdBody(q.subarray(o, signedEnd), bodySize)
  const sigLen = u32(q, signedEnd)
  const sd = q.subarray(signedEnd + 4, signedEnd + 4 + sigLen)
  if (sd.length !== sigLen) throw new Error('signature data past the end')
  const trailing = q.subarray(signedEnd + 4 + sigLen)
  if (trailing.some((x) => x !== 0)) throw new Error('nonzero bytes after the signature data')
  if (sd.length < 64 + 64 + 6) throw new Error('short signature data')
  if (u16(sd, 128) !== 6) throw new Error('certification data type')
  const cdLen = u32(sd, 130)
  const cd = sd.subarray(134, 134 + cdLen)
  if (cd.length !== cdLen || 134 + cdLen !== sd.length) throw new Error('certification data size')
  if (cd.length < 384 + 64 + 2) throw new Error('short QE report certification data')
  const authLen = u16(cd, 448)
  const qeAuth = cd.subarray(450, 450 + authLen)
  const p = 450 + authLen
  if (qeAuth.length !== authLen || cd.length < p + 6) throw new Error('QE auth data size')
  if (u16(cd, p) !== 5) throw new Error('inner certification data type')
  const chainLen = u32(cd, p + 2)
  const chain = cd.subarray(p + 6, p + 6 + chainLen)
  if (chain.length !== chainLen || p + 6 + chainLen !== cd.length) throw new Error('PCK chain size')
  return {
    version, signed: q.subarray(0, signedEnd), body, signature: sd.subarray(0, 64), attKey: sd.subarray(64, 128),
    qeReport: cd.subarray(0, 384), qeReportSignature: cd.subarray(384, 448), qeAuth, chainPem: chain, trailingZeroBytes: trailing.length
  }
}
function parseQeReport(r) {
  return { miscselect: u32(r, 16), attributes: r.subarray(48, 64), mrsigner: r.subarray(128, 160), isvprodid: u16(r, 256), isvsvn: u16(r, 258), reportData: r.subarray(320, 384) }
}

// ---------- Intel's signed JSON ----------

const isWs = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n'
function skipWs(s, i) { while (i < s.length && isWs(s[i])) i++; return i }
function scanString(s, i) {
  if (s[i] !== '"') throw new Error('expected a string')
  i++
  for (;;) {
    if (i >= s.length) throw new Error('open string')
    const c = s[i]
    if (c === '\\') i += 2
    else if (c === '"') return i + 1
    else i++
  }
}
function scanValue(s, i) {
  const c = s[i]
  if (c === '"') return scanString(s, i)
  if (c === '{' || c === '[') {
    let depth = 0
    while (i < s.length) {
      const d = s[i]
      if (d === '"') { i = scanString(s, i); continue }
      if (d === '{' || d === '[') depth++
      else if (d === '}' || d === ']') { depth--; if (depth === 0) return i + 1 }
      i++
    }
    throw new Error('open value')
  }
  const m = /-?[0-9.eE+-]+|true|false|null/y
  m.lastIndex = i
  const r = m.exec(s)
  if (!r) throw new Error('bad value')
  return i + r[0].length
}
export function rawMembers(text) {
  JSON.parse(text)
  let i = skipWs(text, 0)
  if (text[i] !== '{') throw new Error('not an object')
  i = skipWs(text, i + 1)
  const out = new Map()
  if (text[i] === '}') return out
  for (;;) {
    let j = scanString(text, i)
    const key = JSON.parse(text.slice(i, j))
    i = skipWs(text, j)
    if (text[i] !== ':') throw new Error('expected a colon')
    i = skipWs(text, i + 1)
    j = scanValue(text, i)
    if (out.has(key)) throw new Error('key twice')
    out.set(key, text.slice(i, j))
    i = skipWs(text, j)
    if (text[i] === ',') { i = skipWs(text, i + 1); continue }
    if (text[i] === '}') return out
    throw new Error('expected , or }')
  }
}
function isoTime(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(s)) throw new Error('bad time')
  const f = [s.slice(0, 4), s.slice(5, 7), s.slice(8, 10), s.slice(11, 13), s.slice(14, 16), s.slice(17, 19)].map(Number)
  if (f[1] < 1 || f[1] > 12 || f[2] < 1 || f[2] > 31 || f[3] > 23 || f[4] > 59 || f[5] > 59) throw new Error('bad time')
  const v = utcSeconds(...f)
  if (new Date(v * 1000).getUTCDate() !== f[2]) throw new Error('bad time')
  return v
}
const need = (o, k) => { if (o === null || typeof o !== 'object' || !(k in o)) throw new Error('missing ' + k); return o[k] }
const num = (v) => { if (typeof v !== 'number') throw new Error('not a number'); return v }
const arr = (v) => { if (!Array.isArray(v)) throw new Error('not a list'); return v }
const str = (v) => { if (typeof v !== 'string') throw new Error('not a string'); return v }
// Python's truth: None, False, 0, '', [] and {} are false
const pyFalsy = (v) => v === undefined || v === null || v === false || v === 0 || v === '' || (Array.isArray(v) ? v.length === 0 : typeof v === 'object' && Object.keys(v).length === 0)

// ---------- checks ----------

function certOk(c, parent, cn, now, ca, reasons, name) {
  if (c.version !== 3 || c.sigAlg !== OID_ECDSA_SHA256 || c.keyAlg !== OID_EC_PUBLIC_KEY || c.curve !== OID_P256) reasons.push(name + '_form')
  if (c.subjectCn !== cn) reasons.push(name + '_name')
  if (!equal(c.issuer, parent.subject)) reasons.push(name + '_issuer')
  if (!signedBy(c.tbs, c.sig, parent.pub)) reasons.push(name + '_signature')
  if (!(c.notBefore <= now && now <= c.notAfter)) reasons.push(name + '_time')
  if (c.isCa !== ca) reasons.push(name + '_ca')
}
function crlOk(crl, signer, now, reasons, name) {
  if (crl.sigAlg !== OID_ECDSA_SHA256 || !equal(crl.issuer, signer.subject) || !signedBy(crl.tbs, crl.sig, signer.pub)) reasons.push(name + '_signature')
  if (crl.nextUpdate === null || !(crl.thisUpdate <= now && now <= crl.nextUpdate)) reasons.push(name + '_time')
}
function issuerChain(text, root, now, reasons, name, cn, ca = false) {
  let signer, r
  try {
    const ders = pemCerts(decodeURIComponent(text))
    if (ders.length !== 2) throw new Error('not two certificates')
    signer = new Cert(ders[0])
    r = new Cert(ders[1])
  } catch {
    reasons.push(name + '_chain_parse')
    return null
  }
  if (!equal(r.der, root.der)) reasons.push(name + '_chain_root')
  certOk(signer, root, cn, now, ca, reasons, name + '_signer')
  return signer
}
function matchTcbLevel(levels, ext, svn) {
  for (const lv of arr(levels)) {
    const t = need(lv, 'tcb')
    const sgx = arr(need(t, 'sgxtcbcomponents')).map((c) => num(need(c, 'svn')))
    const tdx = arr(need(t, 'tdxtcbcomponents')).map((c) => num(need(c, 'svn')))
    if (sgx.length !== 16 || tdx.length !== 16) continue
    if (sgx.some((v, i) => ext.sgxTcb[i] < v)) continue
    if (ext.pcesvn < num(need(t, 'pcesvn'))) continue
    const start = svn[1] > 0 ? 2 : 0
    let low = false
    for (let i = start; i < 16; i++) if (svn[i] < tdx[i]) low = true
    if (low) continue
    return lv
  }
  return null
}
function matchModule(identities, svn) {
  const id = 'TDX_' + svn[1].toString(16).padStart(2, '0')
  for (const m of identities || []) {
    if (m.id === id) {
      for (const lv of arr(need(m, 'tcbLevels'))) if (svn[0] >= num(need(need(lv, 'tcb'), 'isvsvn'))) return lv
      return null
    }
  }
  return null
}

export function verifyQuote(quote, collateral, rootDer, now, accept = ['UpToDate'], reportData = null) {
  const reasons = []
  const facts = {}
  let root, q
  try { root = new Cert(rootDer) } catch { return { ok: false, reasons: ['root_parse'], facts } }
  try { q = parseQuote(quote) } catch { return { ok: false, reasons: ['quote_parse'], facts } }
  const body = q.body
  Object.assign(facts, { version: q.version, mr_td: hex(body.mr_td), rtmr: [0, 1, 2, 3].map((i) => hex(body['rtmr' + i])), report_data: hex(body.report_data), td_attributes: hex(body.td_attributes), tee_tcb_svn: hex(body.tee_tcb_svn) })
  let leaf, inter, qroot, ext
  try {
    let end = q.chainPem.length
    while (end > 0 && q.chainPem[end - 1] === 0) end--
    const chainBytes = q.chainPem.subarray(0, end)
    if (chainBytes.some((x) => x > 0x7f)) throw new Error('not ASCII')
    const ders = pemCerts(String.fromCharCode(...chainBytes))
    if (ders.length !== 3) throw new Error('not three certificates');
    [leaf, inter, qroot] = ders.map((d) => new Cert(d))
    ext = sgxExtension(leaf)
  } catch {
    return { ok: false, reasons: [...reasons, 'pck_chain_parse'], facts }
  }
  Object.assign(facts, { fmspc: ext.fmspc, pceid: ext.pceid, pck_issuer: inter.subjectCn })
  if (!equal(qroot.der, root.der)) reasons.push('root_not_pinned')
  certOk(root, root, ROOT_CN, now, true, reasons, 'root')
  certOk(inter, root, PCK_PLATFORM_CA_CN, now, true, reasons, 'pck_ca')
  certOk(leaf, inter, PCK_CN, now, false, reasons, 'pck')
  const col = collateral || {}
  let rootCrl, pckCrl
  try {
    rootCrl = new Crl(fromB64(need(need(col, 'root_crl'), 'der_b64')))
    pckCrl = new Crl(fromB64(need(need(col, 'pck_crl'), 'der_b64')))
  } catch {
    return { ok: false, reasons: [...reasons, 'crl_parse'], facts }
  }
  crlOk(rootCrl, root, now, reasons, 'root_crl')
  crlOk(pckCrl, inter, now, reasons, 'pck_crl')
  issuerChain(col.pck_crl.issuer_chain ?? '', root, now, reasons, 'pck_crl', PCK_PLATFORM_CA_CN, true)
  if (rootCrl.revoked.includes(inter.serial)) reasons.push('pck_ca_revoked')
  if (pckCrl.revoked.includes(leaf.serial)) reasons.push('pck_revoked')
  const signed = {}
  for (const [key, field, ident, version] of [['tcb_info', 'tcbInfo', 'TDX', 3], ['qe_identity', 'enclaveIdentity', 'TD_QE', 2]]) {
    let raw, sig, obj
    try {
      const text = need(need(col, key), 'body')
      const members = rawMembers(text)
      if (!members.has(field) || !members.has('signature')) throw new Error('missing')
      raw = members.get(field)
      sig = fromHex(JSON.parse(members.get('signature')))
      obj = JSON.parse(raw)
      if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object')
    } catch {
      return { ok: false, reasons: [...reasons, key + '_parse'], facts }
    }
    const signer = issuerChain(col[key].issuer_chain ?? '', root, now, reasons, key, TCB_SIGNING_CN)
    if (signer !== null) {
      if (rootCrl.revoked.includes(signer.serial)) reasons.push(key + '_signer_revoked')
      if (!verifyRawSig(signer.pub, utf8(raw), sig)) reasons.push(key + '_signature')
    }
    if (obj.id !== ident || obj.version !== version) reasons.push(key + '_kind')
    try {
      if (!(isoTime(need(obj, 'issueDate')) <= now && now <= isoTime(need(obj, 'nextUpdate')))) reasons.push(key + '_time')
    } catch { reasons.push(key + '_time') }
    if (pyFalsy(obj.tcbLevels)) reasons.push(key + '_levels')
    signed[key] = obj
  }
  const tcb = signed.tcb_info
  const qeid = signed.qe_identity
  facts.tcb_evaluation_data_number = tcb.tcbEvaluationDataNumber ?? null
  if (!verifyRawSig(q.attKey, q.signed, q.signature)) reasons.push('quote_signature')
  if (!verifyRawSig(leaf.pub, q.qeReport, q.qeReportSignature)) reasons.push('qe_report_signature')
  const qe = parseQeReport(q.qeReport)
  if (!equal(qe.reportData, concat(sha256(concat(q.attKey, q.qeAuth)), new Uint8Array(32)))) reasons.push('qe_report_data')
  try {
    const mask = fromHex(need(qeid, 'miscselectMask'))
    const le = (b) => b.reduceRight((v, x) => v * 256 + x, 0)
    if (((qe.miscselect & le(mask)) >>> 0) !== le(fromHex(need(qeid, 'miscselect')))) reasons.push('qe_miscselect')
    const amask = fromHex(need(qeid, 'attributesMask'))
    const masked = qe.attributes.slice(0, Math.min(16, amask.length)).map((x, i) => x & amask[i])
    if (!equal(masked, fromHex(need(qeid, 'attributes'))) || amask.length !== 16) reasons.push('qe_attributes')
    if (!equal(qe.mrsigner, fromHex(need(qeid, 'mrsigner')))) reasons.push('qe_mrsigner')
    if (qe.isvprodid !== need(qeid, 'isvprodid')) reasons.push('qe_isvprodid')
    let qeLevel = null
    for (const lv of arr(need(qeid, 'tcbLevels'))) if (num(need(need(lv, 'tcb'), 'isvsvn')) <= qe.isvsvn) { qeLevel = lv; break }
    facts.qe_tcb_status = qeLevel ? need(qeLevel, 'tcbStatus') : null
    if (qeLevel === null || !accept.includes(qeLevel.tcbStatus)) reasons.push('qe_tcb_status')
  } catch { reasons.push('qe_identity_parse') }
  try {
    if (ext.fmspc.toLowerCase() !== str(need(tcb, 'fmspc')).toLowerCase()) reasons.push('tcb_info_fmspc')
    if (ext.pceid.toLowerCase() !== str(need(tcb, 'pceId')).toLowerCase()) reasons.push('tcb_info_pceid')
    const mod = need(tcb, 'tdxModule')
    if (!equal(body.mr_signer_seam, fromHex(need(mod, 'mrsigner')))) reasons.push('tdx_module_mrsigner')
    const smask = fromHex(need(mod, 'attributesMask'))
    if (smask.length !== 8 || !equal(body.seam_attributes.slice(0, 8).map((x, i) => x & smask[i]), fromHex(need(mod, 'attributes')))) reasons.push('tdx_module_attributes')
    const svn = body.tee_tcb_svn
    const level = matchTcbLevel(need(tcb, 'tcbLevels'), ext, svn)
    const status = level ? need(level, 'tcbStatus') : null
    let moduleStatus = 'UpToDate'
    if (level !== null && svn[1] > 0) {
      const mlv = matchModule(tcb.tdxModuleIdentities, svn)
      moduleStatus = mlv ? need(mlv, 'tcbStatus') : null
    }
    facts.tcb_status = status
    facts.tdx_module_tcb_status = moduleStatus
    if (level !== null && level.advisoryIDs && level.advisoryIDs.length) facts.advisory_ids = level.advisoryIDs
    const svn2 = body.tee_tcb_svn_2
    if (level !== null && svn2 !== undefined && (moduleStatus === 'OutOfDate' || moduleStatus === 'OutOfDateConfigurationNeeded')) {
      const latest = arr(need(need(tcb.tcbLevels[0], 'tcb'), 'tdxtcbcomponents'))
      if (svn2[1] === 0) {
        if (svn2[0] >= num(need(latest[0], 'svn')) && svn2[2] >= num(need(latest[2], 'svn'))) reasons.push('tcb_relaunch_advised')
      } else {
        const m2 = matchModule(tcb.tdxModuleIdentities, svn2)
        if (m2 === null || (svn2[0] >= num(need(need(m2, 'tcb'), 'isvsvn')) && svn2[2] >= num(need(latest[2], 'svn')))) reasons.push('tcb_relaunch_advised')
      }
    }
    if (status === null || !accept.includes(status)) reasons.push('tcb_status')
    else if (moduleStatus === null || !accept.includes(moduleStatus)) reasons.push('tdx_module_tcb_status')
  } catch { reasons.push('tcb_info_parse') }
  if (reportData !== null) {
    const want = new Uint8Array(64)
    want.set(reportData.subarray(0, 64))
    if (reportData.length > 64 || !equal(body.report_data, want)) reasons.push('report_data')
  }
  return { ok: reasons.length === 0, reasons, facts }
}

// ---------- event logs ----------

export function computeNonce(challenge) { return sha512(concat(LABEL, sha512(challenge))) }

export function replayCcel(log) {
  const b = Uint8Array.from(log)
  if (b.length < 32) throw new Error('short CCEL')
  const typ0 = u32(b, 4)
  const size = u32(b, 28)
  const data = b.subarray(32, 32 + size)
  const SPEC = utf8('Spec ID Event03\0')
  if (typ0 !== 3 || data.length !== size || !equal(data.subarray(0, 16), SPEC)) throw new Error('no Spec ID event')
  const nalg = u32(data, 24)
  const algs = new Map()
  for (let i = 0; i < nalg; i++) algs.set(u16(data, 28 + 4 * i), u16(data, 30 + 4 * i))
  if (algs.get(0x0c) !== 48) throw new Error('no SHA-384 in the CCEL')
  let o = 32 + size
  const mrs = { 1: new Uint8Array(48), 2: new Uint8Array(48), 3: new Uint8Array(48) }
  const counts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 }
  let cmdline = null
  while (o < b.length) {
    if (o + 4 <= b.length && u32(b, o) === 0xffffffff) break // the padding of the CCEL area; what follows is not read (as go-eventlog)
    if (o + 12 > b.length) throw new Error('short event')
    const idx = u32(b, o)
    const typ = u32(b, o + 4)
    const cnt = u32(b, o + 8)
    o += 12
    let d384 = null
    for (let k = 0; k < cnt; k++) {
      const alg = u16(b, o)
      if (!algs.has(alg)) throw new Error('unknown digest algorithm')
      const dlen = algs.get(alg)
      const dg = b.subarray(o + 2, o + 2 + dlen)
      if (dg.length !== dlen) throw new Error('short digest')
      if (alg === 0x0c) d384 = dg
      o += 2 + dlen
    }
    const esz = u32(b, o)
    if (o + 4 + esz > b.length) throw new Error('event data past the end')
    const data = b.subarray(o + 4, o + 4 + esz)
    o += 4 + esz
    // GRUB measures the kernel command line without its prefix and final NUL (go-eventlog extract)
    if (typ === 0x0d && idx === 3 && d384 !== null && data.length >= KERNEL_CMDLINE.length && equal(data.subarray(0, KERNEL_CMDLINE.length), KERNEL_CMDLINE)) {
      let e = data.length
      while (e > KERNEL_CMDLINE.length && data[e - 1] === 0) e--
      const line = data.subarray(KERNEL_CMDLINE.length, e)
      if (equal(sha384(line), d384)) cmdline = new TextDecoder('utf-8').decode(line)
    }
    if (idx > 4) throw new Error('MR index')
    counts[idx]++
    if (typ === 3 || idx === 0 || idx === 4) continue
    if (d384 === null) throw new Error('event without SHA-384')
    mrs[idx] = sha384(concat(mrs[idx], d384))
  }
  return [mrs, counts, cmdline]
}

function celTlv(b, o) {
  if (o + 5 > b.length) throw new Error('short TLV')
  const t = b[o]
  const n = ((b[o + 1] << 24) | (b[o + 2] << 16) | (b[o + 3] << 8) | b[o + 4]) >>> 0
  if (o + 5 + n > b.length) throw new Error('TLV past the end')
  return [t, b.subarray(o + 5, o + 5 + n), o + 5 + n]
}
const COS_TYPES = ['ImageRef', 'ImageDigest', 'RestartPolicy', 'ImageID', 'Arg', 'EnvVar', 'OverrideArg', 'OverrideEnv', 'LaunchSeparator', 'MemoryMonitor', 'GpuCCMode', 'GPUDeviceAttestationBinding']
const RESTART_POLICIES = ['Always', 'OnFailure', 'Never']
const DIGEST_LEN = { 0x04: 20, 0x0b: 32, 0x0c: 48 }
const DIGEST_FN = { 0x04: sha1, 0x0b: sha256, 0x0c: sha384 }

export function readCel(log) {
  const b = Uint8Array.from(log)
  let o = 0
  let mr = new Uint8Array(48)
  const state = { image_reference: null, image_digest: null, image_id: null, restart_policy: null, args: [], env: {}, records: 0, separator: false }
  while (o < b.length) {
    let t, v
    [t, v, o] = celTlv(b, o)
    if (t !== 0 || v.length !== 8) throw new Error('bad recnum');
    [t, v, o] = celTlv(b, o)
    if (t !== 108 || v.length !== 1) throw new Error('not a CC MR record')
    if (v[0] !== 4) throw new Error('CC MR in the COS CEL')
    let digests;
    [t, digests, o] = celTlv(b, o)
    if (t !== 3) throw new Error('bad digests')
    const dmap = new Map()
    let p = 0
    while (p < digests.length) {
      let dt, dv;
      [dt, dv, p] = celTlv(digests, p)
      if (!(dt in DIGEST_LEN) || dv.length !== DIGEST_LEN[dt]) throw new Error('bad digest')
      dmap.set(dt, dv)
    }
    const contentStart = o
    let value;
    [t, value, o] = celTlv(b, o)
    const content = b.subarray(contentStart, o)
    if (!dmap.has(0x0c)) throw new Error('record without SHA-384')
    mr = sha384(concat(mr, dmap.get(0x0c)))
    state.records++
    if (t !== 80) throw new Error('not a COS event')
    for (const [alg, want] of dmap) if (!equal(DIGEST_FN[alg](content), want)) throw new Error('content digest')
    const [ct, cv, end] = celTlv(value, 0)
    if (end !== value.length) throw new Error('bad COS TLV')
    if (state.separator) throw new Error('event after the launch separator')
    if (ct >= COS_TYPES.length) throw new Error('unknown COS event')
    const name = COS_TYPES[ct]
    const text = name === 'MemoryMonitor' || name === 'GPUDeviceAttestationBinding' ? null : utf8Strict(cv)
    if (name === 'ImageRef') { if (state.image_reference) throw new Error('ImageRef twice'); state.image_reference = text } else if (name === 'ImageDigest') { if (state.image_digest) throw new Error('ImageDigest twice'); state.image_digest = text } else if (name === 'ImageID') { if (state.image_id) throw new Error('ImageID twice'); state.image_id = text } else if (name === 'RestartPolicy') {
      if (!RESTART_POLICIES.includes(text)) throw new Error('unknown restart policy')
      state.restart_policy = text
    } else if (name === 'EnvVar' || name === 'OverrideEnv') {
      const at = text.indexOf('=')
      if (at < 0 || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(text.slice(0, at))) throw new Error('bad environment variable')
      state.env[text.slice(0, at)] = text.slice(at + 1)
    } else if (name === 'Arg' || name === 'OverrideArg') state.args.push(text)
    else if (name === 'LaunchSeparator') state.separator = true
  }
  return [mr, state]
}

export function verifyEvidence(evidence, collateral, rootDer, now, expectedNonces = null, expectedImageDigest = null, accept = ['UpToDate'], reference = null) {
  const reasons = []
  let label, challenge, quote, ccel, cel
  try {
    label = fromB64(need(evidence, 'label'))
    challenge = fromB64(need(evidence, 'challenge'))
    const tq = need(need(evidence, 'quote'), 'tdxCcelQuote')
    quote = fromB64(need(tq, 'tdQuote'))
    ccel = fromB64(tq.ccelBootEventLog ?? '')
    cel = fromB64(tq.celLaunchEventLog ?? '')
  } catch { return { ok: false, reasons: ['evidence_parse'], facts: {} } }
  const res = verifyQuote(quote, collateral, rootDer, now, accept)
  reasons.push(...res.reasons)
  const facts = res.facts
  if (reasons.includes('quote_parse')) return { ok: false, reasons, facts }
  const body = parseQuote(quote).body
  if (!equal(label, LABEL)) reasons.push('label')
  if (expectedNonces !== null && expectedNonces !== undefined && !equal(challenge, utf8(expectedNonces.join('\n')))) reasons.push('challenge')
  if (!equal(body.report_data, computeNonce(challenge))) reasons.push('report_data_nonce')
  if (body.td_attributes[0] & 1) reasons.push('td_debug')
  for (const k of REFERENCE_FIELDS) { // the boot chain pinned by the caller: firmware (MRTD) and RTMR0..2
    if (reference && reference[k] && !reference[k].map((x) => x.toLowerCase()).includes(hex(body[k]))) reasons.push(k + '_reference')
  }
  try {
    const [mrs, counts, cmdline] = replayCcel(ccel)
    facts.ccel_events = counts
    facts.kernel_cmdline = cmdline
    if (counts[4]) reasons.push('ccel_rtmr3_events')
    for (const i of [1, 2, 3]) if (!equal(mrs[i], body['rtmr' + (i - 1)])) reasons.push(`rtmr${i - 1}_replay`)
  } catch { reasons.push('ccel_parse') }
  try {
    const [mr3, state] = readCel(cel)
    facts.container = state
    if (!equal(mr3, body.rtmr3)) reasons.push('rtmr3_replay')
    if (expectedImageDigest !== null && expectedImageDigest !== undefined && state.image_digest !== expectedImageDigest) reasons.push('image_digest')
  } catch { reasons.push('cel_parse') }
  return { ok: reasons.length === 0, reasons, facts }
}

// The nonces and image digest a Google token (already checked by js/enclave.js) states: eat_nonce in its order,
// and submods.container.image_digest.
export function tokenExpectations(payload) {
  let nonces = payload?.eat_nonce
  if (typeof nonces === 'string') nonces = [nonces]
  if (!Array.isArray(nonces) || !nonces.every((x) => typeof x === 'string')) throw new Error('eat_nonce')
  const image = payload?.submods?.container?.image_digest
  if (typeof image !== 'string') throw new Error('image_digest')
  return [nonces, image]
}
export function verifyEvidenceForToken(evidence, payload, collateral, rootDer, now, accept = ['UpToDate'], reference = null) {
  let nonces, image
  try { [nonces, image] = tokenExpectations(payload) } catch { return { ok: false, reasons: ['token_claims'], facts: {} } }
  return verifyEvidence(evidence, collateral, rootDer, now, nonces, image, accept, reference)
}

// Intel PCS collateral without a subscription key, in the form verifyQuote reads; nothing here is trusted.
const PCS = 'https://api.trustedservices.intel.com'
export function quoteFmspc(quote) {
  const q = parseQuote(quote)
  let end = q.chainPem.length
  while (end > 0 && q.chainPem[end - 1] === 0) end--
  return sgxExtension(new Cert(pemCerts(String.fromCharCode(...q.chainPem.subarray(0, end)))[0])).fmspc
}
export async function fetchCollateral(fmspc, fetchFn = globalThis.fetch) {
  if (!/^[0-9a-fA-F]{12}$/.test(fmspc)) throw new Error('fmspc')
  const get = async (url) => { const r = await fetchFn(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r }
  const tcb = await get(`${PCS}/tdx/certification/v4/tcb?fmspc=${fmspc}`)
  const qe = await get(`${PCS}/tdx/certification/v4/qe/identity`)
  const pck = await get(`${PCS}/sgx/certification/v4/pckcrl?ca=platform&encoding=der`)
  const root = await get('https://certificates.trustedservices.intel.com/IntelSGXRootCA.der')
  const b64 = (b) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s) }
  return {
    tcb_info: { body: await tcb.text(), issuer_chain: tcb.headers.get('TCB-Info-Issuer-Chain') ?? '' },
    qe_identity: { body: await qe.text(), issuer_chain: qe.headers.get('SGX-Enclave-Identity-Issuer-Chain') ?? '' },
    pck_crl: { der_b64: b64(await pck.arrayBuffer()), issuer_chain: pck.headers.get('SGX-PCK-CRL-Issuer-Chain') ?? '' },
    root_crl: { der_b64: b64(await root.arrayBuffer()) }
  }
}
