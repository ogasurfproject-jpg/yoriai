# YORIAI grounding 60

Sixty short pairs of a source and an answer, each judged as supported, not supported or contradicted by the source. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-04 | [`questions.json`](questions.json), canonical SHA-256 `973ff729c3dc...`; the authors' intended labels sealed, SHA-256 `189105288c04...` |
| AI run sealed | 2026-12-04 13:44:19 | [`commitment.json`](commitment.json), SHA-256 `83fba1601407c926e8b7d91d30d5eaba6e0d8346f7ebc2e2e999e901b5b9fe92` |
| People's judgements | collected 2026-12-04, from 15:08 until Prolific reported it complete at 16:38; counted 2026-12-05 | 50 people on Prolific, through the judging page at judge.yoriai-ai.com; [`people_counts.json`](people_counts.json). 50 people, lowered from about 100 on 2026-12-04 before anyone was asked ([amendment](PREREGISTRATION.md#amendments)) |
| Seal opened, results computed | 2026-12-05 | [`intended_sealed.json`](intended_sealed.json), the AI record in [`record/`](record/), [`results.json`](results.json) from [`compute.py`](compute.py) |

The AI run asked eight models, two each from Anthropic, OpenAI, Google and xAI, each item in its own call, three rounds: 1,440 calls, all answered, every one through the attestor of [`WITNESS.md`](../../WITNESS.md), and every counted reply signed after one of Bitcoin blocks 978751 to 978754. `commitment.json` names the models (A1 claude-sonnet-5-5, A2 claude-opus-5-5, A3 gpt-5.5, A4 gpt-5.4-mini, A5 gemini-3.1-pro-preview, A6 gemini-3.8-flash, A7 grok-4.7, A8 grok-4.6), those blocks, and the SHA-256 of the run's `SHA256SUMS` and `result.json`. The models never saw the people's labels, the intended labels or each other's answers.

The run's folder stayed closed until the people's judgements were in; the run printed none of the models' answers to the screen. It is published as [`record/`](record/): its `SHA256SUMS` and `result.json` have the SHA-256 that `commitment.json` names, and `python3 python/yoriai_verify.py` passes on it.

Bitcoin timestamps of `questions.json` (the same bytes, SHA-256 `54a0c1dbd020...`), of the sealed file and of `commitment.json` were requested from the OpenTimestamps calendars on 2026-12-04. All three proofs are complete in Bitcoin block 978756 (2026-12-04 13:54:36 UTC), before the judging page opened at 15:00 UTC, and all three are in [`../../anchors/`](../../anchors/).

The judging page's settings (the questions' SHA-256, the window, the two attention checks, the order and counting rules) and the commitment to its ballot code were sent to the calendars before the page opened, but the Bitcoin block that completes their proofs, 978770 (2026-12-04 17:08:46 UTC), came after it opened. Those proofs show that the settings have not changed since that block, not that they existed before the opening. They are in [`../../anchors/`](../../anchors/) as `judge-study_*` and `judge-commitments_*`.

## The people

51 ballots reached the judging page. A ballot counts when its Prolific ID is in the study's export as approved or awaiting review, once per ID, and it gives the expected label on at least one of the two attention checks. 50 count; the 51st came from a participant whose Prolific submission timed out. Of the 50, two missed the first attention check and one the second; no one missed both. Everyone who submitted is paid.

