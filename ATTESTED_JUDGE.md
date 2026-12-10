# A judge with attested weights: yoriai-attested-judge-v1

Status (2026-12-10): specified, and tested end to end on this repository's vectors and on made-up runs with throwaway keys. It is not running in production: an image of the program was built twice with the same bytes (`ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:f352e126c80f6d4b7ada119ecb1d611078625d8e3f006833eddfd95362b8f95b`, commit `c493c17`, workflow run 48449794137) and is not listed in `enclave/programs.json`, and no record of a real run exists.

Records signed by the attested judge enclave. Shares the skeleton of `yoriai-enclave-fetch-v1` (ENCLAVE_FETCH.md): per-boot
Ed25519 and X25519 keys, the keyset hash as the boot id, canonical JSON (LOG.md section 4: whole numbers only), the
signature object of LOG.md, `seq` from 0 and `prev` (SHA-256 of the canonical bytes of the record before; 64 zeros for
the boot record).

## Record

```
{ format: "yoriai-attested-judge-v1", boot: <keyset sha256>, seq, prev, kind, body, sig }
```

| kind | body |
|---|---|
| `boot` | `keyset` (`suite` is `yoriai-attested-judge-v1`), `attestation` {`token_sha256`, `evidence_sha256` or null, `evidence_error` or null}, `code` {name, version}, `weights` {name, url, size, sha256}, `llama` {build_info, args (weights path and port written as placeholders), total_slots}, `generation` {request, max_tokens_cap}, `explorers`, `block` |
| `job` | `job_sha256` (of the job file bytes as read), `items` (count), `block` |
| `answer` | `item` (job item id or null), `request_sha256` (bytes sent to llama-server), `response_sha256` (bytes it answered), `output_sha256` (UTF-8 of `choices[0].message.content`, or null), `weights_sha256`, `generation_sha256` (canonical `generation` of the boot record), `max_tokens`, `status`, `error` (null, a short reason, or `refused: ...` with the three hashes null), `block` |
| `end` | `answers` (count of answer records), in a batch run also `job_seq` and `errors`, `block` |

`block` is {height, hash, header (80 bytes, hex)} of the newest block two explorers agreed on, refreshed at most every
`block_refresh_s` seconds (300 in the image policy).

## Token

Google's token is asked for with the nonces `yoriai_keyset:<boot id>` (78 bytes) and `yoriai_weights:<sha256>`
(79 bytes); the raw evidence (as the attestor serves it, WITNESS.md section 13) with the challenge of the same nonces joined by a newline.

## Request sent to llama-server

The canonical JSON of `{messages, max_tokens, stream: false, ...generation.request}`. With the image policy:
`temperature 0, top_k 1, top_p 1, min_p 0, seed 20261210, samplers ["top_k", "temperature"], cache_prompt false,
n_probs 0, chat_template_kwargs {enable_thinking: false}`. Canonical JSON has no fractions, so a non-whole setting
(for example `min_p 0.05`) cannot be named; the fixed setting does not need one.

A client sends `{id?, messages, max_tokens?}` only. `messages` are `{role, content}` with string content, and the first
is a `system` message (the Ministral 3 template writes today's date into the prompt when there is none).

## Bundle

```
{ format: "yoriai-attested-judge-bundle-v1", attestation: {gcp, evidence | evidence_error}, records: [...],
  exchanges: [{seq, request_b64, response_b64}], job_b64? }
```

## Job

```
{ format: "yoriai-judge-job-v1", items: [{id, messages, max_tokens?}] }
```

## Checks (same order, same statuses, in python and js)

| check | passes when |
|---|---|
| format | every record has this format and one boot; the first is the only boot record |
| attestation | the token verifies to the pinned Google root, names the keyset in its nonce, the audience, Confidential Space, debugging disabled, a pinned hardware, STABLE, and an image digest in the pinned list |
| evidence | (skip when absent, unless required) the raw TDX evidence named by the boot record verifies to Intel's root and binds the token's nonces and image (WITNESS.md section 13) |
| weights | the boot's weights are in the pinned list with that size, the token names exactly them, every answer names them |
| signatures | every record is signed by the keyset's key |
| sequence | seq counts 0, 1, 2 ... with no gap |
| chain | every prev is the hash of the record before |
| blocks | valid headers, heights never going back, times consistent with the token's time |
| generation | greedy with a fixed seed and no prompt cache, equal to the pinned setting, server started with one slot, no prompt cache, no continuous batching; every answer names it |
| answers | the exchanged bytes hash to the records, the request is the fixed setting plus messages starting with a system message, the output text hashes to the record |
| complete | for a job: one job record, every item answered once in order, asking its own messages, an end record that closes the chain and counts; without a job: skip (and fail if an end record does not close or count) |

Verdict: `VERIFIED` when every check passes or skips, else `FAILED`.
