# ChaosNLI-MNLI, side by side with Kohli (2026)

Eight AI judges from four companies (Anthropic, OpenAI, Google, xAI) labelled the same 60 premise and hypothesis pairs of ChaosNLI-MNLI as entailment, neutral or contradiction. Each pair was put to each judge in its own call, in English, with the three standard labels and no abstain option, three rounds each. The judges did not see each other, the gold answer, the 100 human labels or the dataset's name.

The same signed ballots give both numbers: the label-free **effective voters** of YORIAI and the label-based **Kish effective voters** of Kohli, *Nine Judges, Two Effective Votes* ([arXiv:2605.29800](https://arxiv.org/abs/2605.29800)), from the correlation of the judges' errors against the majority of 100 human annotators.

## Check it yourself

From the root of this repository, Python 3.9 or later, standard library only, no network:

```bash
python3 python/yoriai_compare.py check --out records/compare-chaosnli-mnli-60-std
```

It runs the record's own verifier (`publish/yoriai_verify.py`: every signature, every vote read again from the raw replies, every number), recomputes the whole comparison from the signed ballots, and checks that `compare.json` is signed by the record's officer key. It ends with `COMPARE_VERIFIED` (about 30 seconds).

## Results

Round 1 is the headline: one answer per judge per pair, like one human label. The ranges are 95% bootstrap ranges over the 60 pairs (2,000 draws).

| | This record | Kohli (2026) |
|---|---|---|
| Judges, families, pairs | 8, 4, 60 | 9, 7, 1,000 |
| Mean error phi | **0.498** (0.392 to 0.602) | 0.391 |
| Kish effective voters | 1.782 of 8 (1.534 to 2.138) | 2.18 of 9 (2.07 to 2.31) |
| Kish at nine judges | 1.804 (1.547 to 2.177) | 2.18 |
| Label-free effective voters | 2.095 of 8 | not reported |
| Majority accuracy, a tie counts as wrong | 0.583 (best single judge 0.683) | |
| Majority accuracy, other tie rules | 0.617 with a coin flip, 0.650 with a tie that includes the right answer counted as right | |

Both Kish numbers come from the same unrounded mean error phi, 0.498484 (`mean_error_phi_precise`); the table rounds it to 0.498.

**Wrong together.** The judges' errors correlate at 0.498. Kohli's 0.391 lies just below the range of this record, and at nine judges this panel would hold 1.804 independent votes against Kohli's 2.18. On these 60 pairs the panel is wrong together at least as much as Kohli's. Sixty pairs give wide ranges, so this is a direction, not a precise gap.

**Moving together, without labels.** The label-free number is 2.095 of 8. If each pair kept its own answers and they were dealt out among the judges at random, it would be about 2.130 (95% range 2.112 to 2.141). The panel is below that range: the judges fall into groups that agree with each other more than the pairs alone explain. If each judge kept its own mix of labels but answered without regard to the pair, it would be about 7.038.

**The majority did not help.** The majority of the eight judges was right on 58.3% of the pairs, below the best single judge (68.3%). This counts a tie for the most votes as wrong. Four pairs (N06, N18, N22 and N56) were 4-4 ties between entailment and neutral, and the right answer, entailment, was in each tie. With a coin flip for each tie the majority would be right on 61.7% of the pairs, and counting every tie that includes the right answer as right, on 65.0%. Under all three rules it stays below the best single judge. Correlated errors outvote the judge that is right.

**Rounds.** Rounds 2 and 3 give the same picture: effective voters 2.150 and 2.015, Kish 1.810 and 1.703. The majority over the three rounds gives 1.997 and 1.687.

**Companies.** Errors of two judges from the same company correlate at 0.534 (4 pairs of judges), from different companies at 0.493 (24 pairs). Dealing the company labels out again 4,000 times, a gap this large comes up with p = 0.189. On these 60 pairs, the shared errors are not explained by company.

**People on the same pairs.** Eight virtual annotators drawn from each pair's 100 published human labels hold 4.190 label-free effective voters (95% range 3.585 to 4.851) and 5.469 Kish effective voters (4.127 to 7.434), and their majority is right on 78.0% of the pairs under the same tie rule (83.4% with a coin flip, 88.8% counting a tie that includes the right answer as right). The AI judges were unanimous on 21 pairs, where eight people would be on about 5.6, and on 6 of those 21 they were unanimous against the human majority. On the 16 pairs where people were divided (the most common of the 100 labels had less than 60%), the AI judges were unanimous on 8, where eight people would be on about 0.1. The judges' most common label differed from the human majority on 21 pairs: entailment became neutral 13 times, neutral became contradiction 7 times, entailment became contradiction once. Where people disagree is not where the AI judges disagree: the rank correlation of per-pair disagreement (entropy) is -0.299 between the AI judges and the 100 people, and 0.542 between groups of eight people and the 100.

**By the people's answer.** Split by the human majority label, the same round-1 ballots show where the judges are wrong together. Each group is measured as its own panel, with `joint_errors` (YORIAI 0.12.0): the pairs on which all eight judges were wrong, and the judge pairs the error correlation could use. A tie for the most votes counts as wrong, as above.

| Human majority | Pairs | Judges' majority right | Mean error phi | All eight judges wrong | Eight people, expected |
|---|---|---|---|---|---|
| entailment | 29 | 0.379 | 0.383 | 5 | 0.02 |
| neutral | 24 | 0.708 | 0.598 | 2 | 0.04 |
| contradiction | 7 | 1.000 | not read: 3 of 28 judge pairs usable | 0 | 0.01 |
| all | 60 | 0.583 | 0.498 | 7 | 0.07 |

On the 29 pairs where most people said entailment, the judges' majority was right on 11. Of the other 18, 13 moved to neutral, 1 to contradiction, and 4 are the 4-4 ties above. On 5 of the 29, all eight judges were wrong together; eight people drawn independently from each pair's 100 labels would all be wrong on about 0.02 of these pairs. One overall accuracy, 0.583, averages this group with the contradiction pairs, which the majority got right every time. On those 7 pairs most judges made no error at all, so only 3 of the 28 judge pairs had errors to correlate, and their mean error phi is not read. Rounds 2 and 3 give the same counts of pairs with all eight wrong: 6 and 5 of the entailment pairs, 2 and 2 of the neutral pairs, none of the contradiction pairs. The people column is the same independent draw as above. For this count of shared errors that makes it a floor, not a measurement: real annotators, who share habits, would all be wrong together on more pairs. For the effective voters further down the same draw is an upper bound. To recompute every number in this table from the signed ballots:

```bash
python3 records/compare-chaosnli-mnli-60-std/by_category.py     # BY_CATEGORY_VERIFIED
```

**Against the 100 people (YORIAI 0.13.0).** The same ballots, measured against the 100 human labels of each pair with `reference` (spec section 6c), with each round's own seed text:

| | Round 1 | Round 2 | Round 3 |
|---|---|---|---|
| The eight judges are worth, in persons drawn from each pair's 100 labels | 2.528 | 2.598 | 2.412 |
| Mean error phi | 0.498 | 0.489 | 0.528 |
| Mean error phi that the difficulty for people explains (95% up to) | 0.019 (0.071) | 0.025 (0.076) | 0.012 (0.064) |
| Pairs on which all eight judges are wrong | 7 | 8 | 7 |
| The same, explained by the difficulty for people | 0.029 | 0.052 | 0.029 |

Eight persons who each draw every answer from a pair's 100 labels hold 4.203 label-free effective voters; the eight judges hold as much as about 2.5 of them. To ask whether the judges are wrong together because the pairs are hard, each judge's errors are shuffled 2,000 times among pairs that are about as hard for people (tenths of the share of the 100 who disagree with the majority). That keeps each judge's accuracy at every level of difficulty and changes only which pairs it fails on. The draws put the mean error correlation near 0.02 and never reach 0.498, and they put the pairs on which all eight are wrong near 0.03, not 7. How hard a pair is for people hardly tells where the judges fail: the rank correlation between the share of people who disagree with the majority and the share of judges who are wrong is -0.054 in round 1. The judges' wrong answers are mostly ones a minority of people also gave (on average 26.4% of the 100; only 4 of 193 were given by fewer than 10%), and on 6 pairs all eight gave the same wrong answer. Read together: the judges are not stumbling on hard pairs; they take the same minority reading together. The persons are drawn independently, as in the people panel above, so they are an upper bound for real annotators. To recompute every number in this table from the signed ballots:

```bash
python3 records/compare-chaosnli-mnli-60-std/with_people.py     # WITH_PEOPLE_VERIFIED
```

## What is in this folder

| Path | What |
|---|---|
| `compare.json` | the comparison (`yoriai-compare-v3`), signed by the record's officer key |
| `by_category.py` | the split by the human majority label (added 2026-12-04, after the record was sealed; it only reads the ballots) |
| `with_people.py` | the judges against the 100 people of each pair (added 2026-12-04, after the record was sealed; it only reads the ballots) |
| `publish/definition.json` | the 60 pairs, the labels and the protocol; `ask` is `each_item` (one call per pair) |
| `publish/keys.json` | the public keys of the record's owner and officer |
| `publish/roster.json` | one attestation per judge: its key, provider and requested model |
| `publish/ballots/` | one signed ballot per judge and round: the 60 labels and a short reason for each |
| `publish/raw/` | every call's reply (`item_calls`); the verifier reads each label and reason again from its own reply |
| `publish/result.json` | the tally and the statistics, signed by the officer key |
| `publish/prompts.txt` | the exact prompts |
| `publish/votes.csv`, `report.html`, `badge.svg`, `SHA256SUMS` | the votes as a table, a readable report, the badge, the file hashes |
| `publish/yoriai_verify.py` and its core | the verifier that sealed this record |

The record's `keys.json`, `definition.json`, `result.json` and `compare.json` are also timestamped in Bitcoin with OpenTimestamps in [`../../anchors/`](../../anchors/), so the officer key is fixed outside the record as well. The `compare.json` reissued on 2026-12-02 is stamped too, in [`../../anchors/chaosnli-std-60_compare_c69c5514baac.json`](../../anchors/chaosnli-std-60_compare_c69c5514baac.json), first in Bitcoin block 978480.

## Corrections

**2026-12-02: `compare.json` reissued as `yoriai-compare-v3`.** Federico Blanco Sánchez-Llanos found two points, and we thank him for both.

1. The Kish number at nine judges was computed from the mean error phi rounded to three places (0.498), which gave 1.806, while the Kish number at eight judges used the unrounded phi. Both now come from the same unrounded phi, 0.498484: 1.782 at eight judges and 1.804 at nine. The same fix moves the nine-judge value of the majority over the rounds from 1.705 to 1.706.
2. The majority accuracy did not say how ties were counted. It counts a tie for the most votes as wrong. `majority_ties` now lists the ties and gives the accuracy with a coin flip among the tied answers and with a tie that includes the right answer counted as right, for round 1, each round, the majority over the rounds and the people.

The ballots, the sealed result and every other number are unchanged. The first `compare.json` (SHA-256 `315c026d28b5…`) stays in [`../../anchors/chaosnli-std-60_compare_315c026d28b5.json`](../../anchors/chaosnli-std-60_compare_315c026d28b5.json) with its Bitcoin timestamp.

## Limits

- Kohli asked each of nine judges once per pair at temperature 0 on 1,000 pairs. Here each judge was asked once per pair in each round at its provider's default temperature, on 60 pairs. Read the ranges.
- The Kish number depends on how many judges there are. Compare the mean error phi, or the Kish number at nine judges.
- Errors also correlate when the same pairs are hard for everyone. The people above show how much of that comes from the pairs alone.
- The virtual annotators are drawn independently from the 100 labels of each pair, so they share only what the pair makes everyone share. Real annotators also share habits, so their numbers are an upper bound for eight real people, not a measurement of them. The gold answer is the majority of the same 100 people, so their accuracy and Kish number lean in their favour; the label-free numbers do not use the gold answer.
- Model providers do not sign their replies, so the record cannot prove which model produced a reply. It proves what was recorded, by whom, and that the numbers follow from it.

## Data and license

ChaosNLI v1.0, MNLI matched (Nie, Zhou and Bansal, 2020), read from the community mirror at a fixed revision and checked against SHA-256 `8eb49b589488e7b1a9ec95fb8a864bd50f0509b4f808eed0aed3f8167617664d` before use. The 60 pairs are the first 60 rows by SHA-256 of `yoriai-chaosnli-v1|` followed by the row's uid.

ChaosNLI is released by its authors under Creative Commons Attribution-NonCommercial 4.0 (CC BY-NC 4.0). The premises, hypotheses and labels in this folder come from it and are used here for non-commercial research. They are not covered by the Apache license of this repository.
