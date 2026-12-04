# YORIAI grounding 60, fixed before any model or person is asked

Fixed on 2026-12-04. Sixty short pairs of a source and an answer, written by YORIAI (Yakumo Co., Ltd.) for this measurement and published under CC BY 4.0. Each is judged with one of three labels: is the answer supported by the source, not supported, or contradicted? Panels of AI judges are asked this all the time; this set measures how many independent judgements eight AI judges really hold on it, and how far their shared mistakes go beyond what people find hard.

`questions.json` is the election definition: the instructions, the three labels and the 60 items, exactly as the models and the people will see them. Its SHA-256 over the canonical bytes (JSON, sorted keys, no spaces, UTF-8) is:

```
973ff729c3dccf3fc8fa466b0f5e2a09b650054a42215e39fc8210c5ef30dbd0
```

The signed record of the AI run states `definition_sha256`; it must be this value. `python3 index/check_prereg.py` checks that this file still has it.

## What is sealed

The authors wrote each item with a label in mind and in one of nine ways of making it (a paraphrase, a short inference, a fact true in the world but not in the source, an added detail, raised certainty, a widened scope, a wrong number, a dropped negation, a swapped order or cause). Those intended labels and kinds are not the gold answer, and showing them now would let anyone judge with them in hand. They are sealed in a file, with a random salt, whose SHA-256 is:

```
sealed: 189105288c04f35f799814d4da34b437097481000ae7b6f04b93f06ab1bbaf21
```

The file is published after the people's judgements are in, and its SHA-256 must be this value.

## The AI judges

Eight models, two from each of Anthropic, OpenAI, Google and xAI, chosen the way the council chooses (`--per-family 2`) on the day of the run. Each item is put to each model in its own call, in English, with the three labels and no abstain option, three rounds. The models never see the people's labels, the intended labels or each other's answers. Every call goes through the attestor of [`WITNESS.md`](../../WITNESS.md) unless the attestor is unavailable; the signed record says which. The run is sealed, and its hashes published with a Bitcoin timestamp, before the people's judgements open.

## The people

About 100 adults on Prolific (a standard English-speaking sample, not one matched to a census), each paid £2.25 for about 15 minutes. This number was lowered to 50 before anyone was asked; see [Amendments](#amendments). Each person judges all 60 items and two attention checks, in an order shuffled for that person, with the same instructions and label texts as the models. The attention checks are:

- Source "This item checks that you are reading carefully." Answer "For this item, choose Contradicted." (Contradicted)
- Source "This item checks that you are reading carefully." Answer "For this item, choose Not supported." (Not supported)

A person who fails both attention checks is paid and not counted. Prolific IDs are kept only as SHA-256 fingerprints and are never published.

The gold answer of an item is the label most counted people chose. An item where two labels tie for the most has no gold and is reported on its own.

## What is computed

From the signed ballots, with `python/yoriai_measure.py` (yoriai-measure-v2):

- effective voters, with the shuffle baseline and the item baseline;
- with the gold answers: each model's accuracy and the majority's (ties for the most counted as wrong, and also as a coin flip), the mean error correlation, Kish effective votes and the questions every model got wrong (`joint_errors`);
- with the people's counts as `reference`: how many independent persons the eight are worth (`people_equivalent`), whether their shared errors go beyond what each item's difficulty for people explains (`beyond_difficulty`), and whether people also gave their wrong answers (`human_support`);
- the same numbers within each of the nine kinds, once the sealed file is published;
- how often the people's gold answer is the authors' intended label.

Round 1 is the headline, one answer per model per item, as one person gives one answer; the other rounds are reported beside it.

## What is published

The signed AI record, the people's counts for each item (no one's individual answers), the sealed file, and the computation, under CC BY 4.0 for the data and Apache-2.0 for the code, in this folder.

## Amendments

- 2026-12-04, before anyone was asked: the number of people is lowered from about 100 to 50, for cost. Nothing else changes: the pay (£2.25 for about 15 minutes), the sample, the shuffled order, the attention checks and the rule for counting a person, the gold rule and its ties, and every number under "What is computed". The judging page takes no answers before 2026-12-04 15:00 UTC, and the AI run's folder was still closed when this was decided. `questions.json` keeps "about 100 people" in its `gold` field, because the AI run used it and its SHA-256 is fixed above; this amendment governs. With 50 people each gold answer rests on fewer judgements, so more items may tie for the most and have no gold; they are reported on their own, as before.
