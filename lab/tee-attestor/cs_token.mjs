// YORIAI lab: check a Google Confidential Space attestation token (token_type PKI), and the rule
// that ties one to an attestor's signature.
//
// Written from Google's public description of the token, with node:crypto only. Nothing here comes
// from attestor-core.
//
// verifyToken() checks the token itself: a compact JWS signed RS256 by the first certificate of its
// x5c header, each certificate issued and signed by the next, the chain ending at the root the caller
// pins (the last x5c entry is that root, or is issued and signed by it), every certificate and the
// token within their time, and the issuer.
//
// checkClaimAttestation() adds what makes the token say something about one claim: the audience, a
// nonce naming the address that signed the claim, the production Confidential Space image with
// debugging off, known confidential hardware, and an image digest the caller allows. A claim whose
// signer is not named by such a token, or that carries no token, is refused.

import { X509Certificate, verify as rsaVerify } from 'node:crypto'

export const ISSUER = 'https://confidentialcomputing.googleapis.com'
export const RECLAIM_AUDIENCE = 'https://reclaimprotocol.org'
export const HARDWARE = ['GCP_AMD_SEV', 'GCP_AMD_SEV_ES', 'GCP_AMD_SEV_SNP', 'GCP_INTEL_TDX']

const B64URL = /^[A-Za-z0-9_-]*$/
const B64 = /^[A-Za-z0-9+/]*={0,2}$/

function fromB64url (s) {
  if (typeof s !== 'string' || !B64URL.test(s)) throw new Error('not base64url')
  return Buffer.from(s, 'base64url')
}

export function decodeToken (token) {
  const text = typeof token === 'string' ? token : Buffer.from(token).toString('utf8')
  const parts = text.split('.')
  if (parts.length !== 3) throw new Error('not a compact JWS')
  return {
    header: JSON.parse(fromB64url(parts[0]).toString('utf8')),
    payload: JSON.parse(fromB64url(parts[1]).toString('utf8')),
    signature: fromB64url(parts[2]),
    signingInput: Buffer.from(parts[0] + '.' + parts[1], 'ascii')
  }
}

function within (cert, now) {
  return new Date(cert.validFrom) <= now && now <= new Date(cert.validTo)
}

function signedBy (child, parent) {
  try {
    return child.checkIssued(parent) && child.verify(parent.publicKey)
  } catch {
    return false
  }
}

export function verifyToken (token, { rootPem, now = new Date(), skewSeconds = 60 } = {}) {
  if (!rootPem) throw new Error('verifyToken needs the pinned root certificate (rootPem)')
  const errors = []
  let t
  try {
    t = decodeToken(token)
  } catch (e) {
    return { ok: false, errors: ['undecodable: ' + e.message] }
  }
  const { header, payload, signature, signingInput } = t
  if (header.alg !== 'RS256') errors.push('alg_not_rs256')

  const root = new X509Certificate(rootPem)
  let certs = []
  if (!Array.isArray(header.x5c) || header.x5c.length === 0) {
    errors.push('no_x5c')
  } else {
    try {
      certs = header.x5c.map((b) => {
        if (typeof b !== 'string' || !B64.test(b)) throw new Error('x5c entry is not base64')
        return new X509Certificate(Buffer.from(b, 'base64'))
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
    const lastIsRoot = Buffer.compare(last.raw, root.raw) === 0
    if (!lastIsRoot && !signedBy(last, root)) errors.push('untrusted_root')
    if (!signedBy(root, root)) errors.push('pinned_root_not_self_signed')
    for (const c of lastIsRoot ? certs : [...certs, root]) {
      if (!within(c, now)) errors.push('certificate_out_of_time')
    }
    for (let i = 1; i < certs.length; i++) {
      if (!certs[i].ca) errors.push('issuer_not_a_ca_at_' + i)
    }
    const leaf = certs[0]
    if (leaf.ca) errors.push('leaf_is_a_ca')
    if (leaf.publicKey.asymmetricKeyType !== 'rsa') errors.push('leaf_key_not_rsa')
    let good = false
    try {
      good = rsaVerify('sha256', signingInput, leaf.publicKey, signature)
    } catch {
      good = false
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

export function summary (p) {
  const sub = (p && p.submods) || {}
  return {
    iss: p && p.iss,
    aud: p && p.aud,
    iat: p && p.iat,
    exp: p && p.exp,
    eat_nonce: p && p.eat_nonce,
    hwmodel: p && p.hwmodel,
    swname: p && p.swname,
    dbgstat: p && p.dbgstat,
    image_digest: sub.container && sub.container.image_digest,
    support_attributes: sub.confidential_space && sub.confidential_space.support_attributes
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

  const auds = Array.isArray(p.aud) ? p.aud : [p.aud]
  if (!auds.includes(audience)) errors.push('wrong_audience')

  const nonces = Array.isArray(p.eat_nonce) ? p.eat_nonce : (typeof p.eat_nonce === 'string' ? [p.eat_nonce] : [])
  const want = 'attestor_public_key:' + attestorAddress.toLowerCase()
  if (!nonces.some((n) => typeof n === 'string' && n.toLowerCase() === want)) errors.push('nonce_does_not_name_the_signer')

  if (p.swname !== 'CONFIDENTIAL_SPACE') errors.push('not_confidential_space')
  if (p.dbgstat !== 'disabled-since-boot') errors.push('debugging_not_disabled')
  if (!HARDWARE.includes(p.hwmodel)) errors.push('unknown_hardware')
  const attrs = p.submods && p.submods.confidential_space && p.submods.confidential_space.support_attributes
  if (!Array.isArray(attrs) || !attrs.includes('STABLE')) errors.push('not_the_stable_production_image')
  const digest = p.submods && p.submods.container && p.submods.container.image_digest
  if (!Array.isArray(imageDigests) || !imageDigests.includes(digest)) errors.push('image_not_allowed')

  return { ok: errors.length === 0, errors: [...new Set(errors)], claims: summary(p) }
}
