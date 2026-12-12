// YORIAI: attestors in an enclave (WITNESS.md, section 13). No dependencies.
//
// A yoriai-witness-v1 record names the attestor that signed it only by the address its signature
// recovers to. An attestor run in Google Confidential Space attaches to each claim a token Google signed
// (signatures.claimAttestation, kept in the record as "attestation"): which container image runs, on
// which hardware, with debugging off, and, among its nonces, the address of the key the attestor signs
// with. An image that creates that key inside the enclave at every boot and never lets it out makes every
// signature by that address one made inside that image. This file checks such a token for one signer, at
// the time Google issued it (its iat), against an enclave entry of witness/attestors.json. It reads the certificates'
// DER itself, and SHA-2 and RSA PKCS#1 v1.5 are written out here. python/yoriai_enclave.py is the same
// check in Python; the vectors hold both to the same answer.

export const ISSUER = 'https://confidentialcomputing.googleapis.com'
export const RECLAIM_AUDIENCE = 'https://reclaimprotocol.org'
export const HARDWARE = ['GCP_AMD_SEV', 'GCP_AMD_SEV_ES', 'GCP_AMD_SEV_SNP', 'GCP_INTEL_TDX']
export const ATTESTATION_TYPES = ['gcp', 'ita']
export const ENCLAVE_KIND = 'gcp-confidential-space'
// An attestor whose boot has Intel Trust Authority as its one verifier (the Confidential Space launcher makes one
// verifier client per boot, so such a boot has no token from Google): the entry's root is Intel's, it names the
// issuer, and a record from it carries {"type": "ita", "report": <Intel's token>, "x5c": [...]}.
export const ITA_ENCLAVE_KIND = 'gcp-confidential-space-ita'
export const ITA_HARDWARE = ['INTEL_TDX'] // the hwmodel Intel's tokens give for the same hardware Google's call GCP_INTEL_TDX
export const ITA_ALGS = { PS384: 'sha384', RS256: 'sha256' }
const PSS_SALT_LEN = 48 // RFC 7518 section 3.5: as long as the hash, SHA-384's 48 bytes
const HASH_LEN = { sha256: 32, sha384: 48, sha512: 64 }
const CERT_SIGNATURE_ALGORITHMS = { '1.2.840.113549.1.1.11': 'sha256', '1.2.840.113549.1.1.12': 'sha384', '1.2.840.113549.1.1.13': 'sha512' }
const MIN_RSA_BITS = 2048
const SKEW = 60
const RSA_ENCRYPTION = '1.2.840.113549.1.1.1'
const EXT_BASIC_CONSTRAINTS = '2.5.29.19'
const EXT_KEY_USAGE = '2.5.29.15'
const EXT_SUBJECT_KEY_ID = '2.5.29.14'
const EXT_AUTHORITY_KEY_ID = '2.5.29.35'
const EXT_PROXY_CERT_INFO = '1.3.6.1.5.5.7.1.14'
const hexOf = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)))
const DIGEST_INFO = {
  sha256: hexOf('3031300d060960864801650304020105000420'),
  sha384: hexOf('3041300d060960864801650304020205000430'),
  sha512: hexOf('3051300d060960864801650304020305000440')
}

// ---------- bytes ----------

const utf8 = (s) => new TextEncoder().encode(s)
// ignoreBOM keeps a leading U+FEFF as text, as node's Buffer and Python's decode do, so it is not JSON
const utf8Text = (b) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b)
const latin1 = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s }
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
export function bytesToHex(b) { let h = ''; for (const x of b) h += x.toString(16).padStart(2, '0'); return h }

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
// node's Buffer.from(s, 'base64' or 'base64url') for a string already matched against the alphabet:
// padding optional, a lone trailing character ignored.
function nodeB64(s, url) {
  s = s.replace(/=+$/, '')
  if (s.length % 4 === 1) s = s.slice(0, -1)
  if (url) s = s.replace(/-/g, '+').replace(/_/g, '/')
  const out = []
  let acc = 0
  let bits = 0
  for (const ch of s) {
    acc = (acc << 6) | B64_ALPHABET.indexOf(ch)
    bits += 6
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff) }
  }
  return Uint8Array.from(out)
}
const B64URL = /^[A-Za-z0-9_-]*$/
const B64 = /^[A-Za-z0-9+/]*={0,2}$/
function fromB64url(s) {
  if (typeof s !== 'string' || !B64URL.test(s)) throw new Error('not base64url')
  return nodeB64(s, true)
}

