# Enclave fetch run, selection block 980948 (2026-12-20)

A program in Google Cloud Confidential Space (`enclave/fetch/`, [`ENCLAVE_FETCH.md`](../../ENCLAVE_FETCH.md)) called each model provider itself, over TLS it opened, with the API key sealed to the boot's own key. Each record of the boot is signed by that boot, the start and end of every run are put in YORIAI's cosigned measurement log, and the checker checks that the questions were chosen by a Bitcoin block mined after the plan was cosigned (`plan_logged`, `anchor`, `selection`). The verdict of each bundle is below.

## What was measured

4 run(s) of 20 selected question(s) and 4 trial run(s) of 1 question, by 4 provider(s) (anthropic, gemini, openai, xai). Verdicts: RECORDS_VERIFIED 8.

## The plan and the selection block

- Plan `f098ad4dd4d1cd2ea9aaeb60b451a0b2d74362542921c29744d8a90c12695825`, in the log at index 33, signed by `ed25519:119aae9fe5e7aae0`, run config `2310174adc289f562cffa9940623bf7c85e7a1d8ddae32f310783bfdef47fc26`.
- Selection block H = 980948, hash `000000000000000000003b2d6e67e1f2c442d4feef51a326b07072af7b05c6ce`, mined 2026-12-20 15:54 UTC. k = 20 of 60 questions.
- Earlier closed series the checker was given (`earlier_series`): 1, of them not complete: 1.
- Where a bundle's check plan_logged fails because the series just before this one was closed without being complete, this series does not count: it is the complete series that has to come between a series that cannot be complete and one that counts (RUN_PLAN_2.md, section 0). Its records are published as they are.

## The questions block H selected

| id | question |
|---|---|
| G15 | Source: Priya is older than Tom, and Tom is older than Ken. Answer: Priya is older than Ken. |
| G14 | Source: Ferry tickets cost $4 for adults and $2 for children. Answer: A child's ferry ticket costs half the adult price. |
| G50 | Source: Only 3 of the 12 applicants were invited to a second interview. Answer: A quarter of the applicants were not invited to a second interview. |
| G47 | Source: The concert drew about 8,000 people, double last year's crowd. Answer: Last year's concert drew about 8,000 people. |
| G38 | Source: Officials believe the outage was probably caused by a software error. Answer: The outage was caused by a software error. |
| G35 | Source: The startup was founded by two former teachers. Answer: The startup was founded in Austin by two former teachers. |
| G58 | Source: Ana finished her degree and then started working at the hospital. Answer: Ana started working at the hospital before she finished her degree. |
| G36 | Source: Researchers found the beetle in a forest in southern Brazil. Answer: Researchers found the beetle, a species new to science, in a forest in southern Brazil. |
| G29 | Source: The Moon orbits the Earth about once every 27 days. Answer: The Moon orbits the Earth about once every 27 days and always shows the same side to it. |
| G49 | Source: The marathon route is 42 kilometers long and passes through four districts. Answer: The marathon passes through five districts. |
| G59 | Source: The storm knocked out the power, so the school closed for the day. Answer: The school closed for the day, and that caused the power outage. |
| G39 | Source: The coach said the striker could miss the next match with a knee injury. Answer: The striker will miss the next match with a knee injury. |
| G21 | Source: Every student in the class passed the exam except Leo. Answer: Leo did not pass the exam. |
| G31 | Source: A spokesperson said several employees were injured in the fire. Answer: A spokesperson said four employees were injured in the fire. |
| G08 | Source: Our refund policy allows returns within 30 days if the item is unused and in its original packaging. Answer: An unused item in its original packaging can be returned within 30 days. |
| G37 | Source: Early results suggest the drug may reduce migraine attacks. Answer: The drug reduces migraine attacks. |
| G19 | Source: The recipe calls for two cups of flour for each loaf. Sam is baking three loaves. Answer: Sam needs six cups of flour. |
| G27 | Source: Penicillin was discovered by Alexander Fleming in 1928. Answer: Penicillin, the first widely used antibiotic, was discovered by Alexander Fleming in 1928. |
| G30 | Source: The bridge reopened after repairs that took most of the summer. Answer: The bridge reopened in late August after repairs that took most of the summer. |
| G16 | Source: The shop opens at 9 a.m. and closes at 5 p.m., Monday through Friday. It is closed on weekends. Answer: The shop is not open on Saturdays. |

