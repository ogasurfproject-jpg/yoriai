// YORIAI lab: Intel Trust Authority's root certificate, pinned, and fetched again to compare.
//
// Intel Trust Authority signs its attestation tokens (PS384, or RS256) with a key whose certificate chain
// it serves at https://portal.trustauthority.intel.com/certs, a JSON Web Key Set: each key's x5c holds the
// signing certificate, "Intel Trust Authority ATS Signing CA" and last "Intel Trust Authority Root CA",
// and each key's kid is the SHA-384 of the signing certificate, a dot and the algorithm.
// intel_trust_authority_root.crt is that root as Intel served it on 2026-12-08 (fetched in the
// maintainer's browser, 11:07 UTC), written as PEM. Its DER encoding has
//
//   SHA-256 7091e89e9a17b939edc01f0a87b0c3863f2242299bf3c0ffd5ee4a217ff74f5f
//
// RSA 3072, signed by itself with SHA-512, valid from 2024-11-27 to 2049-12-30.
//
// fetchItaRoot() downloads the key set, so a run somewhere else (GitHub's runners) can say whether it got
// the same root. A fetch that does not get through says so and is not a finding about the root.
//
//   node lab/tee-attestor/ita_root.mjs           prints the pin, fetches, compares
//   node lab/tee-attestor/ita_root.mjs --pinned  prints the pin only (no network)

import { createHash, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

export const ITA_CERTS_URL = 'https://portal.trustauthority.intel.com/certs'
export const PINNED_ITA_FILE = join(HERE, 'intel_trust_authority_root.crt')
export const PINNED_ITA_DER_SHA256 = '7091e89e9a17b939edc01f0a87b0c3863f2242299bf3c0ffd5ee4a217ff74f5f'
export const PINNED_ITA_SUBJECT_CN = 'Intel Trust Authority Root CA'

const hex = (alg, b) => createHash(alg).update(b).digest('hex')

export function readPinnedItaRoot () {
  const bytes = readFileSync(PINNED_ITA_FILE)
  if ((bytes.toString('latin1').match(/-----BEGIN CERTIFICATE-----/g) || []).length !== 1) throw new Error('not exactly one certificate in ' + PINNED_ITA_FILE)
  const cert = new X509Certificate(bytes)
  const r = { cert, der_sha256: hex('sha256', cert.raw), subject: cert.subject, valid_from: cert.validFromDate.toISOString(), valid_to: cert.validToDate.toISOString() }
  if (r.der_sha256 !== PINNED_ITA_DER_SHA256) throw new Error('intel_trust_authority_root.crt is not the pinned certificate: ' + r.der_sha256)
  return r
}

export async function fetchItaRoot () {
  const res = await fetch(ITA_CERTS_URL, { cache: 'no-store', headers: { accept: 'application/json' } })
  const body = Buffer.from(await res.arrayBuffer())
  const out = { url: ITA_CERTS_URL, status: res.status, date: res.headers.get('date'), body_bytes: body.length, body_sha256: hex('sha256', body) }
  if (res.status !== 200) return { ...out, error: 'HTTP ' + res.status }
  const set = JSON.parse(body.toString('utf8'))
  out.keys = set.keys.map((k) => {
    const certs = k.x5c.map((b) => Buffer.from(b, 'base64'))
    const last = new X509Certificate(certs[certs.length - 1])
    return {
      alg: k.alg,
      kid: k.kid,
      kid_names_the_signing_certificate: k.kid === hex('sha384', certs[0]) + '.' + k.alg,
      x5c_der_sha256: certs.map((c) => hex('sha256', c)),
      last_subject: last.subject,
      last_signs_itself: last.checkIssued(last) && last.verify(last.publicKey)
    }
  })
  const roots = [...new Set(out.keys.map((k) => k.x5c_der_sha256[k.x5c_der_sha256.length - 1]))]
  out.root_der_sha256 = roots
  out.matches_pin = roots.length === 1 && roots[0] === PINNED_ITA_DER_SHA256 && out.keys.every((k) => k.last_signs_itself)
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const p = readPinnedItaRoot()
  console.log(JSON.stringify({ pinned: { der_sha256: p.der_sha256, subject: p.subject, valid_from: p.valid_from, valid_to: p.valid_to } }, null, 1))
  if (!process.argv.includes('--pinned')) {
    let f
    try { f = await fetchItaRoot() } catch (e) { f = { error: String(e && e.message ? e.message : e) } }
    console.log(JSON.stringify({ fetched: f }, null, 1))
  }
}
