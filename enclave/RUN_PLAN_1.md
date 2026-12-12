# The first whole run of the enclave fetch program: plan (draft)

Status (2026-12-10): a draft. Nothing in it has run. Its plan is put in the measurement log (LOG.md section 12) and
cosigned there, and then this document is anchored in Bitcoin, before the run starts (section 2); the version
anchored is the one in force, and any change after that is a new plan with a new anchor.

What the run is to show: for one measurement, that YORIAI chose neither the questions asked nor the answers reported,
and that every call of the run is in the record (ENCLAVE_FETCH.md, whole-run proof). It is not a test of the models.

## 1. The question bundle

Two candidates:

| | Published bundle: grounding 60 (`datasets/grounding-60-en/questions.json`) | A new bundle |
|---|---|---|
| Ready | yes: 60 items, preregistered, with people's gold and the council's earlier answers | no: to be written, and its gold to be collected |
| What a reader can compare | the enclave's answers with the 1,440 earlier calls through the attestor, item by item | nothing earlier |
| Models may have seen it | possible (public since 2026-12) | no, if it stays sealed until the run |
| Matters for this run | little: the run shows its own integrity, not the models' quality | |

Proposal: the published bundle for this first run. The whole-run proof does not depend on the questions being
secret, and the comparison with the earlier calls checks the new path against the old one. A new, sealed bundle suits a
later run that measures the models.

The bundle is the file in the format `yoriai-question-bundle-v1` made from `questions.json` (the item ids and texts
exactly as there), with `selection` filled in as below. Its `bundle_sha256` goes in the plan.

## 2. The selection block

