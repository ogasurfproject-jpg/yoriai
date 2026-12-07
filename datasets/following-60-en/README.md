# YORIAI following 60

Sixty short items, each a request, one rule about the form of the response, and the response; the question for each is whether the response keeps the rule. No one decides the gold answer: a short program checks each rule, and the program and its verdicts were sealed until the people's judgements were in. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-05 | [`questions.json`](questions.json), canonical SHA-256 `02ea7e16095e...`; the program and its verdicts sealed, SHA-256 `64183c4e9eca...` |
| AI run sealed | 2026-12-05 16:11:17 | [`commitment.json`](commitment.json), SHA-256 `39e5c195a1a7c3790e34ff7b94f7b44915189a951dec9e2766d0e3d196dcaf23` |
| People's judgements | opened on Prolific 2026-12-05 23:17, held by Prolific's routine review until 2026-12-07, reported complete 2026-12-07 10:42; counted 2026-12-07 | 50 people on Prolific, through the judging page at judge.yoriai-ai.com; [`people_counts.json`](people_counts.json) |
| Seal opened, results computed | 2026-12-07 | [`sealed.json`](sealed.json) and [`check.py`](check.py), the AI record in [`record/`](record/), [`results.json`](results.json) from [`compute.py`](compute.py) |

The AI run asked eight models, two each from Anthropic, OpenAI, Google and xAI, each item in its own call, three rounds: 1,440 calls, all answered, every one through the attestor of [`WITNESS.md`](../../WITNESS.md), and every counted reply signed after one of Bitcoin blocks 978890 to 978906. `commitment.json` names the models (A1 claude-sonnet-5-5, A2 claude-opus-5-5, A3 gpt-5.5, A4 gpt-5.4-mini, A5 gemini-3.1-pro-preview, A6 gemini-3.8-flash, A7 grok-4.7, A8 grok-4.6), those blocks, and the SHA-256 of the run's `SHA256SUMS` and `result.json`. The models never saw the program, the gold answers, the people's labels or each other's answers.

Google's two models refused every call at first: the Google project had reached its monthly spend cap, and each call came back HTTP 429. After the cap was raised, the run's second pass asked again every item left unanswered, and every one was answered. The record keeps the counted calls; the refused calls are not counted.

The run's folder stayed closed until the people's judgements were in; the run printed none of the models' answers to the screen. It is published as [`record/`](record/): its `SHA256SUMS` and `result.json` have the SHA-256 that `commitment.json` names, and `python3 python/yoriai_verify.py` passes on it.

Bitcoin timestamps of `questions.json` (the same bytes, SHA-256 `7061f810af0f...`), of the sealed file and of `commitment.json` were requested from the OpenTimestamps calendars on 2026-12-05. The proofs of `questions.json` and of the sealed file are complete in Bitcoin block 978892 (2026-12-05 14:07:13 UTC), and the proof of `commitment.json` in block 978911 (16:59:36 UTC), before the people's judgements opened on Prolific at 23:17 UTC. All three are in [`../../anchors/`](../../anchors/); the sealed file and its proof were published on 2026-12-07, after the people's judgements were in.

The judging page's settings (the questions' SHA-256, the window, the two attention checks, the order and counting rules, the Prolific completion code and study id) and the commitment to its ballot code were written when the page was deployed, at 16:50 UTC on 2026-12-05. Their proofs are complete in the same block 978911, before the study opened to people on Prolific. They are in [`../../anchors/`](../../anchors/) as `judge-study_following-60-en_*` and `judge-commitments_following-60-en_*`, published after the study closed, since the settings hold the completion code.

## The people

50 ballots reached the judging page. A ballot counts when its Prolific ID is among the study's submissions approved or awaiting review, once per ID, and it gives the expected label on at least one of the two attention checks. All 50 count: they came from the 50 participants whose submissions were awaiting review when the study was complete, matched by the fingerprint of their Prolific IDs; one more participant's submission timed out and left no ballot. One person missed the first attention check, and no one missed both. Everyone who submitted is paid.

