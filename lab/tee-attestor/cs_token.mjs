// YORIAI lab: check a Google Confidential Space attestation token (token_type PKI), and the rule
// that ties one to an attestor's signature.
//
// Written from Google's public description of the token; nothing here comes from attestor-core.
// cs_token.py is the same checker in Python, with the standard library only, and the lab runs both on
// the same tokens and requires the same answer, error for error. Both read certificates the same strict
// way and check RSA signatures by integer arithmetic; here node:crypto, where it can read the
// certificates, checks every signature a second time, and a signature either check refuses is refused.
//
// verifyToken() checks the token itself: a compact JWS signed RS256 by the first certificate of its
// x5c header, each certificate issued and signed by the next, the chain ending at the root the caller
// pins (the last x5c entry is that root, or is issued and signed by it), every certificate and the
// token within their time, and the issuer. Certificates must be signed with RSA PKCS#1 v1.5 over
// SHA-256, SHA-384 or SHA-512 and carry RSA keys of 2048 bits or more, as Google's chain does; an
// issuer's name must equal the subject's issuer name byte for byte.
//
// checkClaimAttestation() adds what makes the token say something about one claim: the audience, a
// nonce naming the address that signed the claim, the production Confidential Space image with
// debugging off, known confidential hardware, and an image digest the caller allows. A claim whose
// signer is not named by such a token, or that carries no token, is refused.

import { createHash, X509Certificate, verify as rsaVerify } from 'node:crypto'

export const ISSUER = 'https://confidentialcomputing.googleapis.com'
export const RECLAIM_AUDIENCE = 'https://reclaimprotocol.org'
export const HARDWARE = ['GCP_AMD_SEV', 'GCP_AMD_SEV_ES', 'GCP_AMD_SEV_SNP', 'GCP_INTEL_TDX']
// sha256WithRSAEncryption, sha384WithRSAEncryption, sha512WithRSAEncryption
export const CERT_SIGNATURE_ALGORITHMS = ['1.2.840.113549.1.1.11', '1.2.840.113549.1.1.12', '1.2.840.113549.1.1.13']
export const MIN_RSA_BITS = 2048

const B64URL = /^[A-Za-z0-9_-]*$/
const B64 = /^[A-Za-z0-9+/]*={0,2}$/

function fromB64url (s) {
  if (typeof s !== 'string' || !B64URL.test(s)) throw new Error('not base64url')
  return Buffer.from(s, 'base64url')
}

// One certificate from PEM text (or DER bytes), as cs_token.py's pem_to_der reads it.
export function pemToDer (pem) {
  if (Buffer.isBuffer(pem) && !pem.includes('-----BEGIN CERTIFICATE-----')) return pem
  const text = Buffer.isBuffer(pem) ? pem.toString('latin1') : String(pem)
  const m = /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/.exec(text)
  if (!m) throw new Error('no certificate in the PEM text')
  const b64 = m[1].replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 !== 0) throw new Error('bad base64 in the PEM text')
  return Buffer.from(b64, 'base64')
}

const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)

export function decodeToken (token) {
  const text = typeof token === 'string' ? token : Buffer.from(token).toString('utf8')
  const parts = text.split('.')
  if (parts.length !== 3) throw new Error('not a compact JWS')
  const header = JSON.parse(fromB64url(parts[0]).toString('utf8'))
  const payload = JSON.parse(fromB64url(parts[1]).toString('utf8'))
  if (!isObject(header) || !isObject(payload)) throw new Error('header or payload is not a JSON object')
  return {
    header,
    payload,
    signature: fromB64url(parts[2]),
    signingInput: Buffer.from(parts[0] + '.' + parts[1], 'ascii')
  }
}

// ---------- reading a certificate, strictly, the same way cs_token.py does ----------
//
// node:crypto parses certificates leniently and does not expose every field, so the checker reads the
// DER itself: definite and minimal lengths, minimal INTEGERs, the fields it uses in their places, no
// duplicate extensions. A certificate either side cannot read this way is unparsable on both sides.