// ---------- SHA-2 ----------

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
const HASHES = { sha256, sha384, sha512 }

// ---------- DER, strictly, as python/yoriai_enclave.py reads it ----------

function derError(m) { return new Error('DER: ' + m) }

// [tag, content start, end, header start]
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

function oidText(b) {
  if (b.length === 0 || (b[b.length - 1] & 0x80)) throw derError('bad OID')
  const out = []
  let v = 0n
  for (const x of b) {
    v = (v << 7n) | BigInt(x & 0x7f)
    if (!(x & 0x80)) {
      if (out.length === 0) {
        const first = v < 40n ? 0n : (v < 80n ? 1n : 2n)
        out.push(first, v - first * 40n)
      } else out.push(v)
      v = 0n
    }
  }
  return out.join('.')
}

function signedBig(bytes) {
  if (bytes.length === 0) return 0n
  let v = 0n
  for (const x of bytes) v = (v << 8n) | BigInt(x)
  if (bytes[0] & 0x80) v -= 1n << BigInt(8 * bytes.length)
  return v
}

function derInt(b, item) {
  const [tag, s, e] = item
  if (tag !== 0x02 || s === e) throw derError('not an INTEGER')
  if (e - s > 1 && ((b[s] === 0x00 && !(b[s + 1] & 0x80)) || (b[s] === 0xff && (b[s + 1] & 0x80)))) throw derError('INTEGER not minimal')
  return signedBig(b.subarray(s, e))
}

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
function derTime(b, item) {
  const [tag, s, e] = item
  const text = latin1(b.subarray(s, e))
  let year, rest
  if (tag === 0x17 && /^\d{12}Z$/.test(text)) {
    const yy = Number(text.slice(0, 2))
    year = yy >= 50 ? 1900 + yy : 2000 + yy
    rest = text.slice(2, 12)
  } else if (tag === 0x18 && /^\d{14}Z$/.test(text)) {
    year = Number(text.slice(0, 4))
    rest = text.slice(4, 14)
  } else throw derError('not a UTCTime or GeneralizedTime')
  const [mo, d, h, mi, se] = [0, 2, 4, 6, 8].map((i) => Number(rest.slice(i, i + 2)))
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const dim = mo === 2 && leap ? 29 : DAYS[mo - 1]
  if (year < 1 || mo < 1 || mo > 12 || d < 1 || d > dim || h > 23 || mi > 59 || se > 59) throw derError('bad time')
  const dt = new Date(0)
  dt.setUTCFullYear(year, mo - 1, d)
  dt.setUTCHours(h, mi, se, 0)
  return dt.getTime()
}

