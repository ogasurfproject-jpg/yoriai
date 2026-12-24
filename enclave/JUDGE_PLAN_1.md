# Plan of the attested judge's first runs

Written on 2026-12-24, before any run. This file, the question file and the policy are inside the image
(`/app/JUDGE_PLAN_1.md`, `/app/jobs/`, `/app/policy.json`), so the image digest that Google's token names fixes all
three. The records will say what happened; this file says what was meant to happen.

## Why

In the three series of the enclave fetch program (`records/`), which model answered is still the provider's word: the
weights of Claude, GPT, Gemini and Grok cannot be seen from outside. For a model whose weights are published this can
be shown. The runs planned here do that, and they can be repeated by anyone without an enclave, because the answers
are greedy: the same bytes sent to the same file should give the same text.

## What is fixed

| What | Value |
|---|---|
| Questions | all 60 of grounding 60, one call each, in order: `enclave/judge/jobs/grounding-60-en.json`, SHA-256 `b81ce926f6436bc78970e8c64050651071fb858783fe2ae65066d707f654a069`. The system and user texts are, byte for byte, the ones fixed in the run config `62dc340871574597` of the third series. Nothing is selected, so there is nothing to choose |
| Models | the two in `enclave/judge/policy.json`: Ministral 3 8B Instruct 2512 (Q4_K_M) from Mistral AI's own repository and Qwen3 8B (Q4_K_M) from Qwen's own, each at one commit, with its size and SHA-256 |
| Why these two | two separate publishers that publish a GGUF file themselves, under an open licence (Apache-2.0), and a size that answers in minutes on eight virtual CPUs. They were pinned on 2026-12-10. We have not seen an answer of either to any of these questions |
| Generation | temperature 0, top-k 1, a fixed seed, no thinking, at most 512 tokens, 4 threads, no prompt cache (`policy.json`) |
| llama.cpp | commit `9b4a75c47316f83f3d14ab8ac1189d9f459b7c26`, built into the image |
| Machine | Google Cloud `c3-standard-8`, Intel TDX, the production Confidential Space image |
| Runs | each model twice, on two machines made one after the other: 4 boots, 240 answers |

## What will be published

Everything: the four bundles, whatever the answers are, and any boot that starts and does not finish, with the reason
it gave. If a boot fails for a reason outside the program (no machine to be had, a download that breaks off), it is
started again and the failed one is named. If the program itself has to change, a new image and a new plan are made,
and this plan stays with what it led to.

The first finished boot of each model is the one whose votes count. The second is there for one question only: did the
same file give the same 60 texts on another machine?

## What will be compared

The program that computes 1, 3, 4, 5 and 6 is `records/attested-judge-1/compute.py`, put in the repository together with
this plan.

1. **Repeat.** For each model, how many of the 60 answer texts have the same SHA-256 in both boots.
2. **Replay outside the enclave.** `python/yoriai_judge_replay.py` sends the recorded request bytes to a llama.cpp server
   on a machine that is not ours (a GitHub-hosted runner), on the file fetched from its publisher, and counts the
   texts that come out the same. The CPU is named with the count. llama.cpp does not promise the same bits on every CPU, so
   a count below 60 is a result too.
3. **Votes.** Read from the answer text by the rule of the council records (`votesInReply`, WITNESS.md section 10; ENCLAVE_FETCH.md
   section 7). An answer that cannot be read is a missing vote and is counted as one.
4. **Against people.** How many of each model's votes differ from what the people of grounding 60 chose
   (`datasets/grounding-60-en/people_counts.json`), over the 59 questions where the people's choice was not a tie,
   next to the same count for the models of that council.
5. **Effective voters, the 20.** On the 20 questions of the third series: the eight models alone (published: 1.096), and with
   these two added, by the same measure (`yoriai-measure-v2`).
6. **Effective voters, all 60.** The same over all 60 questions, with the first round of grounding 60's own council (published:
   1.092) in place of the third series.

## What these runs do not show

- That the file is the model its publisher describes. The SHA-256 shows which file answered; what went into it is the
  publisher's word.
- Anything about closed models.
- That we started no other boot. Unlike the fetch program's runs, these starts are not in the measurement log yet. What
  limits the use of an unreported boot is that the questions, the models and the setting are fixed in the image and the
  answers are greedy, so another boot should give the same texts. The repeat and the replay test that.
