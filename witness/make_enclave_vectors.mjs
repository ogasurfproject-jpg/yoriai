// YORIAI: makes the records of WITNESS.md section 13 in vectors/witness-v1.json (attestors in an enclave).
//
//   node witness/make_enclave_vectors.mjs vectors/witness-v1.json
//
// Needs Node 20 or later and openssl; no npm packages. It takes two records from the vectors that already
// hold (a model provider's reply, case 0, and a call to the service, section 12), gives each a new claim
// time inside a throwaway certificate chain's validity, signs them again with a throwaway attestor key, and
// attaches tokens shaped like Google Confidential Space's (PKI, RS256, x5c) from that chain: one that names
// the key, and others that each get one thing wrong. Tokens are checked at the time they say Google issued
// them (iat), not at the claim time. A second throwaway chain shaped like Intel Trust Authority's (RSA 3072,
// certificates signed with SHA-512) signs tokens shaped like Intel's (PS384 or RS256, kid the signing
// certificate's SHA-384), which records carry beside Google's for an entry that names Intel's root; and
// RSASSA-PSS known answers come from node's OpenSSL. Every check result in the file is the Python
// checker's; the JavaScript checker must give the same. The chains and the keys live for one run; only their
// public parts and the signed records go into the vectors.

import { execFileSync } from 'node:child_process'
import { constants as cryptoConstants, createHash, createPrivateKey, createPublicKey, sign as rsaSign, verify as rsaVerify, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { checkServiceWitness, checkWitness, claimSignData, eip191Digest, keccak256, recoverAddress } from '../js/witness.js'
import { ENCLAVE_KIND, HARDWARE, ISSUER, ITA_ENCLAVE_KIND, RECLAIM_AUDIENCE, rootSha256 } from '../js/enclave.js'
import { measure } from '../js/measure.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const file = process.argv[2] || join(ROOT, 'vectors', 'witness-v1.json')
const doc = JSON.parse(readFileSync(file, 'utf8'))

// ---------- secp256k1, enough to sign ----------
const P = 2n ** 256n - 2n ** 32n - 977n
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n]
const mod = (a, m) => ((a % m) + m) % m
function inv (a, m) {
  let [r0, r1, s0, s1] = [mod(a, m), m, 1n, 0n]
  while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1] }
  return mod(s0, m)
}
function add (p1, p2) {
  if (!p1) return p2
  if (!p2) return p1
  if (p1[0] === p2[0] && mod(p1[1] + p2[1], P) === 0n) return null
  const l = p1[0] === p2[0] ? mod(3n * p1[0] * p1[0] * inv(2n * p1[1], P), P) : mod((p2[1] - p1[1]) * inv(p2[0] - p1[0], P), P)
  const x = mod(l * l - p1[0] - p2[0], P)
  return [x, mod(l * (p1[0] - x) - p1[1], P)]
}
function mul (k, pt) {
  let r = null
  for (; k > 0n; k >>= 1n) { if (k & 1n) r = add(r, pt); pt = add(pt, pt) }
  return r
}
const big = (b) => BigInt('0x' + Buffer.from(b).toString('hex'))
const hex32 = (x) => x.toString(16).padStart(64, '0')
function keyFrom (label) {
  const d = mod(big(createHash('sha256').update('yoriai-witness-v1 section 13 vectors: ' + label).digest()), N - 1n) + 1n
  const pub = mul(d, G)
  const address = '0x' + Buffer.from(keccak256(Buffer.from(hex32(pub[0]) + hex32(pub[1]), 'hex'))).subarray(12).toString('hex')
  return { d, address }
}
function signDigest (d, digest) {
  const z = big(digest)
  for (let i = 0; ; i++) {
    const k = mod(big(createHash('sha256').update(hex32(d) + Buffer.from(digest).toString('hex') + i).digest()), N)
    if (k === 0n) continue
    const R = mul(k, G)
    const r = mod(R[0], N)
    if (r === 0n) continue
    let s = mod(inv(k, N) * (z + r * d), N)
    if (s === 0n) continue
    let rec = Number(R[1] & 1n) | (R[0] >= N ? 2 : 0)
    if (s > N / 2n) { s = N - s; rec ^= 1 }
    return '0x' + hex32(r) + hex32(s) + (27 + rec).toString(16)
  }
}
function signClaim (record, key) {
  const digest = eip191Digest(claimSignData(record.claim))
  const signature = signDigest(key.d, digest)
  if (recoverAddress(digest, Buffer.from(signature.slice(2), 'hex')) !== key.address) throw new Error('signature does not recover')
  return { ...record, signature, signer: key.address }
}