// The parts of one X.509 certificate this check needs, as python/yoriai_enclave.py's Cert reads them.
export function parseCert(der) {
  const [tag, s, e] = tlv(der, 0)
  if (tag !== 0x30 || e !== der.length) throw derError('not exactly one certificate')
  const top = kids(der, s, e)
  if (top.length !== 3 || top[0][0] !== 0x30 || top[1][0] !== 0x30 || top[2][0] !== 0x03) throw derError('not a certificate')
  const [tbs, alg, sig] = top
  const f = { der }
  f.tbs = der.subarray(tbs[3], tbs[2])
  const algKids = kids(der, alg[1], alg[2])
  if (algKids.length === 0 || algKids[0][0] !== 0x06) throw derError('bad signatureAlgorithm')
  f.signatureAlgorithm = oidText(der.subarray(algKids[0][1], algKids[0][2]))
  f.outerAlg = der.subarray(alg[3], alg[2])
  if (sig[2] - sig[1] < 1 || der[sig[1]] !== 0) throw derError('bad signature BIT STRING')
  f.signature = der.subarray(sig[1] + 1, sig[2])

  const t = kids(der, tbs[1], tbs[2])
  const i = t.length && t[0][0] === 0xa0 ? 1 : 0
  if (t.length < i + 6) throw derError('short tbsCertificate')
  f.serial = derInt(der, t[i])
  const [innerAlg, issuer, validity, subject, spki] = t.slice(i + 1, i + 6)
  if ([innerAlg, issuer, validity, subject, spki].some((x) => x[0] !== 0x30)) throw derError('bad tbsCertificate')
  f.innerAlg = der.subarray(innerAlg[3], innerAlg[2])
  f.issuerName = der.subarray(issuer[3], issuer[2])
  f.subjectName = der.subarray(subject[3], subject[2])
  const v = kids(der, validity[1], validity[2])
  if (v.length !== 2) throw derError('bad validity')
  f.notBefore = derTime(der, v[0])
  f.notAfter = derTime(der, v[1])

  const sp = kids(der, spki[1], spki[2])
  if (sp.length !== 2 || sp[0][0] !== 0x30 || sp[1][0] !== 0x03) throw derError('bad subjectPublicKeyInfo')
  const ka = kids(der, sp[0][1], sp[0][2])
  if (ka.length === 0 || ka[0][0] !== 0x06) throw derError('bad key algorithm')
  f.keyOid = oidText(der.subarray(ka[0][1], ka[0][2]))
  f.n = null
  f.e = null
  if (f.keyOid === RSA_ENCRYPTION) {
    if (sp[1][2] - sp[1][1] < 1 || der[sp[1][1]] !== 0) throw derError('bad key BIT STRING')
    const kb = der.subarray(sp[1][1] + 1, sp[1][2])
    const [ktag, ks, ke] = tlv(kb, 0)
    if (ktag !== 0x30 || ke !== kb.length) throw derError('bad RSA key')
    const rk = kids(kb, ks, ke)
    if (rk.length !== 2) throw derError('bad RSA key')
    f.n = derInt(kb, rk[0])
    f.e = derInt(kb, rk[1])
    if (f.n <= 0n || f.e <= 0n) throw derError('bad RSA key')
  }

  f.bcPresent = false
  f.bcCa = false
  f.ku = null
  f.skid = null
  f.akidKeyid = null
  f.akidSerial = null
  f.akidDirnames = null
  f.proxy = false
  const seen = new Set()
  for (const x of t.slice(i + 6)) {
    if (x[0] !== 0xa3) continue
    const outer = kids(der, x[1], x[2])
    if (outer.length !== 1 || outer[0][0] !== 0x30) throw derError('bad extensions')
    for (const ext of kids(der, outer[0][1], outer[0][2])) {
      const parts = kids(der, ext[1], ext[2])
      if ((parts.length !== 2 && parts.length !== 3) || parts[0][0] !== 0x06 || parts[parts.length - 1][0] !== 0x04) throw derError('bad extension')
      const oid = oidText(der.subarray(parts[0][1], parts[0][2]))
      if (seen.has(oid)) throw derError('duplicate extension')
      seen.add(oid)
      const last = parts[parts.length - 1]
      extension(f, oid, der.subarray(last[1], last[2]))
    }
  }
  return f
}