const RSA_ENCRYPTION = '1.2.840.113549.1.1.1'
const EXT_BASIC_CONSTRAINTS = '2.5.29.19'
const EXT_KEY_USAGE = '2.5.29.15'
const EXT_SUBJECT_KEY_ID = '2.5.29.14'
const EXT_AUTHORITY_KEY_ID = '2.5.29.35'
const EXT_PROXY_CERT_INFO = '1.3.6.1.5.5.7.1.14'

function derError (m) { return new Error('DER: ' + m) }

// [tag, content start, end, header start]
function tlv (b, off) {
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

function kids (b, start, end) {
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

function oidText (b) {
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

function signedBig (bytes) {
  if (bytes.length === 0) return 0n
  let v = 0n
  for (const x of bytes) v = (v << 8n) | BigInt(x)
  if (bytes[0] & 0x80) v -= 1n << BigInt(8 * bytes.length)
  return v
}

function derInt (b, item) {
  const [tag, s, e] = item
  if (tag !== 0x02 || s === e) throw derError('not an INTEGER')
  if (e - s > 1 && ((b[s] === 0x00 && !(b[s + 1] & 0x80)) || (b[s] === 0xff && (b[s + 1] & 0x80)))) throw derError('INTEGER not minimal')
  return signedBig(b.subarray(s, e))
}

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
function derTime (b, item) {
  const [tag, s, e] = item
  const text = b.subarray(s, e).toString('latin1')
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

// The parts of one X.509 certificate this checker needs, as cs_token.py's Cert reads them.
export function parseCertDer (der) {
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

function extension (f, oid, val) {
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
// X509_check_ca() == 1, which is what node's x509.ca reports.
const isCa = (f) => kuAllows(f, 0x04) && f.bcPresent && f.bcCa
const isRsa = (f) => f.keyOid === RSA_ENCRYPTION
const rsaBits = (f) => (isRsa(f) ? f.n.toString(2).length : 0)

// X509_check_issued(parent, child) == X509_V_OK, with the names compared byte for byte.
function issued (c, p) {
  if (!c.issuerName.equals(p.subjectName)) return false
  if (c.akidKeyid !== null && p.skid !== null && !c.akidKeyid.equals(p.skid)) return false
  if (c.akidSerial !== null && c.akidSerial !== p.serial) return false
  if (c.akidDirnames && c.akidDirnames.length && !c.akidDirnames[0].equals(p.issuerName)) return false
  if (!isRsa(p) || !CERT_SIGNATURE_ALGORITHMS.includes(c.signatureAlgorithm)) return false
  return c.proxy ? kuAllows(p, 0x80) : kuAllows(p, 0x04)
}

// RSA PKCS#1 v1.5, by integer arithmetic, as cs_token.py does it. The key limits are OpenSSL's: a
// modulus of at most 16384 bits, a public exponent of at most 64 bits once the modulus passes 3072
// bits, and an odd exponent from 3 up to the modulus.
const DIGEST_INFO = {
  sha256: Buffer.from('3031300d060960864801650304020105000420', 'hex'),
  sha384: Buffer.from('3041300d060960864801650304020205000430', 'hex'),
  sha512: Buffer.from('3051300d060960864801650304020305000440', 'hex')
}
const HASH_OF = { '1.2.840.113549.1.1.11': 'sha256', '1.2.840.113549.1.1.12': 'sha384', '1.2.840.113549.1.1.13': 'sha512' }
const bitLength = (x) => (x > 0n ? x.toString(2).length : 0)

function modPow (b, e, m) {
  let r = 1n
  b %= m
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m
    e >>= 1n
    b = (b * b) % m
  }
  return r
}

export function usableRsaKey (n, e) {
  const nb = bitLength(n)
  return nb <= 16384 && e >= 3n && (e & 1n) === 1n && e < n && !(nb > 3072 && bitLength(e) > 64)
}

export function rsaPkcs1Verify (n, e, hashName, message, signature) {
  if (!usableRsaKey(n, e)) return false
  const k = Math.ceil(bitLength(n) / 8)
  if (signature.length !== k) return false
  const sNum = BigInt('0x' + (signature.length ? signature.toString('hex') : '0'))
  if (sNum >= n) return false
  const em = Buffer.from(modPow(sNum, e, n).toString(16).padStart(k * 2, '0'), 'hex')
  const t = Buffer.concat([DIGEST_INFO[hashName], createHash(hashName).update(message).digest()])
  if (k < t.length + 11) return false
  return em.equals(Buffer.concat([Buffer.from([0, 1]), Buffer.alloc(k - t.length - 3, 0xff), Buffer.from([0]), t]))
}

// A certificate as the strict reading sees it, and as node:crypto sees it when node can read it.
// When both read an RSA key they must read the same key. Node, where it can read the certificates,
// checks every signature a second time; a signature either check refuses is refused.
function parseCert (bytes) {
  const fields = parseCertDer(bytes)
  let node = null
  try {
    const x = new X509Certificate(bytes)
    if (x.raw.length === bytes.length) node = x
  } catch {
    node = null
  }
  if (node && isRsa(fields)) {
    let jwk
    try {
      jwk = node.publicKey.export({ format: 'jwk' })
    } catch {
      jwk = null
    }
    if (jwk) {
      const n = BigInt('0x' + Buffer.from(jwk.n, 'base64url').toString('hex'))
      const e = BigInt('0x' + Buffer.from(jwk.e, 'base64url').toString('hex'))
      if (n !== fields.n || e !== fields.e) throw new Error('node and the strict reading disagree on the key')
    } else node = null
  }
  return { fields, node }
}

function within (cert, now) {
  return cert.fields.notBefore <= now.getTime() && now.getTime() <= cert.fields.notAfter
}

function signedBy (child, parent) {
  const c = child.fields
  const p = parent.fields
  if (!CERT_SIGNATURE_ALGORITHMS.includes(c.signatureAlgorithm) || !isRsa(p)) return false
  if (!issued(c, p) || !c.outerAlg.equals(c.innerAlg)) return false
  if (!rsaPkcs1Verify(p.n, p.e, HASH_OF[c.signatureAlgorithm], c.tbs, c.signature)) return false
  if (child.node && parent.node) {
    try {
      return child.node.verify(parent.node.publicKey)
    } catch {
      return false
    }
  }
  return true
}

export function verifyToken (token, { rootPem, now = new Date(), skewSeconds = 60 } = {}) {
  if (!rootPem) throw new Error('verifyToken needs the pinned root certificate (rootPem)')
  const errors = []
  let t
  try {
    t = decodeToken(token)
  } catch (e) {
    return { ok: false, errors: ['undecodable'], detail: e.message }
  }
  const { header, payload, signature, signingInput } = t
  if (header.alg !== 'RS256') errors.push('alg_not_rs256')

  const root = parseCert(pemToDer(rootPem))
  let certs = []
  if (!Array.isArray(header.x5c) || header.x5c.length === 0) {
    errors.push('no_x5c')
  } else {
    try {
      certs = header.x5c.map((b) => {
        if (typeof b !== 'string' || !B64.test(b)) throw new Error('x5c entry is not base64')
        return parseCert(Buffer.from(b, 'base64'))
      })
    } catch {
      errors.push('x5c_unparsable')
      certs = []
    }
  }

  if (certs.length) {
    for (let i = 0; i + 1 < certs.length; i++) {
      if (!signedBy(certs[i], certs[i + 1])) errors.push('chain_broken_at_' + i)
    }
    const last = certs[certs.length - 1]
    const lastIsRoot = Buffer.compare(last.fields.der, root.fields.der) === 0
    if (!lastIsRoot && !signedBy(last, root)) errors.push('untrusted_root')
    if (!signedBy(root, root)) errors.push('pinned_root_not_self_signed')
    const all = lastIsRoot ? certs : [...certs, root]
    for (const c of all) {
      if (!within(c, now)) errors.push('certificate_out_of_time')
    }
    for (let i = 1; i < certs.length; i++) {
      if (!isCa(certs[i].fields)) errors.push('issuer_not_a_ca_at_' + i)
    }
    for (const c of all) {
      if (!CERT_SIGNATURE_ALGORITHMS.includes(c.fields.signatureAlgorithm)) errors.push('signature_algorithm_not_allowed')
      if (rsaBits(c.fields) < MIN_RSA_BITS || !usableRsaKey(c.fields.n, c.fields.e)) errors.push('key_not_rsa_2048')
    }
    const leaf = certs[0]
    if (isCa(leaf.fields)) errors.push('leaf_is_a_ca')
    const leafRsa = isRsa(leaf.fields)
    if (!leafRsa) errors.push('leaf_key_not_rsa')
    let good = leafRsa && rsaPkcs1Verify(leaf.fields.n, leaf.fields.e, 'sha256', signingInput, signature)
    if (good && leaf.node) {
      try {
        good = rsaVerify('sha256', signingInput, leaf.node.publicKey, signature)
      } catch {
        good = false
      }
    }
    if (!good) errors.push('bad_signature')
  }

  const nowS = Math.floor(now.getTime() / 1000)
  if (typeof payload.exp !== 'number') errors.push('no_exp')
  else if (nowS > payload.exp + skewSeconds) errors.push('expired')
  if (typeof payload.nbf === 'number' && nowS + skewSeconds < payload.nbf) errors.push('not_yet_valid')
  if (typeof payload.iat === 'number' && payload.iat > nowS + skewSeconds) errors.push('issued_in_the_future')
  if (payload.iss !== ISSUER) errors.push('wrong_issuer')

  return { ok: errors.length === 0, errors: [...new Set(errors)], header, payload }
}

const field = (o, k) => (isObject(o) ? o[k] : undefined)

export function summary (p) {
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

export function checkClaimAttestation ({ report, attestorAddress, rootPem, imageDigests, audience = RECLAIM_AUDIENCE, now = new Date() }) {
  if (report === undefined || report === null || report.length === 0) {
    return { ok: false, errors: ['no_attestation'] }
  }
  if (typeof attestorAddress !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(attestorAddress)) {
    return { ok: false, errors: ['no_signer_address'] }
  }
  const v = verifyToken(report, { rootPem, now })
  const errors = [...v.errors]
  const p = v.payload || {}
  const s = summary(p)

  const auds = Array.isArray(s.aud) ? s.aud : [s.aud]
  if (!auds.includes(audience)) errors.push('wrong_audience')

  const nonces = Array.isArray(s.eat_nonce) ? s.eat_nonce : (typeof s.eat_nonce === 'string' ? [s.eat_nonce] : [])
  const want = 'attestor_public_key:' + attestorAddress.toLowerCase()
  if (!nonces.some((n) => typeof n === 'string' && n.toLowerCase() === want)) errors.push('nonce_does_not_name_the_signer')

  if (s.swname !== 'CONFIDENTIAL_SPACE') errors.push('not_confidential_space')
  if (s.dbgstat !== 'disabled-since-boot') errors.push('debugging_not_disabled')
  if (!HARDWARE.includes(s.hwmodel)) errors.push('unknown_hardware')
  if (!Array.isArray(s.support_attributes) || !s.support_attributes.includes('STABLE')) errors.push('not_the_stable_production_image')
  if (!Array.isArray(imageDigests) || typeof s.image_digest !== 'string' || !imageDigests.includes(s.image_digest)) errors.push('image_not_allowed')

  return { ok: errors.length === 0, errors: [...new Set(errors)], claims: s }
}
