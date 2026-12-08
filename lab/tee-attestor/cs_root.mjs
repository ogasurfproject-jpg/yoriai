// YORIAI lab: Google's Confidential Space root certificate, pinned, and fetched again to compare.
//
// confidential_space_root.crt is the file Google served from root_ca_uri on 2026-12-08 (fetched on
// the maintainer's Mac, 00:19 UTC), byte for byte. A Confidential Space token (token_type PKI) is
// checked against it. Its DER encoding has
//
//   SHA-256 148b293821bb0c6a317f413c8ba475814091cb22d49b9e3c94198db8e8f86c39
//   SHA-1   b95120742c24e3aa34042e1c3ba3aad28b212321
//
// The SHA-1 is the fingerprint Google prints on "Access resources not managed by Google Cloud IAM"
// in the Confidential Space documentation. Google says the root rotates every 10 years; this one is
// valid from 2024-01-19 to 2034-01-16.
//
// fetchRoot() asks Google's PKI token validation endpoint for root_ca_uri and downloads that file, so
// a run somewhere else (GitHub's runners) can say whether it got the same certificate.
//
//   node lab/tee-attestor/cs_root.mjs           prints the pin, fetches, compares
//   node lab/tee-attestor/cs_root.mjs --pinned  prints the pin only (no network)

import { createHash, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

export const PKI_ENDPOINT = 'https://confidentialcomputing.googleapis.com/.well-known/attestation-pki-root'
export const PINNED_FILE = join(HERE, 'confidential_space_root.crt')
export const PINNED_FILE_SHA256 = '1e9f82db6b86371f80913f246049516a9dc333e28fb1bf3e343d3459347e0d11'
export const PINNED_DER_SHA256 = '148b293821bb0c6a317f413c8ba475814091cb22d49b9e3c94198db8e8f86c39'
export const PINNED_DER_SHA1 = 'b95120742c24e3aa34042e1c3ba3aad28b212321'
export const PINNED_SUBJECT_CN = 'Confidential Space Root CA'

const hex = (alg, b) => createHash(alg).update(b).digest('hex')

function pemBlocks (bytes) {
  return (bytes.toString('latin1').match(/-----BEGIN CERTIFICATE-----/g) || []).length
}

// One certificate, PEM or DER. A file with more than one certificate is refused rather than read as
// its first one.
export function parseRoot (bytes) {
  const blocks = pemBlocks(bytes)
  if (blocks > 1) throw new Error('more than one certificate in the file')
  const cert = new X509Certificate(bytes)
  return {
    cert,
    pem: cert.toString(),
    der_sha256: hex('sha256', cert.raw),
    der_sha1: hex('sha1', cert.raw),
    file_sha256: hex('sha256', bytes),
    form: blocks === 1 ? 'pem' : 'der',
    subject: cert.subject,
    valid_from: cert.validFromDate.toISOString(),
    valid_to: cert.validToDate.toISOString()
  }
}

export function matchesPin (r) {
  return r.der_sha256 === PINNED_DER_SHA256 && r.der_sha1 === PINNED_DER_SHA1
}

// The pinned root, refused if the file is not the pinned certificate.
export function readPinnedRoot () {
  const bytes = readFileSync(PINNED_FILE)
  const r = parseRoot(bytes)
  if (r.file_sha256 !== PINNED_FILE_SHA256 || !matchesPin(r)) {
    throw new Error('confidential_space_root.crt is not the pinned certificate')
  }
  return r
}

export async function fetchRoot ({ timeoutMs = 30000 } = {}) {
  const r1 = await fetch(PKI_ENDPOINT, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' })
  const wellKnown = await r1.text()
  if (!r1.ok) throw new Error('the PKI endpoint answered ' + r1.status)
  const uri = JSON.parse(wellKnown).root_ca_uri
  if (typeof uri !== 'string' || !uri.startsWith('https://')) throw new Error('no https root_ca_uri in the answer')
  const r2 = await fetch(uri, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' })
  const bytes = Buffer.from(await r2.arrayBuffer())
  if (!r2.ok) throw new Error('root_ca_uri answered ' + r2.status)
  const r = parseRoot(bytes)
  return {
    endpoint: PKI_ENDPOINT,
    well_known: wellKnown,
    well_known_sha256: hex('sha256', Buffer.from(wellKnown, 'utf8')),
    root_ca_uri: uri,
    file_b64: bytes.toString('base64'),
    file_sha256: r.file_sha256,
    form: r.form,
    der_sha256: r.der_sha256,
    der_sha1: r.der_sha1,
    subject: r.subject,
    valid_from: r.valid_from,
    valid_to: r.valid_to,
    same_file_as_pinned: r.file_sha256 === PINNED_FILE_SHA256,
    matches_pin: matchesPin(r)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pin = readPinnedRoot()
  console.log('pinned  der_sha256=' + pin.der_sha256 + ' der_sha1=' + pin.der_sha1 + ' file_sha256=' + pin.file_sha256)
  console.log('        ' + pin.subject.replace(/\n/g, ', ') + '  ' + pin.valid_from + ' .. ' + pin.valid_to)
  if (!process.argv.includes('--pinned')) {
    const f = await fetchRoot()
    console.log('fetched root_ca_uri=' + f.root_ca_uri)
    console.log('        der_sha256=' + f.der_sha256 + ' der_sha1=' + f.der_sha1 + ' file_sha256=' + f.file_sha256 + ' form=' + f.form)
    console.log(f.matches_pin ? 'CS_ROOT_MATCHES_PIN' : 'CS_ROOT_DIFFERS_FROM_PIN')
    process.exit(f.matches_pin ? 0 : 1)
  }
}