[`people_counts.json`](people_counts.json) has, for each item, how many of the 50 chose each label and which label most of them chose, with the hashes of the counted ballots, which are among the ballots the judging page publishes at [`/s/following-60-en/leaves`](https://judge.yoriai-ai.com/s/following-60-en/leaves). No one's individual answers and no Prolific ID are published.

The gold answer of an item is the verdict of the sealed program: 30 responses keep their rule and 30 break it. Anyone can run [`check.py`](check.py) on the items in [`sealed.json`](sealed.json) and get the same answers. The people's majority agrees with the program on all 60 items, with no ties.

## Results

Round 1, one answer per model per item, is the headline, as PREREGISTRATION.md fixed. Every number here is in [`results.json`](results.json), computed with [`python/yoriai_measure.py`](../../python/yoriai_measure.py) (yoriai-measure-v2).

- **Effective voters.** The eight models hold 1.112 voters' worth of independent judgement. If each item kept its answers but they were dealt out among the models at random, it would be about 1.125 (95% range 1.123 to 1.127); the models agree slightly more than the items alone explain. All eight gave the same answer on 52 of the 60 items.
- **Against the program's gold.** Seven of the eight models are right on every item. A4 (gpt-5.4-mini) is right on 52 of 60 (0.867). The majority of the eight is right on all 60.
- **Errors together.** All eight wrong answers are A4's, so no item has two models wrong on it and no item has all eight wrong. The mean error correlation (phi) and the Kish effective number from it are undefined in round 1: a pair of models enters them only when each of the two is wrong on some item.
- **Against people.** The eight are worth about 1.290 persons drawn from the 50; eight such persons would hold 1.951 (95% range 1.643 to 2.295).
- **Beyond difficulty.** With no item wrong for two models, there is no shared error for the difficulty of the items to explain; the comparison is undefined in round 1.
- **Wrong, but with people.** Of A4's eight wrong answers, none was also chosen by 30% or more of the people, four by 10% to 30%, and four by fewer than 10%.

Not preregistered, from the counts alone: one person is right on 0.897 of the items on average, one model on 0.983.

### Where the errors are

| Kind | Items | A4's wrong answers (round 1) | Effective voters | Majority right | People's majority right |
|---|---|---|---|---|---|
| no commas | 6 | 1 | 1.138 | 6 of 6 | 6 of 6 |
| a letter that must not appear | 6 | 1 | 1.138 | 6 of 6 | 6 of 6 |
| a word used an exact number of times | 6 | 3 | 1.280 | 6 of 6 | 6 of 6 |
| an exact number of sentences | 6 | 0 | 1.000 | 6 of 6 | 6 of 6 |
| an exact number of bullet points | 6 | 1 | 1.138 | 6 of 6 | 6 of 6 |
| no capital letters | 6 | 1 | 1.138 | 6 of 6 | 6 of 6 |
| an exact last sentence | 6 | 0 | 1.000 | 6 of 6 | 6 of 6 |
| no digits | 6 | 0 | 1.000 | 6 of 6 | 6 of 6 |
| a word limit | 6 | 1 | 1.138 | 6 of 6 | 6 of 6 |
| a word that must not appear | 6 | 0 | 1.000 | 6 of 6 | 6 of 6 |

Six of A4's eight wrong answers say that a response breaks a rule it keeps (it is right on 24 of the 30 kept rules and 28 of the 30 broken ones). The effective voters are 1.163 on the kept rules and 1.058 on the broken ones.

### Rounds 2 and 3

Each model answered every item three times, each round in its own calls.

| Round | Effective voters | Majority right | Wrong answers | Error phi | Persons' worth | All eight wrong |
|---|---|---|---|---|---|---|
| 1 | 1.112 | 60 of 60 | 8, all A4 | undefined | 1.290 | none |
| 2 | 1.138 | 60 of 60 | 10, all A4 | undefined | 1.365 | none |
| 3 | 1.156 | 60 of 60 | 11, A4 10 and A8 1 | -0.058, from one pair | 1.407 | none |

In round 3 the error correlation rests on a single pair of models, so its Kish number (13.503, more than the eight voters) says little; read the wrong answers and the accuracies first.

## Read with the other sets

[`../people-sets/PREREGISTRATION.md`](../people-sets/PREREGISTRATION.md) fixed, before these people were counted, how the three sets are read together. On this set, C1 holds (the eight hold 1.112, below the 1.643 that eight people from the same pool reach at the bottom of their 95% range), and C2 cannot be measured, since no two models were wrong on the same item. `python3 datasets/people-sets/pooled.py` recomputes each published set and prints the reading; it waits for scope 60.

## Check it yourself

```bash
python3 python/yoriai_verify.py datasets/following-60-en/record --attestors witness/attestors.json   # signatures, ballots and witness records: VERIFY_ALL_PASS
python3 python/yoriai_served.py datasets/following-60-en/record   # the model each provider names in its signed reply: SERVED_MODELS_MATCH 1440 of 1440
python3 datasets/following-60-en/compute.py --check                                                # every hash, then every number above: FOLLOWING_RESULTS_VERIFIED
```

`compute.py` first checks that `record/` is the run `commitment.json` sealed (both hashes and every file in `SHA256SUMS`), that `sealed.json` has the SHA-256 PREREGISTRATION.md published, that `check.py` is the program sealed in it, byte for byte, and gives every item the gold answer sealed with it, that every item's rule and response in the sealed file are the ones `questions.json` showed the judges, and that the people's counts belong to these questions; then it computes every number and compares them with `results.json`. Standard library only. [`served_models.json`](served_models.json) is the table `yoriai_served.py` writes.
