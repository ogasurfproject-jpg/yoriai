# Calls made by an enclave: yoriai-enclave-fetch-v1

Records an enclave signs when it calls a model provider itself.

Status (2026-12-23): specified, and tested end to end on this repository's vectors and on made-up runs with throwaway keys. Its image is built: `ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:7074777adbf88d81b28e741b877cf0268fef1f008747bf1dc7e5888247dd3f22`, from commit `76864c5a1645ef7d5eb4b3bd0f94c69909c21105` of this repository, built twice with the same bytes by `.github/workflows/enclave-image.yml` (run 48802046773) and listed in `enclave/programs.json`. It is the program's fourth image, the first whose token a reader can check against the pinned root: it asks the Confidential Space launcher for a PKI token, which carries its certificate chain. Two earlier images were listed and taken out before any run: the second (`sha256:076c812bbe8c2b9e1da9f5bc0d7be47edfcf5ea38bc426ba3ec6b2e665479315`, commit `15cf505`) exposed no port, and Confidential Space lets a request in only on a port the image exposes; the third (`sha256:e27805134939ae1b5fac402ddd408188399380cbe562331593d8f05b8540dbba`, commit `0692edb`) asked for the launcher's OIDC token, which carries no chain. Three series of real runs have been made with it, all three published whole: [the first](records/enclave-fetch-h980799-20261219_20261220/) (2026-12-19 and 2026-12-20) closed without being complete, because one OpenAI run never ended; [the second](records/enclave-fetch-h980948-20261221_103018/) (2026-12-21) is the complete series that has to come between and does not count; [the third](records/enclave-fetch-h981144-20261223_133544/) (2026-12-23) counts, and each of its 8 bundles is `WHOLE_RUN_VERIFIED`. Reference code: `enclave/fetch/fetch_enclave.mjs` (the enclave), `enclave/core/enclave_core.mjs` and `enclave/core/hpke.mjs` (the skeleton shared with the attested judge), `js/enclave_fetch.js` and `python/yoriai_enclave_fetch.py` (the two checkers). `vectors/enclave-fetch-v1.json` holds 34 bundles and 3 real component cases; both checkers give the same checks and statuses on all of them.

Words: MUST and MUST NOT are normative. Hashes are SHA-256 in 64 lowercase hex digits. Canonical bytes are those of LOG.md section 1. Signatures are the Ed25519 objects of LOG.md section 4.

## 1. The boot

At every boot the program, inside Google Confidential Space on Intel TDX, makes two key pairs in memory and never writes, sends or logs the private keys:

- an Ed25519 key that signs every record of this boot;
- an X25519 key that opens secrets sealed to this boot (HPKE, RFC 9180, base mode, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, ChaCha20Poly1305; checked against RFC 9180 appendix A.1.1 and A.2.1).

The keyset is

```json
{"suite": "yoriai-enclave-fetch-v1", "sign": "<base64 Ed25519 public key>", "kem": "<base64 X25519 public key>", "kem_suite": "X25519-HKDF-SHA256-ChaCha20Poly1305"}
```

and the boot id is the SHA-256 of its canonical bytes. The program asks the Confidential Space launcher for a PKI token, the kind whose header carries its certificate chain (`x5c`), with the nonce `yoriai_keyset:<boot id>` (78 bytes), and for the raw TDX evidence (WITNESS.md section 13, "Evidence checked against Intel's root") with the same nonces, so the challenge is those nonces joined by a line feed. Another program may add nonces of its own after this one (the attested judge adds the SHA-256 of its weights).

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
| `gemini` | `generativelanguage.googleapis.com` `/v1beta/openai/chat/completions` | `authorization: Bearer` | from the second image (the listed one is the fourth) |
| `xai` | `api.x.ai` `/v1/chat/completions` | `authorization: Bearer` | from the second image (the listed one is the fourth) |

Google's Gemini models are called through Google's own OpenAI-compatible path, where the model is named in the body: one path serves every model, so the policy can pin it, and the key travels only in a header. Google's native path names the model in the path and also accepts the key in the URL, where a record would keep it; the program does not use it, and a record that did would fail **tls** and **no_key** (vectors `gemini_native_path`, `gemini_key_in_url`).

## 3. What the enclave does, in order