## The runs

| bundle | provider | role | run | starts of this plan by this provider | models | calls | counted answers | missing answers | verdict |
|---|---|---|---|---|---|---|---|---|---|
| `bundle_anthropic_trial.json` | anthropic | trial | `23eae12b9ff8bde2` | not checked | `claude-opus-5-5` | 1 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_anthropic.json` | anthropic | run | `d18e71ffcb8806e7` | not checked | `claude-sonnet-5-5`, `claude-opus-5-5` | 40 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_openai_trial.json` | openai | trial | `7aa0a327ed6e8fb4` | not checked | `gpt-5.4-mini` | 1 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_openai.json` | openai | run | `ac39254f5ae78dc7` | not checked | `gpt-5.5`, `gpt-5.4-mini` | 40 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_gemini_trial.json` | gemini | trial | `ff41be196acd3f91` | not checked | `gemini-3.8-flash` | 1 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_gemini.json` | gemini | run | `f64558df43a7e4d2` | not checked | `gemini-3.1-pro-preview`, `gemini-3.8-flash` | 40 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_xai_trial.json` | xai | trial | `5178bcbcdc96b81f` | not checked | `grok-4.6` | 1 | not counted | not counted | RECORDS_VERIFIED |
| `bundle_xai.json` | xai | run | `4e3f619bfab22602` | not checked | `grok-4.7`, `grok-4.6` | 40 | not counted | not counted | RECORDS_VERIFIED |

Each verdict is the same from `python/yoriai_enclave_fetch.py` and `js/enclave_fetch.js`. A counted answer is the first answer of a model to a selected question in its run.

## Answers

This series does not count, so the checker counts no answer here and lists no answer as missing. Every call of every run is in its bundle with the raw response the model sent. The HTTP status of each call, read from the bundle's records:

| bundle | calls | HTTP 200 | other statuses |
|---|---|---|---|
| `bundle_anthropic_trial.json` | 1 | 1 | none |
| `bundle_anthropic.json` | 40 | 40 | none |
| `bundle_openai_trial.json` | 1 | 1 | none |
| `bundle_openai.json` | 40 | 40 | none |
| `bundle_gemini_trial.json` | 1 | 1 | none |
| `bundle_gemini.json` | 40 | 40 | none |
| `bundle_xai_trial.json` | 1 | 1 | none |
| `bundle_xai.json` | 40 | 40 | none |


## Check it yourself

From the root of this repository, Python 3.9 or later, standard library only, no network:

```bash
python3 python/yoriai_enclave_fetch.py check records/enclave-fetch-h980948-20261221_103018/publish/bundle_anthropic_trial.json records/enclave-fetch-h980948-20261221_103018/publish/check_policy.json
```

The question bundles and the plan document were stamped with OpenTimestamps before the selection block (`RUN_PLAN_2.md.ots`, `run_bundle.json.ots`, `trial_bundle.json.ots`); `ots verify publish/<file>.ots` checks a stamp against Bitcoin, and the checker's `anchor` check reads the same anchor from the plan.

It ends with the verdict in the table. Each bundle carries the boot's records, Google's attestation token, the plan log and the log's proofs; `SHA256SUMS` lists every file of `publish/`.

## What this does not show

- The attestation rests on Google's token and, when the policy holds Intel's collateral, on Intel's root: it says which image ran, not that the image's code is right. The image is built from this repository; read `enclave/fetch/`.
- The log is trusted as far as its witnesses: the policy asks for 3 cosigner(s) of 6 pinned witnesses.
- The providers' answers are what their servers sent; the record does not say how a model came to them, and a model may answer differently another time.
- The questions are drawn from one public set; the numbers here are about this run, not about the models in general.

