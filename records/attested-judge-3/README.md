# Signed answers that any computer can repeat to the last bit

On 25 and 26 December 2026 (Japan time) four small open models from four makers answered the 180 questions of grounding 60, following 60 and
scope 60, one call for each question, each model inside a program in Google Confidential Space. The program checked the SHA-256
of the model's file and of the engine, sent the questions in order, and signed every answer into one chain.

What is new is the engine. It is llama.cpp as WebAssembly ([`portable/`](../../portable/)), whose arithmetic has one result on every
processor, so whoever wants to know if a signed answer is what the model says can ask the same file again on the computer
in front of them, and compare not only the text but the bits of every logit it was chosen from. The earlier runs
([`attested-judge-1`](../attested-judge-1/), [`attested-judge-2`](../attested-judge-2/)) needed the image's own program and a processor that can run it.

The plan, [`enclave/JUDGE_PLAN_4.md`](../../enclave/JUDGE_PLAN_4.md), and the program that computes the numbers were in the repository before the runs.

| model | maker | file (SHA-256) | module | boot | answers | Bitcoin blocks |
|---|---|---|---|---|---|---|
| Ministral 3 3B Instruct 2512 | Mistral AI | `9ed150d4367e68df…` | `mt32` | `8d253f0d17cd6328…` | 180 | 981555 to 981571 |
| Granite 4.2 3B | IBM | `e0406663965846ae…` | `mt32` | `3da4ec7566d4e44e…` | 180 | 981555 to 981572 |
| Qwen3 4B | Alibaba | `7485fe6f11af2943…` | `mt32` | `e862882034df4a7d…` | 180 | 981555 to 981575 |
| Gemma 4 E2B it | Google | `fa401b55b07ee70a…` | `mt64` | `1ed3096463e1e047…` | 180 | 981555 to 981559 |

Both checkers, `python/yoriai_attested_judge.py` and `js/attested_judge.js`, say VERIFIED for each bundle. Each model needed one boot; no other was started.

## 1. The enclave against bits published before it ran

Before any enclave had run this engine, the same four files answered every 15th of these questions on GitHub's machines, and the
SHA-256 of the logits of those 48 answers was published ([`portable-judge-1`](../portable-judge-1/)). All 48 of them came out of the enclave with the same SHA-256 of the logits. The bits of these answers were public before the machine that signed them was started.

## 2. Every answer again, outside the enclave

Workflow run 51877195114 (`.github/workflows/portable-replay.yml`) asked all of them again on GitHub's machines, on Linux on x86-64 and on
Linux on ARM, and every 15th also on Windows.

| model | Linux, x86-64 | Linux, ARM | Windows, x86-64 | processors |
|---|---|---|---|---|
| `gemma-4-e2b-qat-q4_0` | 180 of 180 | 180 of 180 | 12 of 12 | AMD EPYC 9V45 96-Core Processor<br>AMD EPYC 9V74 80-Core Processor<br>Intel(R) Xeon(R) 6975P-C<br>Neoverse-N2 |
| `granite-4.2-3b-q4_k_m` | 180 of 180 | 180 of 180 | 12 of 12 | AMD EPYC 7763 64-Core Processor<br>AMD EPYC 9V45 96-Core Processor<br>Intel(R) Xeon(R) Platinum 8370C CPU @ 2.80GHz<br>Neoverse-N2 |
| `ministral-3-3b-q4_k_m` | 180 of 180 | 180 of 180 | 12 of 12 | AMD EPYC 9V45 96-Core Processor<br>Intel(R) Xeon(R) 6975P-C<br>Neoverse-N2 |
| `qwen3-4b-q4_k_m` | 180 of 180 | 180 of 180 | 12 of 12 | AMD EPYC 7763 64-Core Processor<br>AMD EPYC 9V45 96-Core Processor<br>Intel(R) Xeon(R) 6975P-C<br>Neoverse-N2 |

The numbers count the answers whose text, tokens and bits of every logit are the signed ones.
All 1488 replays gave them.

The reports are in `replays/`, and `replays.py --check` counts them again.

## 3. Each judge

How many of its votes are the people's answer. Every answer could be read as a vote.

| | grounding 60 | following 60 | scope 60 |
|---|---|---|---|
| Gemma 4 E2B it | 43 | 35 | 32 |
| Granite 4.2 3B | 30 | 37 | 36 |
| Ministral 3 3B Instruct 2512 | 34 | 32 | 45 |
| Qwen3 4B | 36 | 36 | 40 |
| the closed eight, lowest to highest | 53 to 58 | 52 to 60 | 45 to 59 |
| questions with a right answer | 59 | 60 | 60 |

## 4. The four together

| | these four | the closed eight |
|---|---|---|
| **Grounding 60**: effective voters | **1.626** of 4 | 1.092 of 8 |
| the majority is right on | 59.3% | 96.6% |
| no majority (a tie) | 4 | 1 |
| correlation of the errors | 0.617 | 0.699 |
| all of them wrong on | 13 | 1 |
| **Following 60**: effective voters | **2.067** of 4 | 1.112 of 8 |
| the majority is right on | 53.3% | 100.0% |
| no majority (a tie) | 8 | 0 |
| correlation of the errors | 0.513 | not defined |
| all of them wrong on | 13 | 0 |
| **Scope 60**: effective voters | **1.951** of 4 | 1.272 of 8 |
| the majority is right on | 56.7% | 98.3% |
| no majority (a tie) | 5 | 0 |
| correlation of the errors | 0.554 | 0.545 |
| all of them wrong on | 8 | 1 |

A council of four cannot hold more than four votes, so the two columns say how each council does, not which is better by how much.

## Repeat one yourself

With Node.js 24, on any computer with about 4 GB of free memory and 3 GB of free disk:

```
git clone https://github.com/ogasurfproject-jpg/yoriai && cd yoriai
node portable/replay.mjs records/attested-judge-3/bundle_ministral-3-3b-q4_k_m.json model.gguf --every 60
```

It fetches the file from its publisher, stops if the file or the module is not the recorded one, asks three of the signed
questions again and compares. Without `--every 60` it asks all 180, which takes hours.

`python3 python/yoriai_attested_judge.py check records/attested-judge-3/bundle_ministral-3-3b-q4_k_m.json records/attested-judge-3/check_policy.json` checks the
signatures. `compute.py --check` and `replays.py --check` compute the numbers again.

- Image: `ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:89bf3ad39149e51d24cb56240cca3bc805d054798924c248d8076c4123d9973a`, built twice with the same bytes from commit
  `ab22a319d36b8d45d26abd79e068f1e5548e67a2` (workflow run 51791354291). `check_policy.json` lists this one image only.
- Machines: `c3-standard-8`, Intel TDX, the production Confidential Space image, in Tokyo, Iowa, the Netherlands and Oregon.
- No raw TDX evidence came with these boots, so the check `evidence` is a skip: that the machines were real ones rests on
  Google's token.

## What this does not show

- That an answer is right. The bits of a wrong answer repeat just as well.
- That a file is the model its maker describes, or anything about the same models at full precision.
- Anything about processors nobody has tried. The specification of WebAssembly says they agree; the replays test the ones in the
  reports.