1. Boot (section 1); the boot record.
2. `POST /runs` with `{plan, questions, wrapped_key}`. The question bundle is `{"format": "yoriai-question-bundle-v1", "selection": {"method", "height", "k"}, "questions": [{"id", "text"}]}`; its canonical SHA-256 MUST be the plan's `bundle_sha256`, and its `selection` MUST be the plan's, so the selection block was fixed when the bundle was anchored, before that block was mined. `wrapped_key` is `{"suite", "enc", "ct"}`, sealed with info `yoriai-enclave-fetch-v1 secret` and aad the canonical bytes of `{"boot", "purpose": "api_key", "provider"}`, so it opens only in this boot and only for that provider. The enclave refuses a run whose selection block is not mined yet. It writes `run_start` and appends the start entry to the log.
3. `POST /runs/<run>/open`: the enclave waits until a checkpoint signed by the log's key and cosigned by at least the pinned number of pinned witnesses includes the start entry, checks the inclusion proof itself, and writes `run_open`. It refuses every call before this.
4. `POST /runs/<run>/calls` with `{question_id, body}`: the question MUST be selected and the body MUST ask it (one string of the JSON body holds the question's text). The enclave connects to the provider's host itself (TLS 1.2 or 1.3, the system's roots, the host name checked), reads the chain, and checks that the leaf certificate carries SCTs of at least two distinct logs of the CT log list it carries (state usable, qualified or readonly, or retired after the SCT's time), each verified. Only then does it send the request with the key. Whatever happens, it writes a `call` record: a refused or failed call is a record too.
5. `POST /runs/<run>/end`: the key is wiped from memory, `run_end` is written and the end entry appended to the log.

A boot may hold several started runs, at most 16, so that every run of a series can be started before any of them is opened and one cosigned checkpoint holds all their starts. It never holds two runs of the same plan and provider that have not ended: a second start of that pair is refused (HTTP 409). Each run keeps its own order of `run_open`, calls and `run_end`, and its records may lie between those of the boot's other runs. A requester that stops calling, or stops the machine, leaves a start entry in the log without an end entry for every run it had started and not ended.

## 4. Log entries

```json
{"log": "yoriai-log-v1", "kind": "enclave-fetch", "phase": "start" or "end", "boot": "<boot id>", "seq": <the record's seq>, "record_sha256": "<the record's hash>"}
```

The leaf hash is that of LOG.md section 2: SHA-256(0x00 ‖ canonical(entry)). The log takes these entries from version 0.26.0 of the service (LOG.md section 12: `POST /log/enclave`, and `GET /log/inclusion?index=&size=` for the inclusion path under the checkpoint of `GET /log/checkpoint`), only from a boot whose token places it in an image of `enclave/programs.json`. From version 0.26.4 the list names the program's fourth image, `sha256:7074777adbf88d81b28e741b877cf0268fef1f008747bf1dc7e5888247dd3f22` (commit `76864c5`), which calls all four providers, exposes port 8080 and asks the launcher for a PKI token. Two earlier images were taken out before any run. The second, `sha256:076c812bbe8c2b9e1da9f5bc0d7be47edfcf5ea38bc426ba3ec6b2e665479315` (commit `15cf505`), listed from version 0.26.1 and taken out in 0.26.3, exposed no port, and Confidential Space lets in only the ports a workload image exposes. The third, `sha256:e27805134939ae1b5fac402ddd408188399380cbe562331593d8f05b8540dbba` (commit `0692edb`), listed from version 0.26.3 and taken out in 0.26.4, asked for the launcher's OIDC token, which carries no certificate chain, so its token could not be checked against the pinned root. The first image (`sha256:7e72f5998839466c9b19ddbe1bb30ad7c3869cc7a8540ccfd8b6dbcd8c6a9314`, commit `c493c17`), which calls Anthropic and OpenAI only, was built and is not listed.

## 5. Selection

`yoriai-enclave-select-v1`: for each question id, score = SHA-256(UTF-8("yoriai-enclave-select-v1" ‖ LF ‖ block hash ‖ LF ‖ id)) in hex; the k ids with the lowest scores, ties broken by id, in that order. The block is the one at the plan's `selection.height`.

## 6. Checks

A bundle is `{"format": "yoriai-enclave-fetch-bundle-v1", "run", "attestation", "records", "questions", "end_proof", "plan_log"}`, with every record of the boot from seq 0 up to the run's end. `plan_log` is put together outside the enclave, from the log, after every run of the run config has started: `{"plan", "sig", "entries", "checkpoints", "config", "plans", "starts"?, "runs"?, "configs"?}`, the plan the run follows as it was sent to the log (LOG.md section 12) with its signature; every entry of the log from index 0 in order; cosigned checkpoints of the log (one of the size of `entries`, one that holds the plan from before the selection block, and any that show another plan was logged too late to be used); the run config the plan's note names (below); the plans of the other `question-plan` entries as they were sent (their `note` is not in the entry, only in its `plan_sha256`); the `run_start` records of the runs of other boots, one for every start entry in `entries`; for every earlier run of the same plan and provider on another boot, and for every run of an earlier series on another boot, its records from `run_start` to `run_end` as its boot's chain holds them (the records of that boot's other runs between them included); and the run configs of the earlier series (below).

