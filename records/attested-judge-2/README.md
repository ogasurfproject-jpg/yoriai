# A council of open models, every answer replayable

On 2026-12-24 and 25 (Japan time) eight open-weights models from eight makers answered the 180 questions of grounding 60, following 60 and scope 60,
one call for each question, each model inside a program in Google Confidential Space. The program fetched the model's file
from its publisher, checked its size and SHA-256, sent the questions in order and signed every answer into one chain.
Google's token names the image that did this, and the plan, the questions and the settings are inside that image
([`enclave/JUDGE_PLAN_3.md`](../../enclave/JUDGE_PLAN_3.md)).

So which model gave each of these answers is not our word, and anyone can send the same questions to the same file and
compare. The plan and the program that computes the numbers, `compute.py`, were in the repository before the runs.

**What came out.** Eight judges from four companies held 1.092, 1.112 and 1.272 judges' worth of independent votes on these three sets. These eight, from eight makers, held 2.355, 4.258 and 1.957. They were also right far less often: their majority was right on 76%, 65% and 67% of the questions, and the closed eight's on 97%, 100% and 98%. Much of the added independence is mistakes of their own.

## Who sat

An earlier plan, [`enclave/JUDGE_PLAN_2.md`](../../enclave/JUDGE_PLAN_2.md), could not fill its seats: six of ten models gave
replies to four trial questions that can be read, and no model was asked a question of the sets under it. The four others had
answered in another form than the one asked for. Its reports are in `smoke-plan-2/`. The plan that took its place holds every
reply to the form with a grammar, and changes nothing else. Asked again under it, all of the ten gave replies that can be read (`smoke/`), and the first eight of them in the plan's order are the council.

| model | maker | file (SHA-256) | boot | answers | Bitcoin blocks | verdict |
|---|---|---|---|---|---|---|
| Ministral 3 8B Instruct 2512 | Mistral AI | `33e7a72cf5e6e2cf…` | `9fc37b5380794905…` | 180 | 981442 to 981443 | VERIFIED |
| Qwen3 8B | Qwen (Alibaba) | `d98cdcbd03e17ce4…` | `9d03cdcb5664ecc0…` | 180 | 981442 to 981443 | VERIFIED |
| Gemma 4 12B it | Google | `93567e57a8fe10b2…` | `01837c8685a37d3d…` | 180 | 981443 to 981446 | VERIFIED |
| Granite 4.2 8B | IBM | `16a9369d0805f80b…` | `e75af35cfb081bff…` | 180 | 981442 to 981443 | VERIFIED |
| Phi-4 (14B) | Microsoft | `5652b9be0ea4ae28…` | `5b88253df1b117e2…` | 180 | 981482 to 981492 | VERIFIED |
| OLMo 2 13B Instruct | Ai2 | `a74b6af24a669ce8…` | `00c0c95691f9f228…` | 180 | 981443 to 981448 | VERIFIED |
| InternLM3 8B Instruct | Shanghai AI Laboratory | `e7b10f95f20a5c5a…` | `11b1e71e60ce161a…` | 180 | 981446 to 981450 | VERIFIED |
| Falcon3 10B Instruct | TII | `0025e285ea335c7e…` | `37b228d4a5f2e616…` | 180 | 981443 to 981448 | VERIFIED |

Each verdict is the same from `python/yoriai_attested_judge.py` and `js/attested_judge.js`.

**Boots that are not counted.** Seven of the models needed one boot. Phi-4 (14B) has four more, all published in `other_boots/`: one ended before any answer (blockstream.info: HTTP 404); two came to the end with 179 of 180 answers (no answer to G56: `refused: blockstream.info: HTTP 404`) and 179 of 180 answers (no answer to S09: `refused: blockstream.info: HTTP 404`); one came to the end with all 180. The program asks two public Bitcoin explorers for the newest block, and one of them now and then answered 404. That is a reason outside the program, so the plan has the model started again. After it had happened twice, three boots of it were started together, and it was fixed, before any vote had been looked at, that the counted one is the first started of those whose bundle verifies. The choice makes no difference to a single vote: every text of the other boots is the text of the counted one, character for character (`other_boots.py --check`). So this model answered the questions on four machines, and gave the same answers each time.

- Image: `ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:7d4f2fff7658b0ac0e0c4de695dc6676412821a5f26e640afca0f685b4562bb6`, built twice with the same bytes from commit
  `b914497` (workflow run 51600699480). `check_policy.json` lists this one image only.
- Machines: `c3-standard-8`, Intel TDX, the production Confidential Space image, in four of Google's regions.
- No raw TDX evidence came with these boots, so the check `evidence` is a skip: that the machines were real ones rests on
  Google's token.

## Results

The numbers are in `results.json`; `compute.py --check` computes them again from the bundles.

**1. Replay outside the enclave.**

Made on GitHub-hosted runners with the image's own llama-server (`.github/workflows/judge-replay.yml`). The files are in
`replays/`, and `replays.py --check` counts them again.

| model | same text, of 180 | same vote, of 180 | CPU of the runner | workflow run |
|---|---|---|---|---|
| `ministral-3-8b-instruct-2512-q4_k_m` | 180 | 180 | Intel(R) Xeon(R) 6975P-C | 51702861111 |
| `qwen3-8b-q4_k_m` | 180 | 180 | AMD EPYC 9V45 96-Core Processor | 51702309096 |
| `gemma-4-12b-it-qat-q4_0` | 180 | 180 | AMD EPYC 9V74 80-Core Processor | 51702364479 |
| `granite-4.2-8b-q4_k_m` | 180 | 180 | AMD EPYC 9V45 96-Core Processor | 51702415125 |
| `phi-4-q4_k` | 180 | 180 | Intel(R) Xeon(R) 6975P-C | 51702468426 |
| `olmo-2-1124-13b-instruct-q4_k_m` | 180 | 180 | AMD EPYC 9V45 96-Core Processor | 51702913721 |
| `internlm3-8b-instruct-q4_k_m` | 180 | 180 | Intel(R) Xeon(R) 6975P-C | 51702963568 |
| `falcon3-10b-instruct-q4_k_m` | 180 | 180 | Intel(R) Xeon(R) 6975P-C | 51702635875 |

