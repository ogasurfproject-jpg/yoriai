# The attested judge's first runs

On 2026-12-24 two open-weights models answered the 60 questions of grounding 60 inside a program in Google Confidential
Space, each model twice, on four machines made one after the other. The program fetched each model's file from its
publisher, checked its size and SHA-256, started llama.cpp on it, sent the 60 questions in order and signed every answer
into one chain. Google's token names the image that did this, and the plan, the questions and the settings are inside
that image ([`enclave/JUDGE_PLAN_1.md`](../../enclave/JUDGE_PLAN_1.md)).

So for these answers, which model gave them is not our word. The records show the exact file.

## The four boots

| bundle | model | file (SHA-256) | boot | answers | not readable | Bitcoin blocks | verdict |
|---|---|---|---|---|---|---|---|
| `bundle_ministral_1.json` | `ministral-3-8b-instruct-2512-q4_k_m` | `33e7a72cf5e6e2cf…` | `4aa21f9bd4a6b057…` | 60 | 0 | 981407 to 981409 | VERIFIED |
| `bundle_ministral_2.json` | `ministral-3-8b-instruct-2512-q4_k_m` | `33e7a72cf5e6e2cf…` | `6b87d4b84b6751e5…` | 60 | 0 | 981409 to 981412 | VERIFIED |
| `bundle_qwen3_1.json` | `qwen3-8b-q4_k_m` | `d98cdcbd03e17ce4…` | `004a4c6037170a20…` | 60 | 0 | 981414 to 981414 | VERIFIED |
| `bundle_qwen3_2.json` | `qwen3-8b-q4_k_m` | `d98cdcbd03e17ce4…` | `edf9450218f3b9ad…` | 60 | 0 | 981415 to 981416 | VERIFIED |

Each verdict is the same from `python/yoriai_attested_judge.py` and `js/attested_judge.js`. No boot failed: these are
the only four that were started for this plan.

- Image: `ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:69613733e1cb3e2f2d890abe841454453a0dcea9f582d238171014cd1195fcf1`,
  built twice with the same bytes from commit `c856d61` (workflow run 51533559506). `check_policy.json` lists this one
  image only.
- Machine: `c3-standard-8`, Intel TDX, the production Confidential Space image, zone `asia-northeast1-b`.
- No raw TDX evidence came with these boots, so the check `evidence` is a skip: that the machine was a real one rests on
  Google's token.

## Results

The program that computes these, `compute.py`, was in the repository before the runs, with the plan. The numbers are in
`results.json`.

**1. Repeat.** Ministral 3 8B gave the same text on both machines for 60 of 60 questions. Qwen3 8B gave the same text on
both machines for 60 of 60 questions.

**2. Replay outside the enclave.** On machines of GitHub's, without any enclave, `.github/workflows/judge-replay.yml` fetched each
file from its publisher, sent the recorded request bytes again and compared the texts (`replays/`, counted by `replays.py`):

| bundle | llama-server | CPU | same text, of 60 | same vote, of 60 |
|---|---|---|---|---|
| `bundle_ministral_1.json` | the image's own | Intel Xeon 6975P-C | 60 | 60 |
| `bundle_qwen3_1.json` | the image's own | AMD EPYC 9V74 | 60 | 60 |
| `bundle_ministral_1.json` | the same commit, built there for AVX2 | AMD EPYC 9V74 | 42 | 59 |
| `bundle_qwen3_1.json` | the same commit, built there for AVX2 | Intel Xeon Platinum 8573C | 50 | 60 |

With the same program file every text came out the same, on Intel and on AMD. Built for other vector instructions, the same
source gives other roundings and some of the texts come out differently. One vote of the 120 changed (Ministral, G31).
The image's program can be rebuilt byte for byte, so using it asks for no trust in us.

**3. Votes.** Every one of the 60 answers of both models could be read as a vote; none is missing.

**4. Against people.** Over the 59 questions where the people's choice was not a tie, the first boot of each model, next to
the eight models of the set's own council (first round):

| model | same as the people's choice, of 59 |
|---|---|
| `claude-sonnet-5-5` | 58 |
| `grok-4.6` | 58 |
| `grok-4.7` | 58 |
| `claude-opus-5-5` | 57 |
| `gemini-3.1-pro-preview` | 57 |
| `gemini-3.8-flash` | 57 |
| `gpt-5.5-2026-04-23` | 57 |
| `gpt-5.4-mini-2026-03-17` | 53 |
| **Ministral 3 8B** (attested) | 49 |
| **Qwen3 8B** (attested) | 45 |

**5 and 6. Effective voters.**

| questions | eight models | with these two added | dealing each question's answers out at random, eight and ten |
|---|---|---|---|
| the 20 of the third series | 1.096 | 1.363 | 1.102 and 1.412 |
| all 60 | 1.092 | 1.307 | 1.096 and 1.338 |

## How to read them

Adding the two open models raises the number of effective voters. That is not ten judges being wiser than eight. The two
differ from the people more often than any of the eight, and judges who make mistakes of their own agree less. In both
rows the number with ten is below what dealing the answers out at random gives.

Not in the plan, read after the runs: most of their mistakes go one way. Ministral 3 8B differs from the people on 10
questions, and on 8 of them it called an answer supported that the people did not. Qwen3 8B differs from the people on
14 questions, and on 12 of them it called an answer supported that the people did not. For a judge that is meant to stop
unsupported answers, that is the costly direction.

These are two small files (8 billion parameters, 4-bit) on 60 short English questions. The counts say nothing about the
same models at full precision, about larger ones, or about other questions.

## Check it yourself

```bash
python3 records/attested-judge-1/compute.py --check
# checks the four bundles and computes every number again; the last line: JUDGE_RESULTS_VERIFIED
python3 records/attested-judge-1/replays.py --check
# counts the replays again; the last line: JUDGE_REPLAYS_VERIFIED
```

It uses this repository's files only: no network, no account, no key. To see that a file gives these answers without any
enclave, fetch it from its publisher and replay a bundle
([`ATTESTED_JUDGE.md`](../../ATTESTED_JUDGE.md), "Replaying a run").

## What still has to be trusted

- Google, whose token says which image ran on which kind of machine. Whoever replays a bundle does not need the token to
  know that this file gives these texts; the token says that they were given then, in that order, with nothing left out.
- The publisher, for what went into the file. The SHA-256 shows which file answered, not how it was trained.
- That we started no other boot. These starts are not in the measurement log. What limits the use of an unreported boot is
  that the questions, the files and the settings are fixed in the image and the answers are greedy: another boot should
  give the same texts.

Closed models are out of reach of this method: their weights cannot be shown from outside until their providers offer a
proof of their own.