The run config (`yoriai-run-config-v1`) fixes the calls with the questions, before the selection block:

```json
{"format": "yoriai-run-config-v1",
 "providers": [{"provider": "anthropic", "shape": "anthropic-messages", "fixed": {"max_tokens": 400, "temperature": 0},
                "models": {"run": ["model-a", "model-b"], "trial": ["model-b"]}}, ...],
 "bundles": [{"role": "run", "bundle_sha256": "...", "selection": {...}, "system_text": "...", "user_texts": {"q001": "...", ...}},
             {"role": "trial", "bundle_sha256": "...", "selection": {...}, "system_text": "...", "user_texts": {...}}]}
```

Every plan of the run config carries the note `yoriai-run-plan-v1 sha256:<hex>`, the SHA-256 of the config's canonical bytes (LOG.md section 1). The plan's signature and its `plan_sha256` in the log cover the note, so the config cannot change after the plan is cosigned. The body of a call for a model and a question is then exactly one: for `anthropic-messages`, `fixed` with `model`, `system` (the system text) and `messages` `[{"role": "user", "content": <the question's user text>}]`; for `chat-completions` (OpenAI, Gemini through its OpenAI-compatible path, xAI), `fixed` with `model` and `messages` `[{"role": "system", ...}, {"role": "user", ...}]`. The fixed fields hold whole numbers, strings and booleans only (canonical bytes have no fractions). The body text has to be exactly what the enclave's `JSON.stringify` writes for it, so no key appears twice and nothing is read two ways. A policy pins Google's root, the image digests, the hardware and the audience; optionally Intel's root and collateral; the providers; the CT log list and the SCTs needed; the log's origin, vkey, pinned witnesses, cosignatures needed and plan keys (`log.plan_keys`, the public keys of `log/plan_keys.json`); and the work floor of block headers. The checks, in this order:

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
| run | each run's records come in the order `run_start`, `run_open`, calls, `run_end`, by its id, and a run starts once; `run_open` names its start; calls are numbered from 0, ask selected questions, of the plan's provider; `run_end` counts them and says `complete` truly. Records of a boot's other runs may lie between |
| start_logged | every opened run's `run_open` holds a proof that its start entry is in a checkpoint signed by the log and cosigned by enough pinned witnesses |
| anchor | the question bundle is the plan's; its OpenTimestamps proof leads to the merkle root of the anchor block, a valid header, before the selection block |
| selection | the plan's selection is the one fixed in the anchored bundle; the selected ids are those the selection block gives; the run started at or after that block; every call asks its question |
| plan_logged | the plan is the run's (bundle and selection), signed by a pinned plan key, and its `question-plan` entry is in the log: `entries` hash to the root of every checkpoint given, one of them covers all of `entries`, and the run's start entry comes after the plan's; a checkpoint holding the plan carries cosignatures of at least the needed number of pinned witnesses whose time is 7,800 seconds or more before the time in the selection block's header (two hours that Bitcoin lets a block's time run ahead of the time it was mined, and ten minutes for the witness's clock); the plan's note names the run config of `plan_log` (`yoriai-run-plan-v1 sha256:` and its SHA-256), which names the plan's bundle and selection, the run's provider, and one user text for each question of the bundle; every `question-plan` entry before the run's start whose selection height is at or below this run's is either a plan of the same run config (its plan, given in `plans`, has the same note and a bundle and selection of the config) or void: a `run_start` record of the bundle or of `starts`, whose hash is the `record_sha256` of a start entry in `entries`, names that plan and its selection block, and checkpoints given that do not yet hold the plan carry, less than 7,800 seconds before that block's time, cosignatures of all but (needed - 1) of the pinned witnesses: a witness never cosigns a smaller tree after a larger one, so too few witnesses are left to have cosigned the plan in time, and it can never count; or a plan of an earlier series: its note names a run config of `configs` that has its bundle and selection, and its entry comes before the first plan entry of this run's config; every bundle of the run config has a plan with its note in the log before the run's start, whatever its selection height; every start entry in `entries` has its `run_start` record in the bundle, in `starts` or in `runs`; nothing else is in those lists: every item of `starts`, the first record of every item of `runs`, and every item of `plans` is one whose hash an entry of `entries` holds, and every item of `configs` is one the note of such a plan names, so an altered copy next to a true one fails instead of going unread (since 2026-12-24); every earlier series is closed before the first plan entry of this run's config, and the newest of them is complete (earlier series, below) |
| series | every provider of the run config has started every plan of it: a `run_start` record whose hash is in a start entry of `entries` names the plan and the provider; and the run's start is the first in the log for its plan and provider, or every earlier one has a `run_end` in the log with its records from `run_start` to `run_end` (of the bundle, or in `runs` as the stretch of its boot's chain from its `run_start` to its `run_end`, linked record to record by their hashes, the records of that boot's other runs included) and ended incomplete; and the runs of one plan and provider follow one another in the log: each starts after the one before it ended, and no other run of the pair starts before this run's end |
| run_config | every call of the run, and of the earlier runs of its plan and provider, has the one body the run config fixes for its model (one of the provider's models for the bundle's role) and its question; every model of the role has an answer (sent, no error) to every selected question. The first answer of each question and model, in log order, is the one that counts; the checker lists them (`first_answers`), and lists the earlier series of the log (`earlier_series`: run config, plans with their heights, closed, complete, runs, calls) and how many of them were closed without being complete (`earlier_series_closed_incomplete`) |
| end_logged | the end entry is in a cosigned checkpoint (`pending` when the bundle has no proof yet, or the checkpoint no cosignature yet) |
| complete | the run ended complete |

