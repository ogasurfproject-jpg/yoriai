// YORIAI lab: loaded with --import into the fork's attestor, in place of the Confidential Space
// launcher. When the attestor asks for its attestation, it gets the token the lab made from a
// throwaway chain (run_lab.mjs). Everything after that is the fork's own code: the attestor attaches
// the token to its claim answer as signatures.claimAttestation, as it would inside the enclave.
//
// Needs node's --experimental-test-module-mocks, and two variables:
//   YORIAI_LAB_FORK_DIR    the fork checkout the attestor runs from
//   YORIAI_LAB_TOKEN_FILE  the token to hand out

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock } from 'node:test'
import { pathToFileURL } from 'node:url'

const forkDir = process.env.YORIAI_LAB_FORK_DIR
const tokenFile = process.env.YORIAI_LAB_TOKEN_FILE
if (!forkDir || !tokenFile) {
  throw new Error('mock_attestation: YORIAI_LAB_FORK_DIR and YORIAI_LAB_TOKEN_FILE are required')
}
const report = new Uint8Array(readFileSync(tokenFile))

mock.module(pathToFileURL(join(forkDir, 'src/server/tee/attestation-generate.ts')).href, {
  namedExports: {
    generateAttestationJwt: async () => report,
    startAttestationRefresh: async () => {},
    stopAttestationRefresh: () => {},
    getCachedAttestationJwt: () => report,
    makeClaimAttestation: () => ({ type: 'gcp', report })
  }
})