function extension(f, oid, val) {
  if (oid === EXT_BASIC_CONSTRAINTS) {
    const [t, s, e] = tlv(val, 0)
    if (t !== 0x30 || e !== val.length) throw derError('bad basicConstraints')
    f.bcPresent = true
    const c = kids(val, s, e)
    if (c.length && c[0][0] === 0x01) {
      if (c[0][2] - c[0][1] !== 1) throw derError('bad BOOLEAN')
      f.bcCa = val[c[0][1]] !== 0
    }
  } else if (oid === EXT_KEY_USAGE) {
    const [t, s, e] = tlv(val, 0)
    if (t !== 0x03 || e !== val.length || e - s < 1) throw derError('bad keyUsage')
    const bits = val.subarray(s + 1, e)
    f.ku = ((bits.length > 0 ? bits[0] : 0) << 8) | (bits.length > 1 ? bits[1] : 0)
  } else if (oid === EXT_SUBJECT_KEY_ID) {
    const [t, s, e] = tlv(val, 0)
    if (t !== 0x04 || e !== val.length) throw derError('bad subjectKeyIdentifier')
    f.skid = val.subarray(s, e)
  } else if (oid === EXT_AUTHORITY_KEY_ID) {
    const [t, s, e] = tlv(val, 0)
    if (t !== 0x30 || e !== val.length) throw derError('bad authorityKeyIdentifier')
    for (const k of kids(val, s, e)) {
      if (k[0] === 0x80) f.akidKeyid = val.subarray(k[1], k[2])
      else if (k[0] === 0x82) f.akidSerial = signedBig(val.subarray(k[1], k[2]))
      else if (k[0] === 0xa1) f.akidDirnames = kids(val, k[1], k[2]).filter((g) => g[0] === 0xa4).map((g) => val.subarray(g[1], g[2]))
    }
  } else if (oid === EXT_PROXY_CERT_INFO) {
    f.proxy = true
  }
}

// keyUsage bits as OpenSSL numbers them: digitalSignature 0x80, keyCertSign 0x04 of the first byte.
const kuAllows = (f, bit) => f.ku === null || Boolean((f.ku >> 8) & bit)
const isCa = (f) => kuAllows(f, 0x04) && f.bcPresent && f.bcCa
const isRsa = (f) => f.keyOid === RSA_ENCRYPTION
const bitLength = (x) => (x > 0n ? x.toString(2).length : 0)

function issued(c, p) {
  if (!equal(c.issuerName, p.subjectName)) return false
  if (c.akidKeyid !== null && p.skid !== null && !equal(c.akidKeyid, p.skid)) return false
  if (c.akidSerial !== null && c.akidSerial !== p.serial) return false
  if (c.akidDirnames && c.akidDirnames.length && !equal(c.akidDirnames[0], p.issuerName)) return false
  if (!isRsa(p) || !(c.signatureAlgorithm in CERT_SIGNATURE_ALGORITHMS)) return false
  return c.proxy ? kuAllows(p, 0x80) : kuAllows(p, 0x04)
}

// ---------- RSA PKCS#1 v1.5 ----------

function modPow(b, e, m) {
  let r = 1n
  b %= m
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m
    e >>= 1n
    b = (b * b) % m
  }
  return r
}

// OpenSSL's limits: a modulus of at most 16384 bits, a public exponent of at most 64 bits once the
// modulus passes 3072 bits, and an odd exponent from 3 up to the modulus.
function usableRsaKey(n, e) {
  const nb = bitLength(n)
  return nb <= 16384 && e >= 3n && (e & 1n) === 1n && e < n && !(nb > 3072 && bitLength(e) > 64)
}

function rsaPkcs1Verify(n, e, hashName, message, signature) {
  if (!usableRsaKey(n, e)) return false
  const k = Math.ceil(bitLength(n) / 8)
  if (signature.length !== k) return false
  const s = signature.length ? BigInt('0x' + bytesToHex(signature)) : 0n
  if (s >= n) return false
  const em = hexOf(modPow(s, e, n).toString(16).padStart(k * 2, '0'))
  const t = concat(DIGEST_INFO[hashName], HASHES[hashName](message))
  if (k < t.length + 11) return false
  const ps = new Uint8Array(k - t.length - 3).fill(0xff)
  return equal(em, concat(Uint8Array.of(0, 1), ps, Uint8Array.of(0), t))
}