Verdicts: `WHOLE_RUN_VERIFIED` (all pass), `WHOLE_RUN_PENDING` (only pending ones left), `RECORDS_VERIFIED` (the first twelve hold, the run is not shown whole), `FAILED`.

Why **plan_logged** and not only **anchor**. An OpenTimestamps proof costs nothing and shows nobody anything until it is published. With **anchor** alone, a measurer could stamp many bundles in private, each with another selection height or another `k`, wait for the blocks, and then publish and log the one whose questions suit it; its proof would still lead to a block before the selection block. **plan_logged** closes this with the log and its witnesses: a witness cosigns at most one root for each size of the log (LOG.md section 11), so every plan that was public before the block is in the one log every reader sees, and its cosignature time shows it was there before the block could be known. A plan logged after the block fails. A second plan logged in time and dropped after its block is found among the entries and fails every later run: being started is not enough, because a run can be started and ended with no call, so every due plan must belong to the run's own run config, unless the log itself shows it was logged too late to be used (checkpoints without it, cosigned less than 7,800 seconds before its block by all pinned witnesses but needed - 1), or belongs to an earlier series that was closed, and complete when it is the newest, before this run config's first plan (below). The time compared is the selection block's own header time less two hours, because a block is accepted with a time up to two hours ahead of the clock of the node that receives it; a block whose time was set earlier only makes the test stricter. What remains rests on the witnesses (their keys and clocks, LOG.md section 11) and on the service's own checks when it appended the start entries named in `starts` (LOG.md section 12).

Why **earlier series**. One log serves many measurements, one after another. A series is the runs of one run config: its plans, and every provider's runs of every bundle of it. An earlier series is one whose plans come before the first plan entry of this run's config. It is **closed** when every provider of its config has started every bundle of it, the last run of each provider and bundle has its end in the log, and all of these come before the first plan entry of this run's config, with no run of it started later. It is **complete** when it is closed, every run of it has its end in the log with its records (in the bundle or in `runs`, linked from the end entry back to the start by their hashes, as for **series**), every call is the body its run config fixes, and for every bundle but the trial the answer that counts (the first sent without error, in log order, as for **run_config**) of every model of every provider to every question its runs selected is HTTP 200. This is read from the records, not from the `complete` flag of `run_end`, and it is apart from whether that series' own plans were cosigned in time. An answer with another status (a refusal, an overload) counts as given and cannot be replaced by a later one; a trial's answers are not counted, since the trial is there to find such failures before the real run. Then:

