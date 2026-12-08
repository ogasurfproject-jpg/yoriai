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
and stops the deployer from turning on debug logging or turning off the BGP checks. It also runs without
OPRF when the operator uploads none of the three OPRF secrets (so the operator puts no secret in), builds
its image for linux/amd64 whatever the builder's platform, and pushes nothing unless a second build
matches the first. Its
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
  hardware, for another audience, from another issuer, expired, not yet valid, issued in the future,
  without `exp`, signed by an outsider chain or checked against another pinned root, with the
  intermediate left out, signed by a CA certificate or by a key the leaf does not hold, whose signer was
  certified with SHA-1 or holds a 1024-bit key, with `alg` none, changed after signing, without `x5c`,
  with a certificate that cannot be read or has bytes after it, or that is not a JWS of two JSON objects;
- `cs_token.py`, the same checker in Python with the standard library only (no OpenSSL), gives the same
  answer as `cs_token.mjs` on every one of those questions, error for error, and on 2,000 more tokens
  changed at random (`fuzz.mjs`: a character of the token, a bit inside one certificate, a certificate
  cut short or extended, odd claim values, odd headers, payloads that are not quite JSON);
- `confidential_space_root.crt` is the pinned root (below), and Google's PKI endpoint serves the same
  certificate to the GitHub runner.

The fork's own test of the enclave key (`src/tests/tee-ephemeral-key.test.ts`) runs in the same job.

## Google's root, pinned

A Confidential Space token of type PKI carries its certificate chain in `x5c`, and Google says to check
it against a root certificate downloaded beforehand from the `root_ca_uri` its PKI token validation
endpoint names (`https://confidentialcomputing.googleapis.com/.well-known/attestation-pki-root`), and
that the root rotates every 10 years. `confidential_space_root.crt` is that file, byte for byte as
Google served it on 2026-12-08 at 00:19:02 UTC to the maintainer's Mac:

| | |
|---|---|
| file SHA-256 | `1e9f82db6b86371f80913f246049516a9dc333e28fb1bf3e343d3459347e0d11` |
| certificate (DER) SHA-256 | `148b293821bb0c6a317f413c8ba475814091cb22d49b9e3c94198db8e8f86c39` |
| certificate (DER) SHA-1 | `b95120742c24e3aa34042e1c3ba3aad28b212321` |
| subject | `CN=Confidential Space Root CA, OU=Google Cloud, O=Google LLC, L=Mountain View, ST=California, C=US` |
| valid | 2024-01-19 22:10:50 UTC to 2034-01-16 22:10:49 UTC, RSA 4096, signed by itself with SHA-256 |

The same certificate, from three more places: the SHA-1 fingerprint Google prints on "Access resources
not managed by Google Cloud IAM" in the Confidential Space documentation; the copy `attestor-core`
carries in `src/server/utils/gcp-attestation.ts` (the same DER); and Google's endpoint again, from the
GitHub runner, on every run of this lab (`cs_root.mjs`, printed as `CS_ROOT_FETCHED`). A run that gets
another certificate fails.

## Intel Trust Authority's root, pinned

On Intel TDX, the fork also asks Intel Trust Authority for a token about the same boot, with the same
nonces. Intel signs its tokens with a key whose chain it serves at
`https://portal.trustauthority.intel.com/certs`, a JSON Web Key Set: each key's `x5c` holds the signing
certificate, "Intel Trust Authority ATS Signing CA" and last "Intel Trust Authority Root CA", and each
key's `kid` is the SHA-384 of the signing certificate, a dot and the algorithm (PS384 or RS256).
`intel_trust_authority_root.crt` is that root as Intel served it on 2026-12-08 at 11:07 UTC to the
maintainer's browser, written as PEM:

| | |
|---|---|
| certificate (DER) SHA-256 | `7091e89e9a17b939edc01f0a87b0c3863f2242299bf3c0ffd5ee4a217ff74f5f` |
| subject | `CN=Intel Trust Authority Root CA, O=Intel Corporation, L=Santa Clara, ST=CA, C=US` |
| valid | 2024-11-27 11:51:41 UTC to 2049-12-30 11:51:41 UTC, RSA 3072, signed by itself with SHA-512 |

Every run of this lab on GitHub fetches the key set again from the runner (`ita_root.mjs`, printed as
`ITA_ROOT_FETCHED`). A run that gets another root fails; a fetch that does not get through is printed
and is not a failure.

## What it does not check

A token Google signed, and the hardware. The lab's throwaway chain stands in for Google's below the
root. Those come with the first deployment in Confidential Space. BGP checks are off on the runner so
the run does not depend on a feed.

## Files

| File | What it is |
|---|---|
| `cs_token.mjs` | The checker: a Confidential Space token (PKI, RS256, `x5c` to a pinned root) and the rule that ties it to one claim's signer. Node, with `node:crypto` as a second check of every signature. |
| `cs_token.py` | The same checker in Python, standard library only. `--vectors`, `--root`, `--token`. |
| `cs_root.mjs` | The pinned root's hashes, and the fetch from Google's PKI endpoint. |
| `confidential_space_root.crt` | Google's Confidential Space Root CA, as Google served it. |
| `ita_root.mjs` | Intel Trust Authority's pinned root, and the fetch of Intel's key set. |
| `intel_trust_authority_root.crt` | Intel Trust Authority Root CA, as Intel served it, in PEM. |
| `fuzz.mjs` | Tokens changed at random, from a seed, for asking both checkers. |
| `wire.mjs` | Reads `claimAttestation` out of the attestor's raw answer. |
| `run_lab.mjs` | The lab. `--checker-only` runs the fixture, the token cases, the root and the Python checker without attestors. |
| `make_test_pki.sh` | The throwaway chain. |
| `mock_attestation.mjs` | Stands in for the launcher inside attestor A (`--import`). |
| `fixtures/reclaim_public_443_claim_answer.b64` | The public attestor's answer, 2026-12-08. |
| `FORK_COMMIT` | The fork commit the lab runs. |

## Run it

```
cd lab/tee-attestor && npm ci && bash make_test_pki.sh /tmp/pki
node run_lab.mjs --checker-only --fuzz 2000 --fork <fork checkout> --pki /tmp/pki --out /tmp/lab_report.json
python3 -I cs_token.py --root confidential_space_root.crt
node cs_root.mjs
```

`python3` must be on the path. `node cs_root.mjs` fetches the root from Google and compares it with the
pin; `--fetch-root` does the same inside the lab. `YORIAI_LAB_SEED=<seed>` repeats a run's random
tokens with the same chain. Without `--checker-only` the lab also runs the attestors, which needs a
checkout of the fork at `FORK_COMMIT` with `npm ci` and `npm run download:zk-files` done, and network
access to example.com.

## License

This folder is Apache-2.0, like the repository. The fork is AGPL-3.0; the lab's job fetches it and runs
it, and nothing of it is copied into this repository.
