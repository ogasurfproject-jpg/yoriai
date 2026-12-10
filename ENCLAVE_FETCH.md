# Calls made by an enclave: yoriai-enclave-fetch-v1

Records an enclave signs when it calls a model provider itself.

Status (2026-12-10): specified, and tested end to end on this repository's vectors and on made-up runs with throwaway keys. Its image is built: `ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:076c812bbe8c2b9e1da9f5bc0d7be47edfcf5ea38bc426ba3ec6b2e665479315`, from commit `15cf505c049e7af9d4c546077237364dccfc4329` of this repository, built twice with the same bytes by `.github/workflows/enclave-image.yml` (run 48474318795) and listed in `enclave/programs.json`. No real run has been made yet, and no record of one exists. Reference code: `enclave/fetch/fetch_enclave.mjs` (the enclave), `enclave/core/enclave_core.mjs` and `enclave/core/hpke.mjs` (the skeleton shared with the attested judge), `js/enclave_fetch.js` and `python/yoriai_enclave_fetch.py` (the two checkers). `vectors/enclave-fetch-v1.json` holds 34 bundles and 3 real component cases; both checkers give the same checks and statuses on all of them.

Words: MUST and MUST NOT are normative. Hashes are SHA-256 in 64 lowercase hex digits. Canonical bytes are those of LOG.md section 1. Signatures are the Ed25519 objects of LOG.md section 4.

## 1. The boot

At every boot the program, inside Google Confidential Space on Intel TDX, makes two key pairs in memory and never writes, sends or logs the private keys:

- an Ed25519 key that signs every record of this boot;
- an X25519 key that opens secrets sealed to this boot (HPKE, RFC 9180, base mode, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, ChaCha20Poly1305; checked against RFC 9180 appendix A.1.1 and A.2.1).

The keyset is

```json
{"suite": "yoriai-enclave-fetch-v1", "sign": "<base64 Ed25519 public key>", "kem": "<base64 X25519 public key>", "kem_suite": "X25519-HKDF-SHA256-ChaCha20Poly1305"}
```

and the boot id is the SHA-256 of its canonical bytes. The program asks the Confidential Space launcher for a token with the nonce `yoriai_keyset:<boot id>` (78 bytes), and for the raw TDX evidence (WITNESS.md section 13, "Evidence checked against Intel's root") with the same nonces, so the challenge is those nonces joined by a line feed. Another program may add nonces of its own after this one (the attested judge adds the SHA-256 of its weights).

`GET /tee/attestations` serves

```json
{"format": "yoriai-enclave-fetch-v1", "boot": "<boot id>", "keyset": {...}, "nonces": [...], "gcp": "<Google's token>", "evidence": {...}}
```

with `evidence_error` in place of `evidence` when the launcher gave none. Only the token and the evidence are read by a checker; the keyset is read from the boot record.

## 2. Records

```json
{"format": "yoriai-enclave-fetch-v1", "boot": "<boot id>", "seq": 0, "prev": "<hash of the record before, or 64 zeros>", "kind": "boot", "body": {...}, "sig": {...}}
```

`sig` is the boot's Ed25519 signature over the canonical bytes of the record without `sig`. A record's hash is the SHA-256 of the canonical bytes of the whole record, `sig` included. `seq` counts from 0 at the boot record, one by one; `prev` of record n is the hash of record n - 1. Every body names `block`: the newest Bitcoin block two explorers agreed on just before the record was made, `{"height", "hash", "header"}` with the 80-byte header in hex.

Kinds and bodies:

- `boot` (seq 0): `keyset`; `attestation`: `{"token_sha256", "evidence_sha256" or null, "evidence_error" or null}`, the SHA-256 of the token's bytes and of the evidence's canonical bytes; `code`: name and version; `policy`: the providers' hosts and paths, the SHA-256 of the CT log list the image carries, the SCTs needed, the log's origin, vkey and pinned witnesses, the explorers, and `trust` (`system-roots`; only the local tests say `test-ca`); `block`.
- `run_start`: `run` (32 hex digits drawn at random), `plan` (as the requester sent it: `provider`, `bundle_sha256`, `bundle_anchor`, `selection`), `bundle_sha256` (computed by the enclave), `selection_block` (the block at the plan's selection height, from both explorers), `selected` (the question ids section 5 selects), `block`.
- `run_open`: `run`, `start_seq`, `start_hash`, `log`: the start entry, its index, the size and inclusion path, and the cosigned checkpoint the enclave checked; `block`.
- `call`: `run`, `call_no` (from 0 in the run), `provider`, `question_id`, `request` (`method`, `host`, `path`, `headers` as sent, without the key header, `key_header`, the name of the header that held the key, `body_b64`), `sent` (whether the request bytes were written to the TLS stream), `tls` (`version`, `cipher`, `alpn`, `servername`, `remote`, `chain_der_b64`, the certificates as the server sent them), `ct` (the SCTs the enclave found valid), `response` (`raw_b64`, every byte after TLS decryption: status line, headers and body, `bytes`, `status`), `error` (null, or why the call failed), `block`.
- `run_end`: `run`, `start_seq`, `calls` (how many call records the run has), `complete` (every selected question has a sent call without error), `block`.

The request is written as `POST <path> HTTP/1.1`, then the headers in the order of `headers` except the last (`connection: close`), then the key header, then `connection: close`, a blank line and the body. Nothing of the key, nor any hash of it, is in a record.

### The providers

The program calls these providers, each at one fixed host and path, with the key in a header the record never keeps (`enclave/fetch/fetch_enclave.mjs`, `PROVIDERS`). A checker's policy pins the same host, path and key header for each provider it accepts.

| `provider` | Host and path | Key | Since |
|---|---|---|---|
| `anthropic` | `api.anthropic.com` `/v1/messages` | `x-api-key` | 2026-12-10 |
| `openai` | `api.openai.com` `/v1/chat/completions` | `authorization: Bearer` | 2026-12-10 |
| `gemini` | `generativelanguage.googleapis.com` `/v1beta/openai/chat/completions` | `authorization: Bearer` | from the second image, the one listed in `enclave/programs.json` |
| `xai` | `api.x.ai` `/v1/chat/completions` | `authorization: Bearer` | from the second image, the one listed in `enclave/programs.json` |

Google's Gemini models are called through Google's own OpenAI-compatible path, where the model is named in the body: one path serves every model, so the policy can pin it, and the key travels only in a header. Google's native path names the model in the path and also accepts the key in the URL, where a record would keep it; the program does not use it, and a record that did would fail **tls** and **no_key** (vectors `gemini_native_path`, `gemini_key_in_url`).

## 3. What the enclave does, in order

1. Boot (section 1); the boot record.
2. `POST /runs` with `{plan, questions, wrapped_key}`. The question bundle is `{"format": "yoriai-question-bundle-v1", "selection": {"method", "height", "k"}, "questions": [{"id", "text"}]}`; its canonical SHA-256 MUST be the plan's `bundle_sha256`, and its `selection` MUST be the plan's, so the selection block was fixed when the bundle was anchored, before that block was mined. `wrapped_key` is `{"suite", "enc", "ct"}`, sealed with info `yoriai-enclave-fetch-v1 secret` and aad the canonical bytes of `{"boot", "purpose": "api_key", "provider"}`, so it opens only in this boot and only for that provider. The enclave refuses a run whose selection block is not mined yet. It writes `run_start` and appends the start entry to the log.
3. `POST /runs/<run>/open`: the enclave waits until a checkpoint signed by the log's key and cosigned by at least the pinned number of pinned witnesses includes the start entry, checks the inclusion proof itself, and writes `run_open`. It refuses every call before this.
4. `POST /runs/<run>/calls` with `{question_id, body}`: the question MUST be selected and the body MUST ask it (one string of the JSON body holds the question's text). The enclave connects to the provider's host itself (TLS 1.2 or 1.3, the system's roots, the host name checked), reads the chain, and checks that the leaf certificate carries SCTs of at least two distinct logs of the CT log list it carries (state usable, qualified or readonly, or retired after the SCT's time), each verified. Only then does it send the request with the key. Whatever happens, it writes a `call` record: a refused or failed call is a record too.
5. `POST /runs/<run>/end`: the key is wiped from memory, `run_end` is written and the end entry appended to the log.

One run is open at a time in a boot. A requester that stops calling, or stops the machine, leaves a start entry in the log without an end entry.

## 4. Log entries

```json
{"log": "yoriai-log-v1", "kind": "enclave-fetch", "phase": "start" or "end", "boot": "<boot id>", "seq": <the record's seq>, "record_sha256": "<the record's hash>"}
```

The leaf hash is that of LOG.md section 2: SHA-256(0x00 ‖ canonical(entry)). The log takes these entries from version 0.26.0 of the service (LOG.md section 12: `POST /log/enclave`, and `GET /log/inclusion?index=&size=` for the inclusion path under the checkpoint of `GET /log/checkpoint`), only from a boot whose token places it in an image of `enclave/programs.json`. From version 0.26.1 the list names the program's second image, `sha256:076c812bbe8c2b9e1da9f5bc0d7be47edfcf5ea38bc426ba3ec6b2e665479315` (commit `15cf505`), which calls all four providers. The first image (`sha256:7e72f5998839466c9b19ddbe1bb30ad7c3869cc7a8540ccfd8b6dbcd8c6a9314`, commit `c493c17`), which calls Anthropic and OpenAI only, was built and is not listed.

## 5. Selection

`yoriai-enclave-select-v1`: for each question id, score = SHA-256(UTF-8("yoriai-enclave-select-v1" ‖ LF ‖ block hash ‖ LF ‖ id)) in hex; the k ids with the lowest scores, ties broken by id, in that order. The block is the one at the plan's `selection.height`.

## 6. Checks

A bundle is `{"format": "yoriai-enclave-fetch-bundle-v1", "run", "attestation", "records", "questions", "end_proof", "plan_log"}`, with every record of the boot from seq 0 up to the run's end. `plan_log` is put together outside the enclave, from the log: `{"plan", "sig", "entries", "checkpoints", "starts"?}`, the plan the run follows as it was sent to the log (LOG.md section 12) with its signature, every entry of the log from index 0 in order, cosigned checkpoints of the log (one of the size of `entries`, and one that holds the plan from before the selection block), and, optionally, the `run_start` records of other runs that started plans of the same series. A policy pins Google's root, the image digests, the hardware and the audience; optionally Intel's root and collateral; the providers; the CT log list and the SCTs needed; the log's origin, vkey, pinned witnesses, cosignatures needed and plan keys (`log.plan_keys`, the public keys of `log/plan_keys.json`); and the work floor of block headers. The checks, in this order:

| check | passes when |
|---|---|
| format | every record is a record of one boot, the first is `boot` |
| attestation | the boot id is the hash of the keyset; the token is the one the boot record names, holds against Google's root at its `iat` (WITNESS.md section 13, items 1 to 5 and 7), and its claims: audience, `yoriai_keyset:<boot id>` among its nonces, Confidential Space, debugging disabled since boot, hardware, `STABLE`, image |
| evidence | when present: it is the one the boot record names and holds against Intel's root for that token (WITNESS.md section 13); absent: `skip`, or `fail` when the policy requires it |
| signatures | every record is signed by the keyset's `sign` key |
| sequence | `seq` is 0, 1, 2, ... with none missing |
| chain | the boot's `prev` is 64 zeros, and every other `prev` is the hash of the record before |
| no_key | no request keeps a secret header (`authorization`, `x-api-key`, `x-goog-api-key`, `cookie`, `proxy-authorization`, `api-key`), and no string of a record, nor of a request body, is shaped like a provider's key or a bearer token |
| blocks | every header hashes to its block and meets its own target and the work floor; heights never go back; the boot's block is within two hours of the token's `iat`; no later block is more than two hours older than a witness cosignature the enclave had already seen |
| tls | for every sent call: the request is to the provider's host and path; TLS 1.2 or 1.3 to that server name; each certificate signed by the next, which is a CA; the leaf names the host; it was valid at the time of the call's block |
| sct | for every sent call: SCTs of at least the needed number of distinct logs of the pinned list, each verified over the precertificate |
| run | runs nest as `run_start`, `run_open`, calls, `run_end`; `run_open` names its start; calls are numbered from 0, ask selected questions, of the plan's provider; `run_end` counts them and says `complete` truly |
| start_logged | every opened run's `run_open` holds a proof that its start entry is in a checkpoint signed by the log and cosigned by enough pinned witnesses |
| anchor | the question bundle is the plan's; its OpenTimestamps proof leads to the merkle root of the anchor block, a valid header, before the selection block |
| selection | the plan's selection is the one fixed in the anchored bundle; the selected ids are those the selection block gives; the run started at or after that block; every call asks its question |
| plan_logged | the plan is the run's (bundle and selection), signed by a pinned plan key, and its `question-plan` entry is in the log: `entries` hash to the root of every checkpoint given, one of them covers all of `entries`, and the run's start entry comes after the plan's; a checkpoint holding the plan carries cosignatures of at least the needed number of pinned witnesses whose time is 7,800 seconds or more before the time in the selection block's header (two hours that Bitcoin lets a block's time run ahead of the time it was mined, and ten minutes for the witness's clock); and every `question-plan` entry before the run's start whose selection height is at or below this run's was started: a `run_start` record of the bundle or of `starts` hashes to the `record_sha256` of a start entry in `entries` and names that plan's bundle and selection |
| end_logged | the end entry is in a cosigned checkpoint (`pending` when the bundle has no proof yet, or the checkpoint no cosignature yet) |
| complete | the run ended complete |

Verdicts: `WHOLE_RUN_VERIFIED` (all pass), `WHOLE_RUN_PENDING` (only pending ones left), `RECORDS_VERIFIED` (the first twelve hold, the run is not shown whole), `FAILED`.

Why **plan_logged** and not only **anchor**. An OpenTimestamps proof costs nothing and shows nobody anything until it is published. With **anchor** alone, a measurer could stamp many bundles in private, each with another selection height or another `k`, wait for the blocks, and then publish and log the one whose questions suit it; its proof would still lead to a block before the selection block. **plan_logged** closes this with the log and its witnesses: a witness cosigns at most one root for each size of the log (LOG.md section 11), so every plan that was public before the block is in the one log every reader sees, and its cosignature time shows it was there before the block could be known. A plan logged after the block fails; a plan logged before it and dropped is found among the entries, and fails every run of the series after it. The time compared is the selection block's own header time less two hours, because a block is accepted with a time up to two hours ahead of the clock of the node that receives it; a block whose time was set earlier only makes the test stricter. What remains rests on the witnesses (their keys and clocks, LOG.md section 11) and on the service's own checks when it appended the start entries named in `starts` (LOG.md section 12).

```
python3 python/yoriai_enclave_fetch.py check BUNDLE.json POLICY.json
```

## Whole-run proof: procedure

Fixing an evaluation's plan before it runs is not new: the PRML profile (IETF individual draft draft-ozturk-scitt-prml-profile-00, 2026-09-11, https://datatracker.ietf.org/doc/draft-ozturk-scitt-prml-profile/) registers evaluation criteria before a run, and says that showing the run happened after the registration, and that every run is seen, is outside its scope. The procedure below adds those two: the run's start is in a cosigned log before its first call, the questions are those a later Bitcoin block selects, and every call of the run is in one chain.

Goal: for one run of a measurement, anyone can check that the measurer chose neither the questions nor the answers it reports. Every step names what fixes it and what a reader checks. The formats are those of the sections above (`yoriai-enclave-fetch-v1`). Nothing here has run against the live service; a local test world runs steps 1 to 7 end to end with throwaway keys and fakes.

### 1. Fix the question bundle and the selection rule

Write the bundle:

```json
{"format": "yoriai-question-bundle-v1",
 "selection": {"method": "yoriai-enclave-select-v1", "height": H, "k": K},
 "questions": [{"id": "q001", "text": "..."}, ...]}
```

- `H` is a Bitcoin height not yet mined when the bundle is anchored. Proposal: the newest height at the time of writing the bundle plus 36 (about six hours), so that the plan's cosigned checkpoint comes more than two hours and ten minutes before block `H` (step 2, check **plan_logged**) and the stamp is in a block well before `H`.
- `K` is how many questions the run asks. With `K` equal to the number of questions, the run asks all of them and the proof covers the whole set.
- Compute `bundle_sha256` = SHA-256 of the canonical bytes (LOG.md section 1). Publish the bundle where readers can get it, or publish only the hash while the questions must stay sealed, and the bundle with the results.

### 2. Put the plan in the log, then anchor the bundle in Bitcoin

Put the plan in the log before stamping, as an entry of kind `question-plan` (LOG.md section 12, from version 0.26.0 of the service, signed by a pinned plan key), and wait until a checkpoint holding it is cosigned by the pinned witnesses (with the hourly round of LOG.md section 11, up to about an hour). Keep that cosigned checkpoint: the log keeps only its newest 30. Its cosignature time has to be at least two hours and ten minutes before the time of block `H` (check **plan_logged**); with `H` the newest height plus 36 (about six hours), the plan has about four hours to be logged and cosigned. Every plan in the log by a plan key belongs to its series and has to be started once its block is mined: a measurer could otherwise log several plans and run only the one whose selection it likes. The stamp alone does not stop this, because a stamp is invisible until it is published.

Then stamp `bundle_sha256` with OpenTimestamps, as `anchors/` already does for the issues, and wait until the proof is complete. Keep the proof (`.ots`) and the header of the block it leads to (`height`, `hash`, the 80-byte header from two explorers that agree). The anchor block MUST be lower than `H`. A reader checks: the proof leads from `bundle_sha256` to the header's merkle root, the header is a valid block, and its height is below `H` (check **anchor**).

### 3. Wait for the selection block

Do nothing until block `H` is mined. Its hash cannot be known before, so nobody, the measurer included, can know which questions it selects. The enclave refuses a run before `H` (HTTP 425).

### 4. Start the run inside the enclave

1. Get `GET /tee/attestations` and the boot record (`GET /records?from=0`). Check them (`checkBoot` in `enclave/fetch/requester.mjs`): Google's token for the listed image and hardware, naming the boot's keyset; the raw evidence against Intel's root when the launcher serves it; the boot record's signature and block.
2. Seal the provider's API key to that boot and that provider (`sealKey`). Nothing else ever holds it in the clear outside the requester's own machine.
3. `POST /runs` with `{plan, questions, wrapped_key}`. The plan repeats `bundle_sha256`, the anchor (`ots_b64` and the block) and the selection. The enclave checks the bundle against the plan, fetches block `H` from both explorers, computes the selected ids (`yoriai-enclave-select-v1`), writes `run_start` and appends its start entry to the log.
4. `POST /runs/<run>/open`. The enclave waits until a checkpoint signed by the log and cosigned by a pinned witness includes the start entry, checks it itself, and writes `run_open` with that proof. With the log's hourly witness round (LOG.md section 11), this takes up to about an hour. No call is possible before.

A reader checks **start_logged**: the proof in `run_open` holds, so the start was public, under a third party's cosignature, before any model was called. A started run is in the log whether or not it ever ends.

### 5. Ask every selected question

`POST /runs/<run>/calls` with `{question_id, body}` for each selected id. The enclave refuses ids that were not selected and bodies that do not contain the question's text. It connects to the provider itself, checks two SCTs before sending the key, and records every call: answered, refused, failed, or asked again. A retry is another record with the next `call_no`; it does not replace the first.

A reader checks **run**, **tls**, **sct**, **no_key**, **blocks** and **selection**: every call is in the chain with no gap, each went to the provider's real host over a logged certificate, no key is in the records, the blocks only move forward, and the questions asked are exactly the selected ones.

### 6. End the run

`POST /runs/<run>/end`. The enclave wipes the key, writes `run_end` (how many calls, and whether every selected question got an answer), and appends the end entry to the log. After the next witness round, the end entry is in a cosigned checkpoint. The log's heads are anchored in Bitcoin as LOG.md section 6 says, which also anchors the end.

A reader checks **end_logged** (`pending` until a cosigned checkpoint covers it) and **complete**.

### 7. Publish and check

Publish the bundle: `{"format": "yoriai-enclave-fetch-bundle-v1", "run", "attestation", "records" (from seq 0 to the run's end), "questions", "end_proof", "plan_log"}`. `plan_log` holds the plan and its signature, every entry of the log from index 0 (`GET /log/entry/<i>`), the cosigned checkpoint kept in step 2 and a cosigned checkpoint of the log's size now, and the `run_start` records of the other runs of the series. Readers run

```
python3 python/yoriai_enclave_fetch.py check bundle.json policy.json
node -e "..."   # js/enclave_fetch.js, checkBundle(bundle, policy)
```

and expect `WHOLE_RUN_VERIFIED`. The results the measurer reports are then read from the `response` of the calls in the records, by the published reading rules (WITNESS.md section 4), not taken from the measurer.

### 8. What a reader still has to look at

- **Every start in the log.** The checker shows one run whole, and fails it when a plan before it was never started (**plan_logged**). A run that started and did not end, or ended and was not published, is not a failure of this run: a reader lists the log's `enclave-fetch` entries and counts starts without ends, and runs whose bundles were not published. Those are runs the measurer dropped; they are public, not hidden.
- **The policy.** The image digests, Google's and Intel's roots, the CT log list, the log key and the witnesses are pinned in the reader's policy. A reader who does not trust a pin replaces it.
- **The time between steps.** The blocks in the records bound each call from below; the witness cosignature times bound the start and the end from above.

### Selection formula

```
score(id) = SHA-256(UTF-8("yoriai-enclave-select-v1" + "\n" + block_hash_hex + "\n" + id))   (hex)
selected  = the K ids with the lowest scores, ties broken by id, in order of score
```

`block_hash_hex` is the block's hash as explorers write it (64 lowercase hex digits, the byte-reversed double SHA-256 of the header).