function mgf1(seed, length, hashName) {
  const parts = []
  let have = 0
  for (let c = 0; have < length; c++) {
    const h = HASHES[hashName](concat(seed, Uint8Array.of((c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255)))
    parts.push(h)
    have += h.length
  }
  return concat(...parts).subarray(0, length)
}

// RSASSA-PSS-VERIFY of RFC 8017 (section 8.1.2 with EMSA-PSS-VERIFY, 9.1.2), MGF1 with the same hash and a
// salt of exactly saltLen bytes.
export function rsaPssVerify(n, e, hashName, message, signature, saltLen) {
  if (!usableRsaKey(n, e)) return false
  const k = Math.ceil(bitLength(n) / 8)
  if (signature.length !== k) return false
  const s = signature.length ? BigInt('0x' + bytesToHex(signature)) : 0n
  if (s >= n) return false
  const m = modPow(s, e, n)
  const emBits = bitLength(n) - 1
  const emLen = Math.ceil(emBits / 8)
  if (bitLength(m) > emBits) return false
  const em = hexOf(m.toString(16).padStart(emLen * 2, '0'))
  const hLen = HASH_LEN[hashName]
  if (emLen < hLen + saltLen + 2 || em[emLen - 1] !== 0xbc) return false
  const dbLen = emLen - hLen - 1
  const h = em.subarray(dbLen, dbLen + hLen)
  const mask = mgf1(h, dbLen, hashName)
  const db = new Uint8Array(dbLen)
  for (let i = 0; i < dbLen; i++) db[i] = em[i] ^ mask[i]
  db[0] &= 0xff >> (8 * emLen - emBits)
  const psLen = emLen - hLen - saltLen - 2
  for (let i = 0; i < psLen; i++) if (db[i] !== 0) return false
  if (db[psLen] !== 1) return false
  const salt = saltLen ? db.subarray(dbLen - saltLen) : new Uint8Array(0)
  return equal(HASHES[hashName](concat(new Uint8Array(8), HASHES[hashName](message), salt)), h)
}

function signedBy(c, p) {
  if (!(c.signatureAlgorithm in CERT_SIGNATURE_ALGORITHMS) || !isRsa(p)) return false
  if (!issued(c, p) || !equal(c.outerAlg, c.innerAlg)) return false
  return rsaPkcs1Verify(p.n, p.e, CERT_SIGNATURE_ALGORITHMS[c.signatureAlgorithm], c.tbs, c.signature)
}

export function pemToDer(pem) {
  const m = /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/.exec(String(pem))
  if (!m) throw new Error('no certificate in the PEM text')
  const b64 = m[1].replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 !== 0) throw new Error('bad base64 in the PEM text')
  return nodeB64(b64, false)
}

// ---------- the token ----------

const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
const field = (o, k) => (isObject(o) ? o[k] : undefined)

function decodeToken(text) {
  const parts = text.split('.')
  if (parts.length !== 3) throw new Error('not a compact JWS')
  const header = JSON.parse(utf8Text(fromB64url(parts[0])))
  const payload = JSON.parse(utf8Text(fromB64url(parts[1])))
  if (!isObject(header) || !isObject(payload)) throw new Error('header or payload is not a JSON object')
  return { header, payload, signature: fromB64url(parts[2]), signingInput: utf8(parts[0] + '.' + parts[1]) }
}

// The certificates of x5c (base64 DER, the signer's first), checked as a chain that ends at root, at time nowMs
// (milliseconds). What fails is pushed onto errors; returns the certificates, none when x5c cannot be read.
function x5cChain(x5c, root, nowMs, errors) {
  if (!Array.isArray(x5c) || x5c.length === 0) {
    errors.push('no_x5c')
    return []
  }
  let certs
  try {
    certs = x5c.map((b) => {
      if (typeof b !== 'string' || !B64.test(b)) throw new Error('x5c entry is not base64')
      return parseCert(nodeB64(b, false))
    })
  } catch {
    errors.push('x5c_unparsable')
    return []
  }
  for (let i = 0; i + 1 < certs.length; i++) {
    if (!signedBy(certs[i], certs[i + 1])) errors.push('chain_broken_at_' + i)
  }
  const last = certs[certs.length - 1]
  const lastIsRoot = equal(last.der, root.der)
  if (!lastIsRoot && !signedBy(last, root)) errors.push('untrusted_root')
  if (!signedBy(root, root)) errors.push('pinned_root_not_self_signed')
  const all = lastIsRoot ? certs : [...certs, root]
  for (const c of all) {
    if (!(c.notBefore <= nowMs && nowMs <= c.notAfter)) errors.push('certificate_out_of_time')
  }
  for (let i = 1; i < certs.length; i++) {
    if (!isCa(certs[i])) errors.push('issuer_not_a_ca_at_' + i)
  }
  for (const c of all) {
    if (!(c.signatureAlgorithm in CERT_SIGNATURE_ALGORITHMS)) errors.push('signature_algorithm_not_allowed')
    if (!isRsa(c) || bitLength(c.n) < MIN_RSA_BITS || !usableRsaKey(c.n, c.e)) errors.push('key_not_rsa_2048')
  }
  if (isCa(certs[0])) errors.push('leaf_is_a_ca')
  if (!isRsa(certs[0])) errors.push('leaf_key_not_rsa')
  return certs
}

