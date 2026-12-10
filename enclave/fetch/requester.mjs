// SPDX-License-Identifier: Apache-2.0
// The requester's side (draft): check a boot before trusting it with a key, seal the key to it, and put a bundle
// together at the end. node only. The API key is read by the caller and passed in as bytes; this module never writes it.
import { canonicalBytes, KEM_SUITE, SECRET_INFO } from '../core/enclave_core.mjs'
import { seal } from '../core/hpke.mjs'
import { BUNDLE_FORMAT, checkBundle } from '../../js/enclave_fetch.js'

const BOOT_CHECKS = ['format', 'attestation', 'evidence', 'signatures', 'blocks']
// attestations: GET /tee/attestations; bootRecord: GET /records?from=0, first record; policy: as checkBundle takes it.
export async function checkBoot (attestations, bootRecord, policy) {
  const r = await checkBundle({ format: BUNDLE_FORMAT, attestation: attestations, records: [bootRecord] }, policy)
  const mine = r.checks.filter(([n]) => BOOT_CHECKS.includes(n))
  return { ok: mine.every(([, s]) => s === 'pass' || s === 'skip'), checks: mine }
}
// Seals an API key to a checked boot, for one provider only. Returns {suite, enc, ct} to send as wrapped_key.
export function sealKey (attestations, provider, keyBytes) {
  const s = seal(Buffer.from(attestations.keyset.kem, 'base64'), Buffer.from(SECRET_INFO), canonicalBytes({ boot: attestations.boot, purpose: 'api_key', provider }), keyBytes)
  return { suite: KEM_SUITE, enc: s.enc.toString('base64'), ct: s.ct.toString('base64') }
}
export function bundle ({ attestations, records, run, questions, endProof }) {
  return { format: BUNDLE_FORMAT, run, attestation: attestations, records, questions, end_proof: endProof }
}
