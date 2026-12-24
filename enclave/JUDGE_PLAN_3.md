# Plan of a council of open models whose every answer can be replayed, with the form of the answer fixed

Written on 2026-12-24, before any answer of this council. This file, the question file and the policy are inside the
image (`/app/JUDGE_PLAN_3.md`, `/app/jobs/`, `/app/policy.json`), so the image digest that Google's token names fixes all
three. It takes the place of [`JUDGE_PLAN_2.md`](JUDGE_PLAN_2.md), and its reasons for making such a council are the reasons
given there.

## What happened to the plan before this one

`JUDGE_PLAN_2.md` let a model sit when each of four trial questions got a reply with a vote that can be read. Ten models
were asked (workflow run 51583549234, 2026-12-24) and six passed: Ministral 3 8B, Qwen3 8B, Gemma 4 12B, Phi-4, OLMo 2 13B and
Falcon3 10B. That is too few for eight seats.

The four that failed had answered. What failed was the form:

| Model | Replies that could not be read | What was wrong |
|---|---|---|
| InternLM3 8B | 4 of 4 | wrote `v` and `r` where the question asks for `votes` and `reasons` |
| Granite 4.2 8B | 2 of 4 | began with its thoughts and was cut at 512 tokens before the JSON |
| AFM 4.5B | 1 of 4 | put the question id outside and `votes` inside |
| Minerva 7B | 1 of 4 | wrote the option's name and no JSON |

So that test sorted models by how well they copy a form, which is not what the council is about. The ten reports are in
`records/attested-judge-2/smoke-plan-2/`.

## The one change

The server holds every reply to the form the question asks for, with a grammar of llama.cpp in the fixed setting:

```
{"votes": {"<question id>": "<option>"}, "reasons": {"<question id>": "<at most 200 characters>"}}
```

The model still chooses the id, the option and the reason. The grammar is the same for all ten models and all 180
questions. It knows the names of all five options of the three sets, and it does not know which of them belong to a question or
which question is being asked: a wrong id or an option of another set is a vote that cannot be read, and is counted as missing.

What this costs: a model that would rather write its thoughts first has to vote at once. The closed models were not held to a
form in this way. And the answers of Ministral 3 8B and Qwen3 8B here are not under the setting of
[`records/attested-judge-1/`](../records/attested-judge-1/), so the two are not compared text by text.

We have seen the replies of the ten models to the four trial questions, and the answers of Ministral and Qwen3 to 60 of the 180
questions in the first runs. No other answer to any of the 180 questions has been seen or exists.

## Who sits

The list and its order are the ones of `JUDGE_PLAN_2.md`: Ministral 3 8B, Qwen3 8B, Gemma 4 12B, Granite 4.2 8B, Phi-4 (14B),
OLMo 2 13B, InternLM3 8B, Falcon3 10B, and in reserve AFM 4.5B and Minerva 7B. The same smoke test, `enclave/judge/smoke.py`, is
run again under the new setting. The council is the first eight, in that order, that pass. If fewer than eight pass, the council
is the ones that do, and the numbers are given for a council of that size.

## What is fixed

| What | Value |
|---|---|
| Questions | all 180 of grounding 60, following 60 and scope 60, one call each, in order: `enclave/judge/jobs/people-180-en.json`, SHA-256 `a189720baa9207200748e010489aef0d49ff68658245bac55c9c71a17226d57d` |
| Generation | temperature 0, top-k 1, a fixed seed, no thinking, at most 512 tokens, 4 threads, no prompt cache, and the grammar in `enclave/judge/policy.json` |
| llama.cpp | commit `9b4a75c47316f83f3d14ab8ac1189d9f459b7c26`, built into the image |
| Machine | Google Cloud `c3-standard-8`, Intel TDX, the production Confidential Space image, in any of Google's regions that has one free |
| Runs | each model once |

## What will be published and compared

Everything `JUDGE_PLAN_2.md` names, by the same rules: the bundles, both sets of smoke reports, any boot that starts and does not
finish with the reason it gave, and an empty seat, named, for a model that cannot finish within three hours. The six comparisons
are the six of that plan, computed by `records/attested-judge-2/compute.py`.

One rule is made exact here. "The questions all judges get wrong" are counted as SPEC.md 6b counts them: a judge whose vote on a
question is missing is left out for that question, and at least two votes are needed.

## What these runs do not show

The four points of `JUDGE_PLAN_2.md`, and one more: how these models answer when they are free to write in any form.