- `method`: `yoriai-enclave-select-v1`; `k`: 20 of the 60 items.
- The order (ENCLAVE_FETCH.md, whole-run proof, steps 1 to 3):
  1. When the bundle is final, `H` is written into it: the newest height at that time plus 36 (about six hours). The
     trial bundle gets the same `H`. The run config is written (section 3): its SHA-256 goes into the note of both
     plans, `yoriai-run-plan-v1 sha256:<hex>`.
  2. The plan (the bundle's `bundle_sha256`, its `selection` and that note) is signed with the plan key and put in
     the log (by the operator's script, which reads the key file), with the trial bundle's plan.
  3. The script waits until a checkpoint holding both plans is cosigned by the pinned witnesses and keeps it
     (`plan_log.json`): the log keeps only its newest 30.
  4. Only then are the bundle, the trial bundle and this document stamped with OpenTimestamps (the stamp script), and
     the proofs waited for. The stamp's block `A` has to be below `H`.
  5. Nothing more until block `H` is mined. The run script checks first, before any VM exists, that the kept
     checkpoint's cosignature is at least two hours and ten minutes older than the time in block `H`'s header (check
     **plan_logged**: Bitcoin lets a block's time run two hours ahead of the time it was mined, and ten minutes are
     left for the witness's clock), and stops otherwise.
- Why this order: a stamp is free and nobody sees it until it is published, so stamping first would let YORIAI stamp
  many bundles with other heights or other `k`, and log only the one whose questions it likes once the blocks are
  known. A plan cosigned in the log before the block is public in the one log every reader sees.
- A plan cosigned in time cannot be withdrawn; its series is closed by running it. A later run whose block is not
  before its `H` fails while the plan is in the log, unless the plan belongs to the same run config, was logged too
  late to be used (a cosigned checkpoint without it, from less than two hours and ten minutes before its block), or
  belongs to an earlier series that was closed before the later run config's first plan (check **plan_logged**,
  earlier series). Closed means every provider of its run config started every bundle of it and its last run of each
  ended in the log. Starting a plan with no call closes it but does not make it complete, so the series right after
  it fails; one complete series in between restores the log. This keeps YORIAI from logging several plans and
  keeping the one it likes, and from closing a series it dislikes with no calls and drawing again.
- So the plans of this run are logged only after every run of any earlier series in the log has ended, and the
  series before them has to be complete. A plan that was logged in time but whose checkpoint was cosigned late (the
  witnesses stopped for hours), or whose stamp's block `A` is not below `H`, cannot count; it is still run to the end
  with every answer and closed, and then it does not block the next plan. A provider that dropped out (calls never
  sent, or failed without an answer) runs the same plan again until it has every answer; an answer with an HTTP
  status other than 200 counts as given and is not replaced, and a trial's answers are not counted. A run lost with its VM (no end) is run again on a new boot to the end: that
  closes the series, but its answers cannot all be shown, so one complete series has to come before the next one
  counts. The operator's script logs a plan only while the log's witnesses are cosigning, and `H` leaves about four
  hours for the cosignature and the stamp.
- What a miner can do: the block hash at `H` is chosen by whoever mines it. A miner who wanted other questions could
  throw away blocks it found and keep mining, at the cost of the reward of each block thrown away (3.125 bitcoin plus
  fees in December 2026). Each discarded block gives one more draw of 20 out of 60; nothing else is in reach. The run
  states this limit, and states the miner of block `H` as the block shows it.

## 3. The judges

| Judge | Provider | Path | Key |
|---|---|---|---|
| A1 claude-sonnet-5-5, A2 claude-opus-5-5 | Anthropic | enclave fetch | YORIAI's operator's Anthropic key, sealed to the boot |
| A3 gpt-5.5, A4 gpt-5.4-mini | OpenAI | enclave fetch | the operator's OpenAI key, sealed |
| A5 gemini-3.1-pro-preview, A6 gemini-3.8-flash | Google | enclave fetch, fourth image (Google's OpenAI-compatible path) | the operator's Google AI key, sealed |
| A7 grok-4.7, A8 grok-4.6 | xAI | enclave fetch, fourth image | the operator's xAI key, sealed |
| one or two open-weights models (ATTESTED_JUDGE.md: Ministral 3 8B first, Qwen3 8B next) | none | attested judge | none |

The eight are the panel of grounding 60. The first image of the enclave fetch program
(`ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:7e72f5998839466c9b19ddbe1bb30ad7c3869cc7a8540ccfd8b6dbcd8c6a9314`,
commit `c493c17`) calls Anthropic and OpenAI. The second
(`ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:076c812bbe8c2b9e1da9f5bc0d7be47edfcf5ea38bc426ba3ec6b2e665479315`,
commit `15cf505`) also calls Google, through Google's own OpenAI-compatible path with the key in a header, and xAI
(ENCLAVE_FETCH.md, the providers). The third
(`ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:e27805134939ae1b5fac402ddd408188399380cbe562331593d8f05b8540dbba`,
commit `0692edb`) is the second with port 8080 exposed, which Confidential Space needs before it lets a request in. The fourth
(`ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:7074777adbf88d81b28e741b877cf0268fef1f008747bf1dc7e5888247dd3f22`,
commit `76864c5`) is the first that asks the launcher for a PKI token, the kind whose certificate chain a reader checks
against the pinned root.
It is built and listed in `enclave/programs.json`, and the run uses it for all
four providers; no judge is asked some other way and mixed in.

Before each provider's run, one trial run asks one question of a separate one-question bundle, anchored and put in the
log the same way, with one model of that provider. The real run asks its questions only when the trial run's bundle
holds; when it does not, the real run is still started, opened and ended with no call, so the log shows that provider
as started and incomplete rather than left out. The trial runs are in the log and in the report like any other run.

Every judge is asked every selected item once, with the instructions and labels of grounding 60, and with the fixed fields the council used for grounding 60 (no temperature set; the output limits and JSON reply types of each provider). Before the plans are logged, each model is sent the trial question once with these bodies, outside the enclave, so that a field a model refuses is found before it is fixed.
The run config (`yoriai-run-config-v1`, ENCLAVE_FETCH.md section 6) fixes all of this before the block: the four
providers, the two models of each (and the one of each trial), the system text and each item's user text (those of the
council's calls of grounding 60), and the fixed fields of each body (output limits and reply types). Its SHA-256 is in
both plans' note. The checker holds every call to it (check **run_config**) and asks every provider to start both
plans (check **series**).

## 4. Redo rules

- The first run of a plan and a provider that ends complete is the one that counts. No later run of that plan and
  provider counts (check **series**).
- A run that ends incomplete (a provider refused or failed some calls) may be followed by a new run of the same plan
  and provider, with the same selection (the block `H` is fixed). The earlier run's records are published with the
  later run's bundle, and its answers come first: for each item and judge, the first answer in the log is the one
  counted.
- A run that stops without an end (the machine stops, or the operator stops it) stays in the log as a start without an
  end, and in the report. What it was answered cannot be shown, so no later run of that plan and provider counts: that
  provider's result is reported as missing. It is not hidden or replaced.
- Inside a run, a call that failed may be asked again; it is recorded with the next call number, and the report shows
  both. The first answer that came is the one counted, whatever its HTTP status: an answer with another status than
  200 is a missing vote, and the report counts those.
- No run is discarded for its results. The plan in the log lets a reader count every run of this plan.
- A redo also closes the series (section 2, check **plan_logged**, earlier series). The series is complete when the
  answer that counts of every judge to every item of the real plan is HTTP 200; a redo after a run that ended without
  some answers fills them, and then the next series may count. A redo after a run with no end closes the series but
  cannot make it complete, and neither can a redo after an answer with another status than 200: the next series then
  counts only after a complete series between them. A trial's answers are not counted for this.
- No call is made before a checkpoint cosigned by a pinned witness includes the run's start (LOG.md section 11). While
  no witness cosigns the log (before the witness network lists it), a run stops there: its start stays in the log
  without an end, no provider is called, and no other run is started until the log is witnessed. There is no way
  around this condition.

## 5. The end record

- Each run ends with its `run_end` record put in the log and cosigned (LOG.md sections 11 and 12).
- The bundles (every record of each boot, the attestations, the question bundle, the end proofs) are published with
  the report, and checked with `python/yoriai_enclave_fetch.py` and `js/enclave_fetch.js`.
- The report lists: the plan and its anchor; the run config; block `H` and the items it selects; every run of every
  provider under both plans, with its start and end entries and its checker's verdict; for each judge, the first
  answers (`first_answers` of the checker); the comparison with the earlier calls of grounding 60; what was left out
  and why.
- What the checks cannot rule out, stated with the results: YORIAI holds the providers' API keys, so it could ask a
  model the same thing outside the enclave before the run and then make a provider's run fail, or make single calls
  fail (for instance by using up the key's rate limit). Such a run or call shows as incomplete, unended or failed in the
  log and in the report: an answer can be made missing, not changed or chosen among several.

## 6. What it costs and who runs it

One Confidential VM (c3-standard-4 or c3-standard-8, Intel TDX) for the hours of the run, deleted at the end, and the
providers' calls: 20 items, 8 judges, one round. The operator's run script states the expected cost first and
asks before it starts.
