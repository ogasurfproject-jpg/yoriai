# TEE attestor lab

A test bench, on the branch `lab/tee-attestor` only, for giving YORIAI's witness records a hardware
attestation.

## Why

A `yoriai-witness-v1` record (WITNESS.md) is signed by an attestor of Reclaim Protocol, and a reader
has to trust that one attestor. Reclaim's own `attestor-core` has a branch, `tee-attestor`, that runs
the attestor in Google Confidential Space and attaches a token signed by Google to every claim answer
(`signatures.claimAttestation`): which image is running, on which hardware, with debugging off, and
the address of the key the attestor signs with.

On 2026-12-08 YORIAI's probe made one claim through each port of Reclaim's public attestor
(`wss://attestor.reclaimprotocol.org/ws` and `:444/ws`). Both answered and signed, and neither answer
carried an attestation. `fixtures/reclaim_public_443_claim_answer.b64` is the answer from port 443,
as received.

As published, the `tee-attestor` branch loads a signing key that the operator generated and stored in
Secret Manager. Whoever generated it can sign outside the enclave with the same address, and the token
is cached for minutes and is the same for every claim in that time, so it can be copied onto such a
signature. The fork `ogasurfproject-jpg/attestor-core`, branch `yoriai/ephemeral-signing-key`, creates
the key inside the enclave at every boot and never stores or logs it, fixes `ENCLAVE_MODE` in the image,
and stops the deployer from turning on debug logging or turning off the BGP checks. Its
`docs/gcp-confidential-space.md` says what changed and what a checker must require. `FORK_COMMIT` is
the commit this lab runs.

## What the lab checks

`run_lab.mjs` runs two attestors from the fork on the runner, outside any enclave, with throwaway keys:

- A, with `mock_attestation.mjs` standing in for the Confidential Space launcher, so A holds a token
  made from a throwaway certificate chain (`make_test_pki.sh`) naming A's address;
- B, with nothing standing in, so B holds no token.

Then it makes one claim about `https://example.com/` through each, with `@reclaimprotocol/attestor-core`
5.2.0, the client YORIAI's witness uses, and reads the raw answers (`wire.mjs`; that client does not
keep `claimAttestation`). It expects:

- the client works with the fork's attestor (5.0.5 with the TEE parts);
- A's answer carries `claimAttestation` of type `gcp`, the token A was given, byte for byte, and A's
  address signs;
- the checker (`cs_token.mjs`) accepts A's claim, refuses A's token for any other signer, and refuses
  B's claim as unattested;
- the checker refuses the public attestor's answer in `fixtures/` as unattested;
- the checker refuses a token whose nonce names another address, with debugging on, from an image that
  is not the STABLE production one, from an image not allowed, not from Confidential Space, on unknown
  hardware, for another audience, from another issuer, expired, signed by an outsider chain, with the
  intermediate left out, signed by a CA certificate, with `alg` none, or changed after signing.

The fork's own test of the enclave key (`src/tests/tee-ephemeral-key.test.ts`) runs in the same job.

## What it does not check

Google's root certificate, a token Google signed, and the hardware. The lab's chain stands in for
Google's. Those come with the first deployment in Confidential Space, when the root is pinned from
Google's published certificate. BGP checks are off on the runner so the run does not depend on a feed.

## Files

| File | What it is |
|---|---|
| `cs_token.mjs` | The checker: a Confidential Space token (PKI, RS256, `x5c` to a pinned root) and the rule that ties it to one claim's signer. `node:crypto` only. |
| `wire.mjs` | Reads `claimAttestation` out of the attestor's raw answer. |
| `run_lab.mjs` | The lab. `--checker-only` runs the fixture and the token cases without attestors. |
| `make_test_pki.sh` | The throwaway chain. |
| `mock_attestation.mjs` | Stands in for the launcher inside attestor A (`--import`). |
| `fixtures/reclaim_public_443_claim_answer.b64` | The public attestor's answer, 2026-12-08. |
| `FORK_COMMIT` | The fork commit the lab runs. |

## Run it

```
cd lab/tee-attestor && npm ci && bash make_test_pki.sh /tmp/pki
node run_lab.mjs --checker-only --fork <fork checkout> --pki /tmp/pki --out /tmp/lab_report.json
```

Without `--checker-only` it also runs the attestors, which needs a checkout of the fork at
`FORK_COMMIT` with `npm ci` and `npm run download:zk-files` done, and network access to example.com.

## License

This folder is Apache-2.0, like the repository. The fork is AGPL-3.0; the lab's job fetches it and runs
it, and nothing of it is copied into this repository.