- Two series cannot be open at once. Each earlier series has to be closed before this run config's first plan entry, so a measurer cannot log two run configs, wait for both blocks and keep the one it likes: whichever is logged second cannot count while the first is open, and the first is closed only by running it.
- A series cannot be drawn again by closing the one before it with nothing in it. When the newest earlier series is closed but not complete, this run fails **plan_logged**. One complete series in between restores the log: a measurer who wants to redraw has to pay for a whole measurement it does not keep, and both show in `earlier_series`.
- A provider that dropped out (calls never sent, or failed without an answer) finishes its series by running the same plan again on the same or another boot until it has every answer (section 4 of the run plan; the earlier runs' answers come first, as for **series**). A series whose plans stalled (their checkpoint was cosigned too late for them to count) is still run to the end and closed, and it does not block the next one.
- A run whose VM died has no end. Its plan and provider are run again to the end on a new boot; that closes the series. The lost run's calls cannot be shown, so the series is closed but not complete, and the next series counts only after a complete one between them. A series none of whose runs is ever ended again stays open and every later series fails: the only way out is to run it.
- Every start entry of the log has to be shown, so a run of an earlier series cannot be hidden from the reader.

Why **run_config** and **series**. The plan fixes the questions, not the calls. Without the run config, a measurer who has seen the selected questions could still change the system text, a user text, `temperature` or `max_tokens`, or swap a model, and every call would still ask its question. It could leave out a provider whose answers it expects to dislike, since the other providers' runs still start the plan. And it could run the same plan again on another boot, as often as it likes, and publish the best run: each run starts, opens and ends in the log, and each one alone is whole. The run config, named in the plan's note, fixes the calls before the block. **series** asks every provider of the config to start every plan of it, and counts only the first run of a plan and provider: a later run counts only after earlier ones that ended incomplete, whose records are shown, and their answers come first. A run that started and never ended keeps every later run of its plan and provider from counting, because what it was answered cannot be shown. Two runs of one plan and provider that were open at once, on one boot or on two, count neither: the measurer could ask them in either order and keep the one asked second when the first was not answered, so that the answer that counts would not be the first one given. A boot refuses such a second start, and the check catches it across boots.

```
python3 python/yoriai_enclave_fetch.py check BUNDLE.json POLICY.json
```

## Whole-run proof: procedure

Fixing an evaluation's plan before it runs is not new: the PRML profile (IETF individual draft draft-ozturk-scitt-prml-profile-00, 2026-09-11, https://datatracker.ietf.org/doc/draft-ozturk-scitt-prml-profile/) registers evaluation criteria before a run, and says that showing the run happened after the registration, and that every run is seen, is outside its scope. The procedure below adds those two: the run's start is in a cosigned log before its first call, the questions are those a later Bitcoin block selects, and every call of the run is in one chain.

Goal: for one run of a measurement, anyone can check that the measurer chose neither the questions nor the answers it reports. Every step names what fixes it and what a reader checks. The formats are those of the sections above (`yoriai-enclave-fetch-v1`). Steps 1 to 7 have run against the live services; [`records/enclave-fetch-h981144-20261223_133544/`](records/enclave-fetch-h981144-20261223_133544/) is a run that went through all of them. A local test world also runs them end to end with throwaway keys and fakes.

### 1. Fix the question bundle and the selection rule

Write the bundle:

```json
{"format": "yoriai-question-bundle-v1",
 "selection": {"method": "yoriai-enclave-select-v1", "height": H, "k": K},
 "questions": [{"id": "q001", "text": "..."}, ...]}
```

- `H` is a Bitcoin height not yet mined when the bundle is anchored. Proposal: the newest height at the time of writing the bundle plus 36 (about six hours), so that the plan's cosigned checkpoint comes more than two hours and ten minutes before block `H` (step 2, check **plan_logged**) and the stamp is in a block well before `H`.
- `K` is how many questions the run asks. With `K` equal to the number of questions, the run asks all of them and the proof covers the whole set.
- Write the run config (section 6): each provider with its models for the run and for the trial, the body's shape and fixed fields; the run's bundle and the trial bundle (one question, the same selection height), each with its system text and one user text for each question. Its SHA-256 goes into the note of every plan of the run.
- Compute `bundle_sha256` = SHA-256 of the canonical bytes (LOG.md section 1). Publish the bundle where readers can get it, or publish only the hash while the questions must stay sealed, and the bundle with the results.

### 2. Put the plan in the log, then anchor the bundle in Bitcoin

Put the plan in the log before stamping, as an entry of kind `question-plan` (LOG.md section 12, from version 0.26.0 of the service, signed by a pinned plan key), and wait until a checkpoint holding it is cosigned by the pinned witnesses (with the hourly round of LOG.md section 11, up to about an hour). Keep that cosigned checkpoint: the log keeps only its newest 30. Its cosignature time has to be at least two hours and ten minutes before the time of block `H` (check **plan_logged**); with `H` the newest height plus 36 (about six hours), the plan has about four hours to be logged and cosigned. Every plan carries the note `yoriai-run-plan-v1 sha256:<run config>`. Every plan in the log, by any key, counts against every later run whose block is not before its own: unless it belongs to the same run config, was logged too late to be used, or belongs to an earlier series closed before this config's first plan (complete, when it is the newest), those runs fail. So log the plans of a run config only after every run of the series before it has ended. A measurer who logged several plans could otherwise run only the one whose selection it likes. The stamp alone does not stop this, because a stamp is invisible until it is published.

Then stamp `bundle_sha256` with OpenTimestamps, as `anchors/` already does for the issues, and wait until the proof is complete. Keep the proof (`.ots`) and the header of the block it leads to (`height`, `hash`, the 80-byte header from two explorers that agree). The anchor block MUST be lower than `H`. A reader checks: the proof leads from `bundle_sha256` to the header's merkle root, the header is a valid block, and its height is below `H` (check **anchor**).

### 3. Wait for the selection block

Do nothing until block `H` is mined. Its hash cannot be known before, so nobody, the measurer included, can know which questions it selects. The enclave refuses a run before `H` (HTTP 425).

### 4. Start the run inside the enclave

1. Get `GET /tee/attestations` and the boot record (`GET /records?from=0`). Check them (`checkBoot` in `enclave/fetch/requester.mjs`): Google's token for the listed image and hardware, naming the boot's keyset; the raw evidence against Intel's root when the launcher serves it; the boot record's signature and block.
2. Seal the provider's API key to that boot and that provider (`sealKey`). Nothing else ever holds it in the clear outside the requester's own machine.
3. `POST /runs` with `{plan, questions, wrapped_key}`. The plan repeats `bundle_sha256`, the anchor (`ots_b64` and the block) and the selection. The enclave checks the bundle against the plan, fetches block `H` from both explorers, computes the selected ids (`yoriai-enclave-select-v1`), writes `run_start` and appends its start entry to the log.
4. `POST /runs/<run>/open`. The enclave waits until a checkpoint signed by the log and cosigned by a pinned witness includes the start entry, checks it itself, and writes `run_open` with that proof. With the log's hourly witness round (LOG.md section 11), this takes up to about an hour. No call is possible before.

A reader checks **start_logged**: the proof in `run_open` holds, so the start was public, under a third party's cosignature, before any model was called. A started run is in the log whether or not it ever ends.

Every provider of the run config starts every plan of it, the trial's included, even when its trial failed: a run that cannot ask is started, opened and ended with no call, and shows as incomplete (check **series**). The requester starts every run of the series first, the void plans' and the trials' included, waits once for a cosigned checkpoint that holds all their starts, and then opens, asks and ends them one by one: every start is in the log before any provider has been asked anything, and the series needs one cosignature for its starts instead of one for each.

### 5. Ask every selected question

`POST /runs/<run>/calls` with `{question_id, body}` for each selected id and each model of the run config, the body being the one the run config fixes (check **run_config**). The enclave refuses ids that were not selected and bodies that do not contain the question's text. It connects to the provider itself, checks two SCTs before sending the key, and records every call: answered, refused, failed, or asked again. A retry is another record with the next `call_no`; it does not replace the first.

A reader checks **run**, **tls**, **sct**, **no_key**, **blocks** and **selection**: every call is in the chain with no gap, each went to the provider's real host over a logged certificate, no key is in the records, the blocks only move forward, and the questions asked are exactly the selected ones.

### 6. End the run

`POST /runs/<run>/end`. The enclave wipes the key, writes `run_end` (how many calls, and whether every selected question got an answer), and appends the end entry to the log. After the next witness round, the end entry is in a cosigned checkpoint. The log's heads are anchored in Bitcoin as LOG.md section 6 says, which also anchors the end.

A reader checks **end_logged** (`pending` until a cosigned checkpoint covers it) and **complete**.

### 7. Publish and check

Publish the bundle: `{"format": "yoriai-enclave-fetch-bundle-v1", "run", "attestation", "records" (from seq 0 to the run's end), "questions", "end_proof", "plan_log"}`. `plan_log` holds the plan and its signature, every entry of the log from index 0 (`GET /log/entry/<i>`) up to a cosigned checkpoint taken after every provider of the run config has started every plan of it, the cosigned checkpoint kept in step 2 and that later one, the run config, the plans of the log, the `run_start` records of runs of other boots (one for every start entry of the log), the records of earlier runs of the same plan and provider and of every run of an earlier series, and the run configs of the earlier series. Readers run

```
python3 python/yoriai_enclave_fetch.py check bundle.json policy.json
node -e "..."   # js/enclave_fetch.js, checkBundle(bundle, policy)
```

and expect `WHOLE_RUN_VERIFIED`. The results the measurer reports are then read from the `response` of the calls in the records, by the rules below, not taken from the measurer.

#### Reading the answers

`response.raw_b64` holds every byte the server sent, so the body has to be taken out of the HTTP/1.1 message before it is read. `readAnswer(bytes, shape)` in `js/enclave_answer.js` and `read_answer(raw, shape)` in `python/yoriai_enclave_answer.py` do it the same way (vectors `enclave-answer-v1.json`):

1. The status line is `HTTP/1.1 <three digits> `; the headers end at the first CRLF CRLF. Header names are compared lower-cased, values with spaces and tabs trimmed.
2. The body: with `transfer-encoding: chunked`, the chunks joined, chunk extensions and trailers dropped, and nothing may follow the empty line after the last chunk; any other transfer-encoding is not read. With `content-length` and no transfer-encoding, exactly that many bytes, no more and no fewer. With neither, every byte up to the close. The providers send both kinds: on 2026-12-12 Anthropic and Google answered in chunks, OpenAI and xAI with `content-length`.
3. The body is UTF-8 JSON (no byte order mark, no `NaN`). The reply text is read by the body shape of the run config, not by the provider's name: `anthropic-messages`, the `text` of every `content` part of type `text`, joined; `chat-completions`, `choices[0].message.content`. Gemini is called through Google's OpenAI-compatible path, so its answers are in the `chat-completions` shape; the Gemini row of WITNESS.md section 4 is for Google's native path and does not apply here.
4. The votes are the `votes` object of the JSON between the first `{` and the last `}` of the reply text, string values only, as WITNESS.md section 10 and the council records read them. Text around the JSON is not read, so a reply that puts its JSON in a ```` ```json ```` fence gives the same votes as one without.

A call whose answer cannot be read this way, or whose status is not 200, gives no votes; it is reported as such, not read in another way.

#### Counting the votes

`bundleVotes(bundle, check, definition)` in `js/enclave_answer.js` and `bundle_votes(bundle, check, definition)` in `python/yoriai_enclave_answer.py` give, for a bundle the checker found `WHOLE_RUN_VERIFIED`, the vote of every model of the run config to every selected question, and every missing vote with its reason (vectors `enclave-votes-v1.json`). `python3 python/yoriai_enclave_fetch.py votes bundle.json policy.json definition.json` checks the bundle and prints them; for grounding 60 the definition is `datasets/grounding-60-en/questions.json`. Each rule below is one already in force, copied here so that every reader counts the same way. One point is made exact here, `NaN` and `Infinity` in rule 4:

1. Only a bundle whose verdict is `WHOLE_RUN_VERIFIED` gives votes (section 7, above).
2. For each selected question and model, the answer that counts is the first one: the first call in log order that was sent and recorded without an error, in this run or in an earlier run of the same plan and provider (`first_answers` of the checker, check **run_config**; RUN_PLAN_1.md section 4). A call that ended without an answer, such as a timeout, is passed over; an answer with another status than 200 counts, as a missing vote.
3. Each call asks one item (RUN_PLAN_1.md section 3; SPEC.md section 9, `ask: each_item`), so a reply gives the vote of that item only.
4. The answer's bytes are read as "Reading the answers" says, and the vote is read from the reply text as the council records read it (SPEC.md section 9; `parse_choice_text` of `python/yoriai_core.py`): the `votes` object of the JSON between the first `{` and the last `}`, its value for the item, compared with each option's `id`, `label` and `aliases`, trimmed (the characters Python's `str.strip()` removes) and lower-cased. A reply with no such JSON, no string vote for the item, or a vote that names no option of the definition gives a missing vote. `NaN` and `Infinity` are not JSON here, so that both languages read a reply the same way. `parse_choice_text` reads with Python's JSON reader, which accepts them; none of the council's 1,440 replies to grounding 60 holds one, and all 1,440 give the same vote read either way.
5. A missing vote, for any reason (no answer, a status other than 200, an answer that cannot be read, a reply that gives no vote), is passed to the measurement (`yoriai-measure-v2`, sections 1 to 8 of SPEC.md) as `null`, which section 1 counts as an abstention. Every missing vote is listed with its reason, and none is read in another way. This is how `yoriai-measure-v2` already treats `null`; it is stated here so that the count is fixed before a run, not chosen after it.

### 8. What a reader still has to look at

- **Every run of the run config.** The checker shows one run whole. It fails the run when another plan was due before it (**plan_logged**), when a provider of the run config never started a plan of it, or when an earlier run of its plan and provider ended complete or never ended (**series**). It does not fail one provider's run because another provider's run ended incomplete or was never published: a provider that is started and then not asked, or whose bundle is withheld, is in the log as a start with an end that says incomplete, or with no end at all. A reader reports the whole run as the runs of every provider of the run config, each with its verdict, and counts the ones that are not whole; they are public, not hidden.
- **What the run config says.** The checker holds the calls to the run config; it does not judge the config. The system text, the user texts, the models and the fixed fields are public with the plan, before the block, for any reader to weigh. Fixed fields with fractions (a `temperature` of 0.7) cannot be pinned in canonical bytes; the first run uses whole numbers only.
- **Answers made missing.** The measurer holds the providers' API keys. It can ask a model the same thing outside the enclave before the run, and then stop a provider's run or make single calls fail (for instance by using up the key's rate limit). That shows: a run without an end, a run that ended incomplete, or a counted answer whose HTTP status is not 200 (`first_answers` gives the status). An answer can be made missing this way; it cannot be changed, or chosen among several.
- **A plan is closed, not withdrawn.** A plan logged in time cannot be taken back; its series is closed by running it: every provider starts every bundle of it and ends its last run. A series closed without every answer lets the next series count only after a complete series between them. A measurer can still measure again after a complete series whose answers it dislikes, and publish only the later one; every earlier series is in the log and the checker lists them (`earlier_series`), so a reader reports how many series the log holds before the one reported, and how many of them were closed without being complete.
- **One log for every reader.** The measurer runs the log and can sign different trees of the same size. A witness cosigns only one of them, but with one cosignature needed and several witnesses pinned, the measurer could show one witness a log with a plan and another witness a log without it, and pick the view after the block. Every check above holds within one view. A reader closes this by needing the cosignatures of more than half of the pinned witnesses (`min_cosigners`), or of one named witness it trusts: two views cannot both have a majority, since no witness cosigns both.
- **The policy.** The image digests, Google's and Intel's roots, the CT log list, the log key and the witnesses are pinned in the reader's policy. A reader who does not trust a pin replaces it.
- **The time between steps.** The blocks in the records bound each call from below; the witness cosignature times bound the start and the end from above.

### Selection formula

```
score(id) = SHA-256(UTF-8("yoriai-enclave-select-v1" + "\n" + block_hash_hex + "\n" + id))   (hex)
selected  = the K ids with the lowest scores, ties broken by id, in order of score
```

`block_hash_hex` is the block's hash as explorers write it (64 lowercase hex digits, the byte-reversed double SHA-256 of the header).