**2. Votes.** All 1,440 answers could be read as a vote; none is missing.

**3. Each judge.** How many questions each model got right, next to the eight closed models of each set's own council (first round).

| model | grounding, of 59 | following, of 60 | scope, of 60 |
|---|---|---|---|
| `claude-sonnet-5-5` | 58 | 60 | 59 |
| `claude-opus-5-5` | 57 | 60 | 59 |
| `grok-4.6` | 58 | 60 | 58 |
| `gemini-3.1-pro-preview` | 57 | 60 | 58 |
| `gemini-3.8-flash` | 57 | 60 | 58 |
| `gpt-5.5` | 57 | 60 | 58 |
| `grok-4.7` | 58 | 60 | 57 |
| **Gemma 4 12B it** | 57 | 56 | 57 |
| `gpt-5.4-mini` | 53 | 52 | 45 |
| **Phi-4 (14B)** | 52 | 42 | 50 |
| **Ministral 3 8B Instruct 2512** | 49 | 38 | 52 |
| **Qwen3 8B** | 45 | 40 | 40 |
| **Granite 4.2 8B** | 42 | 36 | 40 |
| **Falcon3 10B Instruct** | 36 | 41 | 40 |
| **InternLM3 8B Instruct** | 41 | 35 | 40 |
| **OLMo 2 13B Instruct** | 25 | 34 | 38 |

**4, 5 and 6. The council.**

| | eight open models | eight closed models | all of them together | eight people |
|---|---|---|---|---|
| **Grounding 60**: effective voters | **2.355** | 1.092 | 1.883 | 2.296 |
| if dealt out at random | 2.464 | 1.096 | 2.102 | |
| the majority is right on | 76.3% | 96.6% | 96.6% | |
| no majority (a tie) | 5 | 1 | 0 | |
| correlation of the errors | 0.324 | 0.699 | 0.291 | |
| all of them wrong on | 1 | 1 | 0 | |
| **Following 60**: effective voters | **4.258** | 1.112 | 2.734 | 1.951 |
| if dealt out at random | 4.509 | 1.125 | 3.509 | |
| the majority is right on | 65.0% | 100.0% | 96.7% | |
| no majority (a tie) | 9 | 0 | 2 | |
| correlation of the errors | 0.240 | not defined | 0.236 | |
| all of them wrong on | 0 | 0 | 0 | |
| **Scope 60**: effective voters | **1.957** | 1.272 | 2.010 | 2.740 |
| if dealt out at random | 2.037 | 1.310 | 2.208 | |
| the majority is right on | 66.7% | 98.3% | 90.0% | |
| no majority (a tie) | 6 | 0 | 3 | |
| correlation of the errors | 0.565 | 0.545 | 0.419 | |
| all of them wrong on | 1 | 1 | 0 | |

"Effective voters" is how many independent voices the votes amount to (`SPEC.md`). "If dealt out at random" is the same
number when every question keeps its own answers but they are dealt out among the judges at random: a council far below
it holds groups that vote alike more than the questions explain. For the eight people it is the mean over groups of eight
drawn from the fifty who answered.

**How to read this.**

- *More makers gave more independent votes, and not better ones.* A council does not become better by the number of effective voters alone. The plan said so before the runs, and here is the case: the majority of the eight is right less often on every set than its best member alone, Gemma 4 12B it (57 of 59, 56 of 60, 57 of 60).
- *One small open model comes close to the closed ones.* Gemma 4 12B it, in a 4-bit file on four CPU cores, was right on 170 of the 179 questions. Of the closed models `gpt-5.4-mini` was right on 150 and the seven others on 175 to 177.
- *Different makers do not mean different mistakes.* On scope 60 the errors of these eight go together as much as those of the closed eight: the mean correlation is 0.565 here and 0.545 there. Where the models of eight makers are wrong about a source, they are mostly wrong in one direction: on grounding 60 and scope 60, 196 of the 248 wrong votes pass an answer that the people did not call supported.
- *Adding them to the closed eight does not help the majority.* The sixteen together are right on 96.6%, 96.7% and 90.0% of the questions, never more often than the closed eight alone.
- *What this does not separate.* These models differ from the closed ones in more than their makers: they are far smaller, run in 4 bits, and had to vote at once in a fixed form. The comparison is between two councils, not between open and closed models as such.
- *Next to people.* Eight people drawn from the fifty hold 2.296, 1.951 and 2.740. On following 60 these eight are more scattered than people (4.258), and on scope 60 less (1.957).

## What this does not show

- That a file is the model its maker describes. The SHA-256 shows which file answered.
- That the makers' training was independent.
- Anything about the same models at full precision, about larger ones, or about these when they are free to write in any form.
- That we started no other boot. The starts are not in the measurement log.

## Checking it yourself

```
python3 records/attested-judge-2/compute.py --check
python3 records/attested-judge-2/other_boots.py --check
python3 records/attested-judge-2/replays.py --check
python3 python/yoriai_attested_judge.py check records/attested-judge-2/bundle_<model>.json records/attested-judge-2/check_policy.json
```

To give a model's answers again on your own machine, see "Replaying a run" in [`ATTESTED_JUDGE.md`](../../ATTESTED_JUDGE.md).