function timeErrors(payload, at, errors) {
  const nowS = Math.floor(at)
  if (typeof payload.exp !== 'number') errors.push('no_exp')
  else if (nowS > payload.exp + SKEW) errors.push('expired')
  if (typeof payload.nbf === 'number' && nowS + SKEW < payload.nbf) errors.push('not_yet_valid')
  if (typeof payload.iat === 'number' && payload.iat > nowS + SKEW) errors.push('issued_in_the_future')
}

// The token's own checks, at time `at` (seconds): chain to the root, times, issuer. Errors as in
// python/yoriai_enclave.py's verify_token.
export function verifyToken(token, rootPem, at) {
  const errors = []
  let t
  try {
    t = decodeToken(token)
  } catch {
    return { ok: false, errors: ['undecodable'] }
  }
  const { header, payload, signature, signingInput } = t
  if (header.alg !== 'RS256') errors.push('alg_not_rs256')
  const root = parseCert(pemToDer(rootPem))
  const certs = x5cChain(header.x5c, root, at * 1000, errors)
  if (certs.length) {
    const leaf = certs[0]
    if (!(isRsa(leaf) && rsaPkcs1Verify(leaf.n, leaf.e, 'sha256', signingInput, signature))) errors.push('bad_signature')
  }
  timeErrors(payload, at, errors)
  if (payload.iss !== ISSUER) errors.push('wrong_issuer')
  return { ok: errors.length === 0, errors: [...new Set(errors)], payload }
}

// Intel Trust Authority's token, at time `at` (seconds): signed (PS384, or RS256) by the first certificate of
// x5c, the certificates Intel serves for its key, which the record keeps beside the token; the token's kid
// names that certificate (its SHA-384 in hex, a dot and alg); the chain ends at the pinned root; times as
// Google's; iss the given issuer. Errors as in python/yoriai_enclave.py's verify_ita_token.
export function verifyItaToken(token, x5c, rootPem, at, issuer) {
  const errors = []
  let t
  try {
    t = decodeToken(token)
  } catch {
    return { ok: false, errors: ['undecodable'] }
  }
  const { header, payload, signature, signingInput } = t
  const alg = header.alg
  if (!(typeof alg === 'string' && Object.prototype.hasOwnProperty.call(ITA_ALGS, alg))) errors.push('alg_not_allowed')
  const root = parseCert(pemToDer(rootPem))
  const certs = x5cChain(x5c, root, at * 1000, errors)
  if (certs.length) {
    const leaf = certs[0]
    const kid = header.kid
    if (!(typeof kid === 'string' && typeof alg === 'string' && kid === bytesToHex(sha384(leaf.der)) + '.' + alg)) errors.push('kid_does_not_name_the_certificate')
    let good = false
    if (alg === 'PS384') good = isRsa(leaf) && rsaPssVerify(leaf.n, leaf.e, 'sha384', signingInput, signature, PSS_SALT_LEN)
    else if (alg === 'RS256') good = isRsa(leaf) && rsaPkcs1Verify(leaf.n, leaf.e, 'sha256', signingInput, signature)
    if (!good) errors.push('bad_signature')
  }
  timeErrors(payload, at, errors)
  if (typeof issuer !== 'string' || payload.iss !== issuer) errors.push('wrong_issuer')
  return { ok: errors.length === 0, errors: [...new Set(errors)], payload }
}