// ---------- a throwaway chain shaped like Google's ----------
const dir = mkdtempSync(join(tmpdir(), 'yoriai-enclave-vectors-'))
const ssl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
writeFileSync(join(dir, 'ca.ext'), 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n')
writeFileSync(join(dir, 'leaf.ext'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n')
function root (name, cn) {
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '3650', '-keyout', name + '.key', '-out', name + '.pem', '-subj', '/CN=' + cn,
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
}
function issue (name, cn, issuer, ext) {
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-keyout', name + '.key', '-out', name + '.csr', '-subj', '/CN=' + cn)
  ssl('x509', '-req', '-sha256', '-days', '3650', '-in', name + '.csr', '-CA', issuer + '.pem', '-CAkey', issuer + '.key',
    '-set_serial', '0x' + createHash('sha256').update(name).digest('hex').slice(0, 16), '-extfile', ext, '-out', name + '.pem')
}
root('root', 'YORIAI witness vectors test root')
issue('int', 'YORIAI witness vectors test intermediate', 'root', 'ca.ext')
issue('leaf', 'YORIAI witness vectors test token signer', 'int', 'leaf.ext')
root('oroot', 'YORIAI witness vectors outsider root')
issue('oleaf', 'YORIAI witness vectors outsider token signer', 'oroot', 'leaf.ext')
const pem = (f) => readFileSync(join(dir, f), 'utf8')
const der64 = (f) => new X509Certificate(pem(f)).raw.toString('base64')
const notBefore = Math.ceil(new X509Certificate(pem('leaf.pem')).validFromDate.getTime() / 1000)
const notAfter = Math.floor(new X509Certificate(pem('leaf.pem')).validToDate.getTime() / 1000)

// ---------- a throwaway chain shaped like Intel Trust Authority's ----------
writeFileSync(join(dir, 'ica.ext'), 'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n')
writeFileSync(join(dir, 'ileaf.ext'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=digitalSignature,nonRepudiation,keyEncipherment,dataEncipherment\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n')
function iroot (name, cn) {
  ssl('req', '-x509', '-newkey', 'rsa:3072', '-nodes', '-sha512', '-days', '3650', '-keyout', name + '.key', '-out', name + '.pem', '-subj', '/CN=' + cn,
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
}
function iissue (name, cn, issuer, ext) {
  ssl('req', '-newkey', 'rsa:3072', '-nodes', '-sha512', '-keyout', name + '.key', '-out', name + '.csr', '-subj', '/CN=' + cn)
  ssl('x509', '-req', '-sha512', '-days', '3650', '-in', name + '.csr', '-CA', issuer + '.pem', '-CAkey', issuer + '.key',
    '-set_serial', '0x' + createHash('sha256').update(name).digest('hex').slice(0, 16), '-extfile', ext, '-out', name + '.pem')
}
iroot('iroot', 'YORIAI witness vectors test Intel-shaped root')
iissue('iint', 'YORIAI witness vectors test Intel-shaped signing CA', 'iroot', 'ica.ext')
iissue('ileaf', 'YORIAI witness vectors test Intel-shaped token signer', 'iint', 'ileaf.ext')
iroot('oiroot', 'YORIAI witness vectors outsider Intel-shaped root')
iissue('oileaf', 'YORIAI witness vectors outsider Intel-shaped token signer', 'oiroot', 'ileaf.ext')
const iNotBefore = Math.ceil(new X509Certificate(pem('ileaf.pem')).validFromDate.getTime() / 1000)
const iNotAfter = Math.floor(new X509Certificate(pem('ileaf.pem')).validToDate.getTime() / 1000)

const DIGEST = 'sha256:' + createHash('sha256').update('YORIAI witness vectors test image').digest('hex')
function token (address, over = {}, { key = 'leaf.key', x5c = ['leaf.pem', 'int.pem', 'root.pem'], iat } = {}) {
  const header = { alg: 'RS256', kid: 'yoriai-witness-vectors', typ: 'JWT', x5c: x5c.map(der64) }
  const payload = {
    aud: RECLAIM_AUDIENCE,
    iss: ISSUER,
    iat,
    nbf: iat,
    exp: iat + 3600,
    eat_nonce: ['attestor_public_key:' + address, 'attestor_cert_hash:' + '5e'.repeat(32)],
    hwmodel: 'GCP_AMD_SEV_SNP',
    swname: 'CONFIDENTIAL_SPACE',
    swversion: ['260800'],
    dbgstat: 'disabled-since-boot',
    secboot: true,
    submods: {
      container: { image_reference: 'europe-docker.pkg.dev/yoriai/attestor@' + DIGEST, image_digest: DIGEST, restart_policy: 'Never' },
      confidential_space: { support_attributes: ['LATEST', 'STABLE', 'USABLE'] }
    },
    ...over
  }
  const h = Buffer.from(JSON.stringify(header)).toString('base64url')
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return h + '.' + p + '.' + rsaSign('sha256', Buffer.from(h + '.' + p), pem(key)).toString('base64url')
}

const ITA_ISSUER = 'Intel Trust Authority'
const ITA_JKU = 'https://portal.trustauthority.intel.com/certs'
const kidOf = (certFile, alg) => createHash('sha384').update(new X509Certificate(pem(certFile)).raw).digest('hex') + '.' + alg
function itaToken (address, over = {}, { alg = 'PS384', key = 'ileaf.key', cert = 'ileaf.pem', iat, saltLength = 48, kid } = {}) {
  const header = { alg, jku: ITA_JKU, kid: kid === undefined ? kidOf(cert, alg) : kid, typ: 'JWT' }
  const payload = {
    aud: RECLAIM_AUDIENCE,
    iss: ITA_ISSUER,
    iat,
    nbf: iat,
    exp: iat + 300,
    eat_nonce: ['attestor_public_key:' + address, 'attestor_cert_hash:' + '5e'.repeat(32)],
    hwmodel: 'GCP_INTEL_TDX',
    swname: 'CONFIDENTIAL_SPACE',
    swversion: ['260800'],
    dbgstat: 'disabled-since-boot',
    secboot: true,
    submods: {
      container: { image_reference: 'europe-docker.pkg.dev/yoriai/attestor@' + DIGEST, image_digest: DIGEST, restart_policy: 'Never' },
      confidential_space: { support_attributes: ['LATEST', 'STABLE', 'USABLE'] }
    },
    ver: '2.0.0',
    attester_type: 'TDX',
    verifier_instance_ids: ['yoriai-witness-vectors'],
    ...over
  }
  const h = Buffer.from(JSON.stringify(header)).toString('base64url')
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const data = Buffer.from(h + '.' + p)
  let sig = Buffer.alloc(0)
  if (alg === 'PS384') sig = rsaSign('sha384', data, { key: pem(key), padding: cryptoConstants.RSA_PKCS1_PSS_PADDING, saltLength })
  else if (alg === 'RS256') sig = rsaSign('sha256', data, pem(key))
  return h + '.' + p + '.' + sig.toString('base64url')
}
const ix5c = ['ileaf.pem', 'iint.pem', 'iroot.pem'].map(der64)

// ---------- the records ----------
const T = notBefore + 600 // the claim time
const enclaveKey = keyFrom('the enclave attestor key')
const otherKey = keyFrom('a key outside any enclave')
const testAttestor = doc.test_attestor.toLowerCase()
const base = doc.cases[0]
const svcBase = doc.service.cases.find((c) => c.checks.every(([, ok]) => ok))
const withTime = (record) => ({ ...record, claim: { ...record.claim, timestampS: T } })
const plain = signClaim(withTime(base.record), enclaveKey)
const att = (report, type = 'gcp') => ({ type, report })
const good = token(enclaveKey.address, {}, { iat: T - 120 })

const enclave = {
  kind: ENCLAVE_KIND,
  operator: 'test',
  root_pem: pem('root.pem'),
  root_sha256: rootSha256(pem('root.pem')),
  audience: RECLAIM_AUDIENCE,
  image_digests: [DIGEST],
  hardware: HARDWARE
}
const cases = []
function provider (name, note, record, { attestors = 'test', enclaves } = {}) {
  cases.push({ name, note, kind: 'provider', record, attestors, enclaves, endpoints: base.endpoints, expect: base.expect })
}
function service (name, note, record, { attestors, enclaves } = {}) {
  cases.push({ name, note, kind: 'service', record, attestors: attestors || svcBase.attestors, enclaves, endpoint: svcBase.endpoint })
}

provider('an attested key, not pinned', 'The signer is in no list; the token names it, from the listed image on confidential hardware, at the claim time.',
  { ...plain, attestation: att(good) })
provider('the same record without its attestation', 'Nothing places the key anywhere, and it is not pinned.', plain)
provider('an attestation that names another key', 'The token is good but names a different signer.',
  { ...plain, attestation: att(token(otherKey.address, {}, { iat: T - 120 })) })
provider('an image not on the list', 'Another container image.',
  { ...plain, attestation: att(token(enclaveKey.address, { submods: { container: { image_digest: 'sha256:' + '00'.repeat(32) }, confidential_space: { support_attributes: ['LATEST', 'STABLE', 'USABLE'] } } }, { iat: T - 120 })) })
provider('the debug image', 'Debugging on, and not the STABLE production image.',
  { ...plain, attestation: att(token(enclaveKey.address, { dbgstat: 'enabled', submods: { container: { image_digest: DIGEST }, confidential_space: { support_attributes: [] } } }, { iat: T - 120 })) })
provider('a token issued a day after the claim', 'Still holds: the record\'s time is the caller\'s word, and the key the token names never leaves the enclave, so the token shows where the signature was made whenever it was issued.',
  { ...plain, attestation: att(token(enclaveKey.address, {}, { iat: T + 86400 })) })
provider('a token issued after its certificates expired', 'The token\'s iat is a day past the leaf certificate\'s end.',
  { ...plain, attestation: att(token(enclaveKey.address, {}, { iat: notAfter + 86400 })) })
provider('a token issued before its certificates', 'The token\'s iat is a day before the chain was valid.',
  { ...plain, attestation: att(token(enclaveKey.address, {}, { iat: notBefore - 86400 })) })
provider('a token without iat', 'Nothing says when Google issued it.',
  { ...plain, attestation: att(token(enclaveKey.address, { iat: undefined }, { iat: T - 120 })) })
provider('a token whose exp comes before its iat', 'It ran out before it was issued.',
  { ...plain, attestation: att(token(enclaveKey.address, { exp: T - 120 - 3600 }, { iat: T - 120 })) })
provider('a token from another chain', 'Signed by a chain that does not end at the listed root.',
  { ...plain, attestation: att(token(enclaveKey.address, {}, { iat: T - 120, key: 'oleaf.key', x5c: ['oleaf.pem', 'oroot.pem'] })) })
provider('a token changed after signing', 'The payload no longer matches the signature.',
  { ...plain, attestation: att((() => { const [h, , s] = good.split('.'); const p = JSON.parse(Buffer.from(good.split('.')[1], 'base64url')); p.hwmodel = 'GCP_INTEL_TDX'; return h + '.' + Buffer.from(JSON.stringify(p)).toString('base64url') + '.' + s })()) })
provider('Intel TDX', 'The same, on the other confidential hardware the entry lists.',
  { ...plain, attestation: att(token(enclaveKey.address, { hwmodel: 'GCP_INTEL_TDX' }, { iat: T - 120 })) })
provider('an attestation of another type', 'A type this checker does not read.', { ...plain, attestation: att(good, 'aws-nitro') })
provider('an attestation not in its shape', 'The report is not a string.', { ...plain, attestation: { type: 'gcp', report: 7 } })
provider('a pinned signer with an attestation naming it', 'The key is pinned, and the token also names it: both hold.',
  { ...plain, attestation: att(good) }, { attestors: [enclaveKey.address] })
provider('a pinned signer with an attestation naming another key', 'The signature holds by the pin, but the record carries an attestation that does not hold for its signer.',
  { ...plain, attestation: att(token(otherKey.address, {}, { iat: T - 120 })) }, { attestors: [enclaveKey.address] })
provider('no enclave listed', 'The checker was given no enclave to check the token against.', { ...plain, attestation: att(good) }, { enclaves: [] })
provider('a root that is not the one its hash names', 'The entry\'s root_sha256 names another certificate.', { ...plain, attestation: att(good) },
  { enclaves: [{ ...enclave, root_sha256: '00'.repeat(32) }] })

// Intel Trust Authority's token beside Google's, under an entry that names Intel's root (cases say "ita").
const IT = T - 60 // when Intel issued its token in these records
if (IT <= iNotBefore || IT >= iNotAfter) throw new Error('the Intel-shaped chain is not valid at the token time')
const tdx = token(enclaveKey.address, { hwmodel: 'GCP_INTEL_TDX' }, { iat: T - 120 })
const both = (itaPart, report = tdx) => ({ type: 'gcp', report, ita: itaPart })
const itaGood = itaToken(enclaveKey.address, {}, { iat: IT })
const ita = (report, x5c = ix5c) => ({ report, x5c })
const enclaveIta = {
  ...enclave,
  hardware: ['GCP_INTEL_TDX'],
  ita: { root_pem: pem('iroot.pem'), root_sha256: rootSha256(pem('iroot.pem')), issuer: ITA_ISSUER }
}
const I = { enclaves: 'ita' }
provider('Intel\'s token beside Google\'s', 'The entry names Intel\'s root too: Google\'s token and Intel\'s (PS384, its kid the signing certificate) both name the key, from the listed image on TDX.',
  { ...plain, attestation: both(ita(itaGood)) }, I)
provider('an entry that asks for Intel\'s token, a record without it', 'Google\'s token holds, but the entry names Intel\'s root and the record carries no token from Intel.',
  { ...plain, attestation: att(tdx) }, I)
provider('Intel\'s token in RS256', 'Intel serves the same key for RS256; its kid ends .RS256.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, {}, { iat: IT, alg: 'RS256' }))) }, I)
provider('Intel\'s token naming another key', 'Intel\'s token is good but names a different signer.',
  { ...plain, attestation: both(ita(itaToken(otherKey.address, {}, { iat: IT }))) }, I)
provider('Intel\'s token from another chain', 'Signed by a certificate that does not lead to the listed Intel root.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, {}, { iat: IT, key: 'oileaf.key', cert: 'oileaf.pem' }), ['oileaf.pem', 'oiroot.pem'].map(der64))) }, I)
provider('Intel\'s token whose kid names another certificate', 'The kid is the SHA-384 of the signing CA, not of the certificate that signs.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, {}, { iat: IT, kid: kidOf('iint.pem', 'PS384') }))) }, I)
provider('Intel\'s token with a 32-byte salt', 'RSASSA-PSS with SHA-384 but a 32-byte salt; PS384 has a 48-byte one.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, {}, { iat: IT, saltLength: 32 }))) }, I)
provider('Intel\'s token changed after signing', 'The payload no longer matches the signature.',
  { ...plain, attestation: both(ita((() => { const [h, p, sg] = itaGood.split('.'); const q = JSON.parse(Buffer.from(p, 'base64url')); q.dbgstat = 'enabled'; return h + '.' + Buffer.from(JSON.stringify(q)).toString('base64url') + '.' + sg })())) }, I)
provider('Intel\'s token from another issuer', 'The iss is not the entry\'s issuer.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, { iss: 'https://example.com' }, { iat: IT }))) }, I)
provider('Intel\'s token for another image', 'Intel says another container image ran.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, { submods: { container: { image_digest: 'sha256:' + '00'.repeat(32) }, confidential_space: { support_attributes: ['STABLE'] } } }, { iat: IT }))) }, I)
provider('Intel\'s token for the debug image', 'Debugging on, by Intel\'s word, though Google\'s token says it is off.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, { dbgstat: 'enabled' }, { iat: IT }))) }, I)
provider('Intel\'s token issued after its certificate expired', 'Its iat is a day past the Intel-shaped signing certificate\'s end.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, {}, { iat: iNotAfter + 86400 }))) }, I)
provider('Intel\'s token without the certificates', 'The record keeps no certificate for Intel\'s key.',
  { ...plain, attestation: both(ita(itaGood, [])) }, I)
provider('Intel\'s token with alg none', 'No signature, and alg none.',
  { ...plain, attestation: both(ita(itaToken(enclaveKey.address, {}, { iat: IT, alg: 'none' }))) }, I)
provider('Intel\'s token not in its shape', 'The Intel part has no string report.',
  { ...plain, attestation: both({ report: 7, x5c: ix5c }) }, I)
provider('a bad Google token beside a good Intel token', 'Intel\'s token holds; Google\'s names another key. Both must hold.',
  { ...plain, attestation: both(ita(itaGood), token(otherKey.address, { hwmodel: 'GCP_INTEL_TDX' }, { iat: T - 120 })) }, I)
provider('an Intel root that is not the one its hash names', 'The entry\'s Intel root_sha256 names another certificate.',
  { ...plain, attestation: both(ita(itaGood)) }, { enclaves: [{ ...enclaveIta, ita: { ...enclaveIta.ita, root_sha256: '00'.repeat(32) } }] })
provider('Intel\'s token under an entry that does not name Intel', 'An entry without Intel\'s root reads Google\'s token only; the record\'s Intel token is not checked.',
  { ...plain, attestation: both(ita(itaToken(otherKey.address, {}, { iat: IT }))) }, { enclaves: [{ ...enclave, hardware: ['GCP_INTEL_TDX'] }] })

// Intel Trust Authority's token alone ({type: "ita", report, x5c}), from a boot whose one verifier is Intel's: only an
// entry of the Intel kind admits it, and its tokens name the hardware INTEL_TDX (cases say "ita_only").
const enclaveItaOnly = {
  ...enclave,
  kind: ITA_ENCLAVE_KIND,
  root_pem: pem('iroot.pem'),
  root_sha256: rootSha256(pem('iroot.pem')),
  issuer: ITA_ISSUER,
  hardware: ['INTEL_TDX']
}
const O = { enclaves: 'ita_only' }
const itaOnly = (report, x5c = ix5c) => ({ type: 'ita', report, x5c })
const itaTdx = (address = enclaveKey.address, over = {}, opts = {}) => itaToken(address, { hwmodel: 'INTEL_TDX', ...over }, { iat: IT, ...opts })
provider('Intel\'s token alone', 'A boot whose one verifier is Intel Trust Authority: the record carries Intel\'s token (PS384) and the certificates for its key, naming the signer, from the listed image on INTEL_TDX, under an entry of the Intel kind.',
  { ...plain, attestation: itaOnly(itaTdx()) }, O)
provider('Intel\'s token alone, in RS256', 'The same in RS256, as Intel\'s real tokens come.',
  { ...plain, attestation: itaOnly(itaTdx(enclaveKey.address, {}, { alg: 'RS256' })) }, O)
provider('Intel\'s token alone, under an entry that leaves hardware out', 'An entry of the Intel kind without hardware takes INTEL_TDX.',
  { ...plain, attestation: itaOnly(itaTdx()) }, { enclaves: [(({ hardware, ...e }) => e)(enclaveItaOnly)] })
provider('Intel\'s token alone, naming Google\'s hardware name', 'hwmodel GCP_INTEL_TDX is the name Google\'s tokens give; Intel\'s give INTEL_TDX.',
  { ...plain, attestation: itaOnly(itaToken(enclaveKey.address, {}, { iat: IT })) }, O)
provider('Intel\'s token alone, naming another key', 'Good, but it names a different signer.',
  { ...plain, attestation: itaOnly(itaTdx(otherKey.address)) }, O)
provider('Intel\'s token alone, from another chain', 'Signed by a certificate that does not lead to the listed Intel root.',
  { ...plain, attestation: itaOnly(itaTdx(enclaveKey.address, {}, { key: 'oileaf.key', cert: 'oileaf.pem' }), ['oileaf.pem', 'oiroot.pem'].map(der64)) }, O)
provider('Intel\'s token alone, for another image', 'Intel says another container image ran.',
  { ...plain, attestation: itaOnly(itaTdx(enclaveKey.address, { submods: { container: { image_digest: 'sha256:' + '00'.repeat(32) }, confidential_space: { support_attributes: ['STABLE'] } } })) }, O)
provider('Intel\'s token alone, for the debug image', 'Debugging on, by Intel\'s word.',
  { ...plain, attestation: itaOnly(itaTdx(enclaveKey.address, { dbgstat: 'enabled' })) }, O)
provider('Intel\'s token alone, from another issuer', 'The iss is not the entry\'s issuer.',
  { ...plain, attestation: itaOnly(itaTdx(enclaveKey.address, { iss: 'https://example.com' })) }, O)
provider('Intel\'s token alone, issued after its certificate expired', 'Its iat is a day past the Intel-shaped signing certificate\'s end.',
  { ...plain, attestation: itaOnly(itaTdx(enclaveKey.address, {}, { iat: iNotAfter + 86400 })) }, O)
provider('Intel\'s token alone, without the certificates in shape', 'The attestation of type ita has no list x5c.',
  { ...plain, attestation: { type: 'ita', report: itaTdx() } }, O)
provider('Intel\'s token alone, under Google\'s entry', 'An entry of Google\'s kind does not read a record of type ita, even one that names Intel\'s root.',
  { ...plain, attestation: itaOnly(itaTdx()) }, { enclaves: [enclave, enclaveIta] })
provider('Google\'s token under an entry of the Intel kind', 'An entry of the Intel kind admits nothing but Intel\'s token alone.',
  { ...plain, attestation: att(tdx) }, O)
provider('Intel\'s token alone, an Intel root that is not the one its hash names', 'The entry\'s root_sha256 names another certificate.',
  { ...plain, attestation: itaOnly(itaTdx()) }, { enclaves: [{ ...enclaveItaOnly, root_sha256: '00'.repeat(32) }] })
provider('Intel\'s token alone, under both kinds of entry', 'Google\'s entry first, then the Intel kind: the Intel kind admits it.',
  { ...plain, attestation: itaOnly(itaTdx()) }, { enclaves: [enclave, enclaveItaOnly] })

const svcPlain = signClaim(withTime(svcBase.record), enclaveKey)
service('the service, through an attested key', 'A call to the measurement service (section 12), signed by the attested key.',
  { ...svcPlain, attestation: att(good) })
service('the service, through a key no one places', 'The same call without the attestation.', svcPlain)
service('the service, through a key Google and Intel both place', 'The call of section 12, with both tokens, under the entry that names Intel\'s root.',
  { ...svcPlain, attestation: both(ita(itaGood)) }, I)
service('the service, through a key Intel alone places', 'The call of section 12, with Intel\'s token alone, under an entry of the Intel kind.',
  { ...svcPlain, attestation: itaOnly(itaTdx()) }, O)

// ---------- expected results, from the Python checker; the JavaScript checker must agree ----------
writeFileSync(join(dir, 'cases.json'), JSON.stringify({ enclave, enclave_ita: enclaveIta, enclave_ita_only: enclaveItaOnly, test_attestor: testAttestor, cases }))
const py = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json, sys
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'python'))})
import yoriai_witness as yw
d = json.load(open(${JSON.stringify(join(dir, 'cases.json'))}))
out = []
for c in d['cases']:
    enclaves = [d['enclave']] if c.get('enclaves') is None else ([d['enclave_ita']] if c['enclaves'] == 'ita' else [d['enclave_ita_only']] if c['enclaves'] == 'ita_only' else c['enclaves'])
    att = [d['test_attestor']] if c['attestors'] == 'test' else c['attestors']
    if c['kind'] == 'service':
        r = yw.check_service_witness(c['record'], att, endpoint=c.get('endpoint'), enclaves=enclaves)
        out.append({'checks': [[n, ok] for n, ok, _ in r['checks']], 'finding': r['finding']})
    else:
        r = yw.check_witness(c['record'], att, c['expect'], c['endpoints'], enclaves=enclaves)
        out.append({'checks': [[n, ok] for n, ok, _ in r['checks']]})
print(json.dumps(out))
`], { encoding: 'utf8' }))
let differ = 0
cases.forEach((c, i) => {
  const enclaves = c.enclaves === undefined ? [enclave] : (c.enclaves === 'ita' ? [enclaveIta] : c.enclaves === 'ita_only' ? [enclaveItaOnly] : c.enclaves)
  const att = c.attestors === 'test' ? [testAttestor] : c.attestors
  const r = c.kind === 'service'
    ? checkServiceWitness(c.record, { attestors: att, endpoint: c.endpoint || null, measure, enclaves })
    : checkWitness(c.record, { attestors: att, expect: c.expect, endpoints: c.endpoints, enclaves })
  const js = { checks: r.checks.map(([n, ok]) => [n, ok]) }
  if (c.kind === 'service') js.finding = r.finding
  if (JSON.stringify(js) !== JSON.stringify(py[i])) { differ++; console.log('DIFFER', c.name, JSON.stringify(js), JSON.stringify(py[i])) }
  c.checks = py[i].checks
  if (c.kind === 'service') c.finding = py[i].finding
  if (c.enclaves === undefined) delete c.enclaves
})
if (differ) { rmSync(dir, { recursive: true, force: true }); console.log('ENCLAVE_VECTORS_FAILED ' + differ); process.exit(1) }

// SHA-2 known answers, from node:crypto (OpenSSL), for the hashes js/enclave.js writes out: the NIST
// messages and the lengths around each padding boundary.
const sha2 = []
const inputs = ['', 'abc', 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
  'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu'].map((t) => Buffer.from(t))
for (const n of [55, 56, 63, 64, 65, 111, 112, 119, 120, 127, 128, 129, 1000]) inputs.push(Buffer.from(Array.from({ length: n }, (_, i) => (i * 7 + 3) & 0xff)))
for (const alg of ['sha256', 'sha384', 'sha512']) for (const m of inputs) sha2.push([alg, m.toString('hex'), createHash(alg).update(m).digest('hex')])

// RSASSA-PSS known answers, from node:crypto (OpenSSL): [hash, n, e, message, signature, salt length to require,
// whether it verifies], all hex. A 3072-bit key (Intel's size) and a 2049-bit one, whose encoded message is a
// byte shorter than the modulus.
ssl('genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2049', '-out', 'k2049.key')
const pss = []
for (const kf of ['ileaf.key', 'k2049.key']) {
  const key = createPrivateKey(readFileSync(join(dir, kf)))
  const pub = createPublicKey(key)
  const jwk = pub.export({ format: 'jwk' })
  const n = Buffer.from(jwk.n, 'base64url').toString('hex')
  const e = Buffer.from(jwk.e, 'base64url').toString('hex')
  for (const [hash, salt] of [['sha384', 48], ['sha384', 0], ['sha256', 32], ['sha512', 64]]) {
    const msg = Buffer.from('yoriai-witness-v1 section 13 RSASSA-PSS ' + kf + ' ' + hash + ' ' + salt)
    const sig = rsaSign(hash, msg, { key, padding: cryptoConstants.RSA_PKCS1_PSS_PADDING, saltLength: salt })
    const flipped = Buffer.from(sig); flipped[flipped.length - 1] ^= 1
    const variants = [[msg, sig, salt], [Buffer.concat([msg, Buffer.from('.')]), sig, salt], [msg, flipped, salt], [msg, sig, salt === 48 ? 32 : 48]]
    for (const [m, sg, want] of variants) {
      const ok = rsaVerify(hash, m, { key: pub, padding: cryptoConstants.RSA_PKCS1_PSS_PADDING, saltLength: want }, sg)
      pss.push([hash, n, e, m.toString('hex'), sg.toString('hex'), want, ok])
    }
  }
}

const section = {
  about: 'WITNESS.md section 13: records signed by an attestor key that no list pins, carrying the token of an enclave (Google Confidential Space, PKI). The enclave entry here holds a throwaway test root; a real entry names Google\'s root, witness/confidential_space_root.crt. Each case is checked with check_witness (kind provider) or check_service_witness (kind service), against the pinned test_attestor (or the addresses the case lists) and the enclaves given (the entry below unless the case lists its own). For every case both checkers must give exactly the listed checks, in order. A case whose enclaves is "ita" is checked against enclave_ita instead: the same entry on Intel TDX that also names a throwaway root shaped like Intel Trust Authority\'s (RSA 3072, certificates signed with SHA-512), so its records must carry Intel\'s token too (PS384 or RS256, its kid the SHA-384 of the signing certificate, beside the certificates Intel serves for its key). A case whose enclaves is "ita_only" is checked against enclave_ita_only: an entry of the kind gcp-confidential-space-ita, for a boot whose one verifier is Intel Trust Authority, whose root is the Intel-shaped one and whose hardware is INTEL_TDX, the name Intel\'s tokens give; its records carry {type: "ita", report, x5c}, Intel\'s token alone. pss holds RSASSA-PSS answers from node\'s OpenSSL: [hash, n, e, message, signature, salt length to require, whether it verifies], all hex.',
  made_by: 'witness/make_enclave_vectors.mjs',
  sha2,
  pss,
  enclave,
  enclave_ita: enclaveIta,
  enclave_ita_only: enclaveItaOnly,
  cases
}
// The file is Python's json.dumps(indent=1, ensure_ascii=False): written back the same way, only the new
// member changes. Cases this file does not make (the last one, of section 3, written by hand) are kept after
// the ones it makes, with the sentence of about that tells of them.
rmSync(dir, { recursive: true, force: true })
execFileSync('python3', ['-I', '-c', [
  'import json, sys',
  'f = sys.argv[1]',
  'd = json.load(open(f, encoding="utf-8"))',
  'new = json.load(sys.stdin)',
  'old = d.get("enclave") or {}',
  'names = {c["name"] for c in new["cases"]}',
  'kept = [c for c in old.get("cases", []) if c["name"] not in names]',
  'new["cases"] += kept',
  'i = old.get("about", "").find(" The last case")',
  'new["about"] += old["about"][i:] if kept and i >= 0 else ""',
  'd["enclave"] = new',
  'open(f, "w", encoding="utf-8").write(json.dumps(d, indent=1, ensure_ascii=False) + "\\n")'
].join('\n'), file], { input: JSON.stringify(section) })
console.log('ENCLAVE_VECTORS_WRITTEN ' + cases.length + ' cases, the claim time ' + T + ', ' + file)
