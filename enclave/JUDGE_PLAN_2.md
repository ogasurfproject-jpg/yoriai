# Plan of a council of open models whose every answer can be replayed

**Status, 2026-12-24: not run.** Six of the ten models passed the smoke test, so the eight seats could not be filled. No
model was asked any of the 180 questions under this plan. [`JUDGE_PLAN_3.md`](JUDGE_PLAN_3.md) takes its place. What
follows is the plan as it was written.

Written on 2026-12-24, before any answer of this council. This file, the question file and the policy are inside the
image (`/app/JUDGE_PLAN_2.md`, `/app/jobs/`, `/app/policy.json`), so the image digest that Google's token names fixes all
three.

## Why

The councils YORIAI has measured so far are made of closed models. Who answered is the provider's word, and nobody can
ask the same model again tomorrow and be sure of the same answer. The first runs of the attested judge
([`records/attested-judge-1/`](../records/attested-judge-1/)) showed that neither has to hold for open weights: the records
show which file answered, and the same requests sent to the same program file on other machines gave the same texts.

This plan makes a whole council that way: eight models from eight makers, asked every question of the three sets that
people have answered. Anyone will be able to check each answer without us, without Google and without the makers.
And it asks a question the closed councils left open. Eight judges from four companies held about one judge's worth of
independent opinion on these sets. Do eight judges from eight companies hold more, and are they right as often?

## Who sits

The council is the first eight models of `enclave/judge/policy.json`, in its order, that pass the smoke test below.

| Order | Model | Maker | File |
|---|---|---|---|
| 1 | Ministral 3 8B Instruct 2512 | Mistral AI | Q4_K_M |
| 2 | Qwen3 8B | Qwen (Alibaba) | Q4_K_M |
| 3 | Gemma 4 12B it | Google | QAT Q4_0, the one file the maker publishes |
| 4 | Granite 4.2 8B | IBM | Q4_K_M |
| 5 | Phi-4 (14B) | Microsoft | Q4_K, the maker's name for its medium 4-bit file |
| 6 | OLMo 2 13B Instruct | Ai2 | Q4_K_M |
| 7 | InternLM3 8B Instruct | Shanghai AI Laboratory | Q4_K_M |
| 8 | Falcon3 10B Instruct | TII | Q4_K_M |
| reserve | AFM 4.5B | Arcee AI | Q4_K_M |
| reserve | Minerva 7B Instruct | Sapienza NLP | Q4_K_M |

How the list was made, on 2026-12-24, from the makers' own repositories:

- one model for each maker, and the maker built it on a base model of its own;
- the maker itself publishes a GGUF file that anyone can download without an account;
- it answers without a reasoning phase and its prompt template does not write the day's date into the prompt, because
  a replay on another day would then send another prompt (this took out LLM-jp 4.1 8B);
- the pinned llama.cpp knows it (this took out Rnj-1);
- about 5 to 15 billion parameters, so that a run ends in under three hours on four cores.

Ministral and Qwen3 have already answered 60 of these 180 questions, and we have read those answers. We have not seen an
answer of any other model on the list to any of these questions.

**Smoke test.** `enclave/judge/smoke.py` asks each model four trial questions that are in none of the sets, on a machine of
GitHub's (`.github/workflows/judge-smoke.yml`). A model passes when llama.cpp loads it and each of the four replies holds a
vote that can be read. Whether the vote is right is not looked at. The reports are published.

## What is fixed

| What | Value |
|---|---|
| Questions | all 180 of grounding 60, following 60 and scope 60, one call each, in order: `enclave/judge/jobs/people-180-en.json`, SHA-256 `a189720baa9207200748e010489aef0d49ff68658245bac55c9c71a17226d57d`, made by `enclave/judge/make_job.py`. The first 60 are the file of the first runs, byte for byte. The texts are the ones the closed councils of the three sets were sent |
| Generation | as in the first runs: temperature 0, top-k 1, a fixed seed, no thinking, at most 512 tokens, 4 threads, no prompt cache |
| llama.cpp | commit `9b4a75c47316f83f3d14ab8ac1189d9f459b7c26`, built into the image |
| Machine | Google Cloud `c3-standard-8`, Intel TDX, the production Confidential Space image, in any of Google's regions that has one free |
| Runs | each model once: 8 boots, 1,440 answers |

One boot for each model is enough here, because the replay does the work of the second.

## What will be published

Everything, whatever the answers are: the eight bundles, the smoke reports, and any boot that starts and does not finish,
with the reason it gave. A boot that fails for a reason outside the program is started again and the failed one is named.
A model that cannot finish within the machine's three hours keeps its seat empty and is named; no reserve takes it,
because by then we would know who is left out.

## What will be compared

The program that computes 2 to 6 is `records/attested-judge-2/compute.py`, put in the repository together with this plan.
"Right" means the people's choice on grounding 60 and scope 60 (59 and 60 questions where it was not a tie) and the checking
program's answer on following 60, as in each set's own preregistration.

1. **Replay outside the enclave.** For each model, how many of the 180 texts come out the same on a machine of GitHub's with
   the image's own program.
2. **Votes.** Read by the rule of the council records. An answer that cannot be read is a missing vote and is counted as one.
3. **Each judge.** On each set, how many votes are right, next to the eight closed models (first round).
4. **Effective voters.** On each set, for the eight open models, next to the published numbers of the eight closed ones in
   the first round (1.092, 1.112 and 1.272) and of eight people drawn from the fifty (2.296, 1.951 and 2.740).
5. **The majority.** On each set, how often the majority of the eight open models is right, next to the closed eight.
6. **Shared errors.** The correlation of the errors and the number of questions that all eight get wrong, for both councils.

A higher number of effective voters is not by itself a better council: judges that make mistakes of their own also raise
it. So 4 is read together with 3 and 5.

## What these runs do not show

- That a file is the model its maker describes. The SHA-256 shows which file answered; what went into it is the maker's word.
- That the makers' training was independent. Models of different makers learn from overlapping text, and some of it was
  written by other models.
- Anything about the same models at full precision, or about larger ones.
- That we started no other boot. These starts are not in the measurement log. The answers are greedy and can be replayed, so
  another boot would give the same texts; the replay is there to show that.