export function summary(p) {
  const sub = field(p, 'submods')
  return {
    iss: field(p, 'iss'),
    aud: field(p, 'aud'),
    iat: field(p, 'iat'),
    exp: field(p, 'exp'),
    eat_nonce: field(p, 'eat_nonce'),
    hwmodel: field(p, 'hwmodel'),
    swname: field(p, 'swname'),
    dbgstat: field(p, 'dbgstat'),
    image_digest: field(field(sub, 'container'), 'image_digest'),
    support_attributes: field(field(sub, 'confidential_space'), 'support_attributes')
  }
}

function claimErrors(s, signer, entry) {
  const errors = []
  const audience = typeof entry.audience === 'string' ? entry.audience : RECLAIM_AUDIENCE
  const auds = Array.isArray(s.aud) ? s.aud : [s.aud]
  if (!auds.some((a) => typeof a === 'string' && a === audience)) errors.push('wrong_audience')
  const nonces = Array.isArray(s.eat_nonce) ? s.eat_nonce : (typeof s.eat_nonce === 'string' ? [s.eat_nonce] : [])
  const want = 'attestor_public_key:' + signer.toLowerCase()
  if (!nonces.some((n) => typeof n === 'string' && n.toLowerCase() === want)) errors.push('nonce_does_not_name_the_signer')
  if (s.swname !== 'CONFIDENTIAL_SPACE') errors.push('not_confidential_space')
  if (s.dbgstat !== 'disabled-since-boot') errors.push('debugging_not_disabled')
  const hardware = Array.isArray(entry.hardware) ? entry.hardware : HARDWARE
  if (!hardware.some((h) => typeof s.hwmodel === 'string' && s.hwmodel === h)) errors.push('unknown_hardware')
  const attrs = s.support_attributes
  if (!Array.isArray(attrs) || !attrs.some((a) => a === 'STABLE')) errors.push('not_the_stable_production_image')
  const digests = Array.isArray(entry.image_digests) ? entry.image_digests : []
  if (typeof s.image_digest !== 'string' || !digests.includes(s.image_digest)) errors.push('image_not_allowed')
  return errors
}

// One token for one signer under one enclave entry, at time `at` (seconds).
export function checkToken(token, signer, entry, at) {
  const v = verifyToken(token, entry.root_pem, at)
  const s = summary(v.payload || {})
  const errors = [...v.errors, ...claimErrors(s, signer, entry)]
  return { ok: errors.length === 0, errors: [...new Set(errors)], claims: s }
}

// Intel Trust Authority's token of a record ({report, x5c}) for its signer, under an entry that names Intel's
// root (entry.ita: root_pem, root_sha256, issuer), at the time Intel issued it (its iat): {ok, errors, claims},
// every error starting ita_.
export function checkIta(ita, signer, entry) {
  const spec = entry.ita
  if (!isObject(spec) || typeof spec.root_pem !== 'string') return { ok: false, errors: ['ita_root_unreadable'] }
  if (ita === undefined || ita === null) return { ok: false, errors: ['ita_missing'] }
  if (!isObject(ita) || typeof ita.report !== 'string' || !Array.isArray(ita.x5c)) return { ok: false, errors: ['ita_shape'] }
  let v, at
  try {
    if (typeof spec.root_sha256 === 'string' && rootSha256(spec.root_pem) !== spec.root_sha256) return { ok: false, errors: ['ita_root_not_the_pinned_one'] }
    at = tokenTime(ita.report)
    v = verifyItaToken(ita.report, ita.x5c, spec.root_pem, at === null ? 0 : at, spec.issuer)
  } catch {
    return { ok: false, errors: ['ita_root_unreadable'] }
  }
  const s = summary(v.payload || {})
  const errors = [...v.errors, ...claimErrors(s, signer, entry), ...(at === null ? ['no_iat'] : [])]
  return { ok: errors.length === 0, errors: [...new Set(errors)].map((x) => 'ita_' + x), claims: s }
}

export const rootSha256 = (rootPem) => bytesToHex(sha256(pemToDer(rootPem)))

const MAX_TIME = 253402300799 // 9999-12-31T23:59:59Z

// The token's iat when it is a number from 0 to MAX_TIME, else null.
export function tokenTime(token) {
  let iat
  try { iat = decodeToken(token).payload.iat } catch { return null }
  return typeof iat === 'number' && iat >= 0 && iat <= MAX_TIME ? iat : null
}

