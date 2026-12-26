# A judge with attested weights: yoriai-attested-judge-v1

Status (2026-12-24): specified, tested end to end on this repository's vectors, and run for the first time on real weights: two open models, each twice, on the 60 questions of grounding 60, by the plan in `enclave/JUDGE_PLAN_1.md` ([`records/attested-judge-1/`](records/attested-judge-1/)). The image is `ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:69613733e1cb3e2f2d890abe841454453a0dcea9f582d238171014cd1195fcf1` (commit `c856d61`, workflow run 51533559506); it holds the plan and the question file. The second runs, a council of eight open models on 180 questions by the plan in `enclave/JUDGE_PLAN_3.md`, are in [`records/attested-judge-2/`](records/attested-judge-2/) (image `sha256:7d4f2fff7658b0ac0e0c4de695dc6676412821a5f26e640afca0f685b4562bb6`, commit `b914497`, workflow run 51600699480). An earlier image (`ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:f352e126c80f6d4b7ada119ecb1d611078625d8e3f006833eddfd95362b8f95b`, commit `c493c17`, workflow run 48449794137) was built twice with the same bytes and is not used: it asks the launcher for a token without a certificate chain, and it takes its questions from the operator.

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

**The portable judge.** From the image of `enclave/JUDGE_PLAN_4.md` on, a model of the policy can say `engine: "portable"` and name a
module. The enclave then starts `portable/serve.mjs` in place of llama-server, after checking the module's files against the
SHA-256 values in the policy. Nothing in the record's form changes. `llama.build_info` is
`wasm-<llama.cpp commit, 7 digits>-<module>-<SHA-256 of the module>`, `llama.args` are the options it was started with, and the response
bytes also hold `portable` {`wasm_sha256`, `prompt_tokens_sha256`, `tokens`, `logits_sha256`}: the tokens of the answer and the SHA-256
of the bits of every logit they were chosen from. The record signs the hash of those bytes.

## Token

Google's token is asked for with the nonces `yoriai_keyset:<boot id>` (78 bytes) and `yoriai_weights:<sha256>`
(79 bytes); the raw evidence (as the attestor serves it, WITNESS.md section 13) with the challenge of the same nonces joined by a newline.

## Request sent to llama-server

The canonical JSON of `{messages, max_tokens, stream: false, ...generation.request}`. With the image policy:
`temperature 0, top_k 1, top_p 1, min_p 0, seed 20261210, samplers ["top_k", "temperature"], cache_prompt false,
n_probs 0, chat_template_kwargs {enable_thinking: false}`. Canonical JSON has no fractions, so a non-whole setting
(for example `min_p 0.05`) cannot be named; the fixed setting does not need one.

That was the setting of the first runs. From the image of `enclave/JUDGE_PLAN_3.md` on, the setting also holds `grammar`, a
llama.cpp grammar that allows only the JSON form the questions ask for: a question id, one of the options, and a reason of
at most 200 characters. The model chooses what stands in those places. A request is still nothing but the fixed setting and
the messages, the setting is in the boot record, and a replay sends the same bytes.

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

The question files are part of the image: `policy.jobs` names each with its path and SHA-256, and the program stops
before it fetches any weights if the file is not the pinned one. The operator chooses which of the image's question files
(`JOB_NAME`), which of the pinned models (`WEIGHTS_NAME`) and where the bundle goes (`OUT_GCS`); the image's launch policy
lets nothing else in. So the image digest in Google's token fixes the questions, the models and the setting together. A
checker's policy may pin the question files too (`jobs: [{name, sha256}]`): a job outside the list then fails `complete`.

## Replaying a run

The records say which file answered and carry the exact bytes sent to it, so nobody has to take the enclave's word: fetch the
file from its publisher, start llama.cpp at the pinned commit on it, send the same bytes, and compare the texts.

```
python3 python/yoriai_judge_replay.py args BUNDLE.json WEIGHTS.gguf     the server's command line, with your file in it
python3 python/yoriai_judge_replay.py run  BUNDLE.json WEIGHTS.gguf     hash the file, send every request, compare
```

`run` ends with `REPLAY_SAME n of n`, or `REPLAY_DIFFERS` and the count. The setting is greedy with a fixed seed, one
slot and no prompt cache, so the same build on the same kind of CPU should give the same texts. llama.cpp does not
promise the same bits on every CPU and build: a different text is not by itself a sign of a false record, and the report names
the CPU. `.github/workflows/judge-replay.yml` does the same on a machine of GitHub's, started by hand; with its option `image` it stops at once on a CPU that cannot run the image's program. In the first runs the
image's own program gave every text again on Intel and on AMD, and a build for AVX2 gave 42 and 50 of 60
([`records/attested-judge-1/`](records/attested-judge-1/)). Take the program from the image, or rebuild it there, for a
replay that should match.

[`portable/`](portable/) is the way out of that limit: the same llama.cpp built to WebAssembly, whose arithmetic has one result on
every processor, so that one module should give the same answers in a browser, on a phone and in an enclave. In its first
test four small models gave the same bits on every kind of machine that ran them ([`records/portable-judge-1/`](records/portable-judge-1/)).
A run that used it is repeated with `node portable/replay.mjs BUNDLE.json WEIGHTS.gguf`, on any computer with Node.js 24.
For the published runs `npx yoriai replay MODEL QUESTION` fetches everything it needs, checks the records and does the same.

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
| complete | for a job: one job record, naming a pinned question file when the policy pins them, every item answered once in order, asking its own messages, an end record that closes the chain and counts; without a job: skip (and fail if an end record does not close or count) |

Verdict: `VERIFIED` when every check passes or skips, else `FAILED`.

## Related work

Running a benchmark inside a trusted execution environment is not new. Attestable Audits (Schnabl, Hugenroth, Marino and
Beresford, 2025, arXiv:2506.23706) load a model, the audit code and a dataset into one and attest the result, also for models
that stay secret. Checking a provider by sending the same request again to the same open weights is studied too, for
instance in Token-DiFR (arXiv:2511.20621), which works despite numerical noise, and in work on bit-exact re-computation on
other GPUs (arXiv:2606.00279). What this file specifies is smaller and puts the two together for judges: every answer signed
in one chain with nothing left out, the questions, files and settings fixed by the image, and a replay with the image's own
program on an ordinary CPU, which either gives the same texts or does not.
