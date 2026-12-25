# Plan of signed answers that any computer can repeat to the last bit

Written on 2026-12-25, before any answer of an enclave under it. This file, the question file, the policy and the modules
are inside the image (`/app/JUDGE_PLAN_4.md`, `/app/jobs/`, `/app/policy.json`, `/app/portable/modules/`), so the image digest
that Google's token names fixes all four.

## Why

The records of the attested judge so far carry two things: a signature that says which file of weights gave an answer, and
the bytes that let anyone ask that file again. The second had a condition. The same text came back when the replay used the
image's own program on a processor that can run it, and a build for other processors gave other texts for some questions
([`records/attested-judge-1/`](../records/attested-judge-1/)). A phone, a Mac or an older laptop could not check anything.

[`portable/`](../portable/) removes the condition: the same llama.cpp as WebAssembly, whose arithmetic has one result on every
processor. On GitHub's machines (Linux on Intel, AMD and ARM, Windows, and Macs for three of the four models) four small models gave the
same text and the same bits in every logit for all 48 questions asked ([`records/portable-judge-1/`](../records/portable-judge-1/)).
No enclave has run it yet. This plan makes it the enclave's own engine, so that a signed answer and the means to repeat it on
whatever computer the reader has come together.

## Who answers

The four models of `portable/models.json`, each in one boot. No model is chosen by how it answers.

| Model | Maker | File | Module |
|---|---|---|---|
| Ministral 3 3B Instruct 2512 | Mistral AI | Q4_K_M | `mt32` |
| Granite 4.2 3B | IBM | Q4_K_M | `mt32` |
| Qwen3 4B | Alibaba | Q4_K_M | `mt32` |
| Gemma 4 E2B it | Google | QAT Q4_0 | `mt64` |

They were picked before any of them had answered, because the makers themselves publish the files and a laptop can hold them.
They are smaller than the models of the council of eight, and we expect them to be right less often.

## What is fixed

| What | Value |
|---|---|
| Questions | all 180 of grounding 60, following 60 and scope 60, one call each, in order: `enclave/judge/jobs/people-180-en.json`, SHA-256 `a189720baa9207200748e010489aef0d49ff68658245bac55c9c71a17226d57d` |
| Generation | the setting of [`JUDGE_PLAN_3.md`](JUDGE_PLAN_3.md), with its grammar: temperature 0, top-k 1, a fixed seed, no thinking, at most 512 tokens, no prompt cache |
| Engine | the modules of `portable/modules.sha256`, 7 threads. The number of threads does not change the bits |
| Machine | Google Cloud `c3-standard-8`, Intel TDX, the production Confidential Space image, in any of Google's regions that has one free |
| Runs | each model once: 4 boots, 720 answers |

## What we have already seen

Each of the four models has answered 12 of the 180 questions on GitHub's machines, every 15th, and those answers are
published. No other answer of these four files to any of the 180 questions has been seen or exists as far as we know.

## What will be compared

The program that computes 1, 3 and 4 is `records/attested-judge-3/compute.py`, put in the repository together with this plan.

1. **The enclave against bits published before it ran.** For each of the 48 questions and models of
   `records/portable-judge-1/`, is the SHA-256 of the logits that the enclave signs the one GitHub's machines gave?
2. **Every answer again.** All 720 are asked again outside the enclave on GitHub's machines, on Linux on x86-64 and on Linux on ARM, and
   every 15th also on Windows, with `portable/replay.mjs`. For how many are the text, the tokens and the bits of every logit
   the signed ones?
3. **Each judge.** On each set, how many votes are right, by the rules of [`JUDGE_PLAN_2.md`](JUDGE_PLAN_2.md).
4. **The four together.** Effective voters, the right answers of the majority and the shared errors, next to the closed eight.
   A council of four can hold at most four votes, so these numbers are not set against those of eight open models.

One difference in 1 or 2 is enough to show that the claim of `portable/` is false for that model, and it is published as such.
A GitHub machine that does not finish is named and started again; it is not counted as a difference.

## What will be published

Everything, whatever the answers are: the four bundles, every replay report, and any boot that starts and does not finish,
with the reason it gave. A boot that fails for a reason outside the program (the publisher, the network, the Bitcoin explorers,
the machine) is started again and the failed one is named. If two boots of a model reach their end, the one started first
counts and the other is published beside it. A model that cannot finish within the machine's six hours keeps its place
empty and is named.

## What these runs do not show

- That an answer is right. The bits of a wrong answer repeat just as well.
- That a file is the model its maker describes, or anything about the same models at full precision.
- That the enclave was a real one beyond what Google's token says, when no raw TDX evidence comes with a boot.
- Anything about processors nobody has tried. The specification of WebAssembly says they agree; the replays test the ones in
  the reports.