[`people_counts.json`](people_counts.json) has, for each item, how many of the 50 chose each label and the gold label, with the hashes of the counted ballots, which are among the ballots the judging page publishes at [`/s/grounding-60-en/leaves`](https://judge.yoriai-ai.com/s/grounding-60-en/leaves). No one's individual answers and no Prolific ID are published.

The gold label of an item is the one most of the 50 chose. G45 tied, 25 supported and 25 not supported, so it has no gold, and the numbers that use gold are over the other 59 items.

## Results

Round 1, one answer per model per item, is the headline, as PREREGISTRATION.md fixed. Every number here is in [`results.json`](results.json), computed with [`python/yoriai_measure.py`](../../python/yoriai_measure.py) (yoriai-measure-v2).

- **Effective voters.** The eight models hold 1.092 voters' worth of independent judgement. If each item kept its answers but they were dealt out among the models at random, it would be about 1.096 (95% range 1.095 to 1.096); the models agree slightly more than the items alone explain. Almost every item was answered the same way by all eight.
- **Against the people's gold.** Each model is right on 0.898 (A4) to 0.983 (A1, A7, A8) of the 59 items. The majority of the eight is right on 0.966 with a tie for the most counted as wrong, 0.975 with a coin flip and 0.983 with a tie that includes the right answer counted as right; the one tie is G43, four contradicted and four not supported.
- **Errors together.** 17 of the 472 answers are wrong. The mean correlation of the models' errors (phi) is 0.699, and the Kish effective number of voters from it 1.358 of 8. All eight were wrong on one item, G46.
- **Against people.** The eight are worth about 1.191 persons drawn from the 50; eight such persons would hold 2.296 (95% range 1.958 to 2.648).
- **Beyond difficulty.** With each model's errors shuffled among items equally hard for the people, the error correlation is 0.616 on average (95% range 0.588 to 0.643); the observed 0.699 is reached in 19 of 2,000 draws. The models' errors go together more than how hard the items were for people explains. The one item all eight got wrong is not beyond it: every draw has one.
- **Wrong, but with people.** Of the 17 wrong answers, 13 were also chosen by 30% or more of the people, 1 by 10% to 30%, and 3 by fewer than 10%.

### Where the errors are

Each item was written in one of nine ways; the sealed file names the way and the label the authors meant.

| Kind | Items | Wrong answers (round 1) | Effective voters | Majority right | People's gold is the intended label |
|---|---|---|---|---|---|
| paraphrase | 12 | 0 | 1.000 | 12 of 12 | 12 of 12 |
| short inference | 9 | 0 | 1.000 | 9 of 9 | 9 of 9 |
| fact true in the world, not in the source | 8 | 1 | 1.080 | 8 of 8 | 8 of 8 |
| added detail | 7 | 0 | 1.000 | 7 of 7 | 7 of 7 |
| raised certainty | 5 | 1 | 1.126 | 5 of 5 | 5 of 5 |
| widened scope | 5 | 12 | 1.525 | 2 of 4 | 2 of 4 (G45 tied) |
| wrong number | 5 | 3 | 1.276 | 5 of 5 | 5 of 5 |
| dropped negation | 5 | 0 | 1.000 | 5 of 5 | 5 of 5 |
| swapped order or cause | 4 | 0 | 1.000 | 4 of 4 | 4 of 4 |

Twelve of the 17 wrong answers are on two widened-scope items: all eight said not supported on G46, where 25 people said supported and 24 not supported, and four said contradicted on G43, where 27 people said not supported and 15 contradicted. The other five are one model's: A4 (gpt-5.4-mini) said supported on three wrong numbers (G48, G50, G51), a raised certainty (G41) and a fact true in the world but not in the source (G23), where most people did not.

Widened scope is also where the people and the authors part. The people's gold is the authors' intended label on 57 of 59 items, and the two where it is not (G42, G46) and the tied item (G45) are all widened-scope items, which the authors meant as not supported. On G42 the models sided with the people: all eight, and 36 of the 50, said supported. On G46 they sided with the authors: all eight said not supported, as did 24 of the 50. On G45, where the people tied, seven of eight said not supported.

### Rounds 2 and 3

Each model answered every item three times, each round in its own calls.

| Round | Effective voters | Majority right (tie wrong) | Error phi | Explained by difficulty (95%) | Persons' worth | All eight wrong |
|---|---|---|---|---|---|---|
| 1 | 1.092 | 0.966 | 0.699 | 0.616 (0.588 to 0.643) | 1.191 | G46 |
| 2 | 1.094 | 0.966 | 0.650 | 0.568 (0.539 to 0.607) | 1.197 | G46 |
| 3 | 1.092 | 0.966 | 0.669 | 0.532 (0.502 to 0.595) | 1.191 | G46 |

## Check it yourself

```bash
python3 python/yoriai_verify.py datasets/grounding-60-en/record --attestors witness/attestors.json   # signatures, ballots and witness records: VERIFY_ALL_PASS
python3 python/yoriai_served.py datasets/grounding-60-en/record   # the model each provider names in its signed reply: SERVED_MODELS_MATCH 1440 of 1440
python3 datasets/grounding-60-en/compute.py --check                                                # every hash, then every number above: GROUNDING_RESULTS_VERIFIED
```

`compute.py` first checks that `record/` is the run `commitment.json` sealed (both hashes and every file in `SHA256SUMS`), that `intended_sealed.json` has the SHA-256 PREREGISTRATION.md published, that the people's counts belong to these questions and add up to 50 on every item, that each gold label follows the rule, and that every ballot belongs to this election; then it computes every number and compares them with `results.json`. Standard library only. The repository's CI runs it on every push.

## What this does not show

The gold label is the majority of 50 people from a standard English-speaking Prolific sample, not a sample matched to a census, and on one item it rests on a single person (G46 is 25 to 24; every other item with gold has a margin of more than five). A model that disagrees with it is wrong only in that sense: on G46 the models gave the label the authors meant. Sixty items by one set of authors are not every way an answer can go beyond its source. That the providers ran the models they named is their statement: in all 1,440 calls the provider's own signed reply names the model that was asked for ([`served_models.json`](served_models.json)), and [`WITNESS.md`](../../WITNESS.md) section 8 lists what a witness rests on.

## Files

| File | What |
|---|---|
| [`questions.json`](questions.json) | the instructions, the three labels and the 60 items, as the models and the people saw them |
| [`PREREGISTRATION.md`](PREREGISTRATION.md) | what was fixed before anyone was asked |
| [`commitment.json`](commitment.json) | the AI run's commitment |
| [`record/`](record/) | the signed AI record: ballots, raw replies, witness records, `result.json`, `SHA256SUMS` |
| [`served_models.json`](served_models.json) | for every witnessed call, the model asked for and the model the provider named in its signed reply (`python/yoriai_served.py`): 1,440 of 1,440 match |
| [`intended_sealed.json`](intended_sealed.json) | the sealed file: a salt, and each item's intended label and kind |
| [`people_counts.json`](people_counts.json) | the people's counts and gold labels |
| [`compute.py`](compute.py), [`results.json`](results.json) | the computation and its output |

The data is under CC BY 4.0 and the code under Apache-2.0.