// A record's attestation for its signer: {ok, why, errors}. The token is checked at the time Google issued
// it (iat): the record's own timestampS is the caller's word (section 8), and the key the token names never
// leaves the enclave, so a token that names it shows where every signature by it was made. `enclaves` are
// the entries of witness/attestors.json with the root as PEM text in root_pem.
export function checkRecordAttestation(attestation, signer, enclaves) {
  if (!isObject(attestation) || typeof attestation.type !== 'string' || typeof attestation.report !== 'string') {
    return { ok: false, why: 'the attestation is not {type, report}', errors: ['attestation_shape'] }
  }
  if (!ATTESTATION_TYPES.includes(attestation.type)) {
    return { ok: false, why: 'an attestation of type ' + JSON.stringify(attestation.type) + ', which this checker does not read', errors: ['attestation_type'] }
  }
  if (attestation.type === 'ita' && !Array.isArray(attestation.x5c)) {
    return { ok: false, why: 'an attestation of type "ita" is not {type, report, x5c}', errors: ['attestation_shape'] }
  }
  if (typeof signer !== 'string' || !/^0x[0-9a-f]{40}$/.test(signer)) return { ok: false, why: 'no signer to attest', errors: ['no_signer'] }
  let first = null
  if (attestation.type === 'ita') {
    // Intel's token alone: only an entry of the Intel kind admits it, and such an entry admits nothing else.
    for (const e of enclaves || []) {
      if (!isObject(e) || e.kind !== ITA_ENCLAVE_KIND || typeof e.root_pem !== 'string') continue
      const spec = { ...e, ita: { root_pem: e.root_pem, root_sha256: e.root_sha256, issuer: e.issuer } }
      if (!Array.isArray(e.hardware)) spec.hardware = [...ITA_HARDWARE]
      const r = checkIta({ report: attestation.report, x5c: attestation.x5c }, signer, spec)
      if (r.ok) {
        const c = r.claims
        return { ok: true, why: 'attested: image ' + c.image_digest + ' on ' + c.hwmodel + ', debugging ' + c.dbgstat + ', by a token Intel Trust Authority issued at ' + c.iat, errors: [] }
      }
      if (first === null) first = r.errors
    }
    if (first === null) return { ok: false, why: 'no enclave is listed to check it against', errors: ['no_enclave'] }
    return { ok: false, why: 'attestation refused: ' + first.join(', '), errors: first }
  }
  for (const e of enclaves || []) {
    if (!isObject(e) || e.kind !== ENCLAVE_KIND || typeof e.root_pem !== 'string') continue
    let r
    try {
      if (typeof e.root_sha256 === 'string' && rootSha256(e.root_pem) !== e.root_sha256) r = { ok: false, errors: ['root_not_the_pinned_one'] }
      else {
        const at = tokenTime(attestation.report)
        r = checkToken(attestation.report, signer, e, at === null ? 0 : at)
        if (at === null) r = { ok: false, errors: [...new Set([...r.errors, 'no_iat'])], claims: r.claims }
      }
    } catch {
      r = { ok: false, errors: ['root_unreadable'] }
    }
    if (Object.prototype.hasOwnProperty.call(e, 'ita')) {
      const ri = checkIta(attestation.ita, signer, e)
      r = { ...r, ok: r.ok && ri.ok, errors: [...new Set([...r.errors, ...ri.errors])], ita: ri.claims === undefined ? null : ri.claims }
    }
    if (r.ok) {
      const c = r.claims
      let why = 'attested: image ' + c.image_digest + ' on ' + c.hwmodel + ', debugging ' + c.dbgstat + ', by a token Google issued at ' + c.iat
      if (r.ita) why += ' and one Intel Trust Authority issued at ' + r.ita.iat
      return { ok: true, why, errors: [] }
    }
    if (first === null) first = r.errors
  }
  if (first === null) return { ok: false, why: 'no enclave is listed to check it against', errors: ['no_enclave'] }
  return { ok: false, why: 'attestation refused: ' + first.join(', '), errors: first }
}
