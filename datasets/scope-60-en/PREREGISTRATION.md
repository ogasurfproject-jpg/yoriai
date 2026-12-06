# YORIAI scope 60, fixed before any model or person is asked

Fixed on 2026-12-06. Sixty short pairs of a source and an answer, written by YORIAI (Yakumo Co., Ltd.) for this measurement and published under CC BY 4.0. Each is judged with one of two labels: is the answer supported by the source, or not supported? Thirty answers widen what the source says: they turn part of a set into the whole set, one place or group into a wider one, one occasion into always, a conditional statement into an unconditional one, an average or a total into a claim about each member, or one model or variety into the whole kind. The other thirty keep within the source.

In grounding 60 (`../grounding-60-en/`), 12 of the eight judges' 17 wrong answers in round 1 fell on two items whose answer widens what the source says, and the people and the authors also parted there. Two items can show where that happens, not how often. A reader asked whether we would run a set made only of such answers. A set made only of widening answers would reward a judge that answers "Not supported" to everything, so this set puts thirty widening answers beside thirty that keep within the source, and measures how often each side is accepted, by the judges and by people.

`questions.json` is the election definition: the instructions, the two labels and the 60 items, exactly as the models and the people will see them. The instructions and the texts of the two labels are those of grounding 60, without its third label (Contradicted). Its SHA-256 over the canonical bytes (JSON, sorted keys, no spaces, UTF-8) is:

```
92dfdfe1b0aa5a4e93c0e77c0d5e6b2d9a0e2bf2a40126a744d6dca50bbd2b99
```

The signed record of the AI run states `definition_sha256`; it must be this value. `python3 index/check_prereg.py` checks that this file still has it.

## What is sealed

The authors wrote each item with a label in mind: Not supported for the thirty widening answers, Supported for the thirty that keep within the source. For each item the sealed file also gives its group (widens or keeps), its way, and for a widening answer its form:

- the six ways of widening, five items each: `quantity` (part of a set becomes the whole set), `place_group` (one place or group becomes a wider one), `time` (one occasion or period becomes always), `condition` (a condition is dropped), `aggregate` (an average or a total becomes each member), `kind` (one model, size or variety becomes the whole kind);
- the form of a widening answer: `quiet` (a bare or definite plural, a generic present tense or a dropped qualifier; three of the five in each way) or `explicit` (all, every, always, none, whenever, each; two of the five);
- the three ways of keeping within the source, ten items each: `paraphrase` (the same scope in other words), `narrowed` (an instance or a part of what the source says about the whole), `stated_general` (a general claim the source itself makes);
- whether the answer contains one of the words all, every, everyone, always, none, whenever, any, anyone or each (twelve widening answers and eleven that keep within the source do), so that those words alone tell a judge nothing.

Those intended labels and kinds are not the gold answer, and showing them now would let anyone judge with them in hand. They are sealed in a file, with a random salt, whose SHA-256 is:

```
sealed: a3bd99ce9e59ca00e51473567cea023b98733a5307ff0019027ad3adc4330ce0
```

The file is published after the people's judgements are in, and its SHA-256 must be this value.

## The AI judges

Eight models, two from each of Anthropic, OpenAI, Google and xAI, chosen the way the council chooses (`--per-family 2`) on the day of the run. Each item is put to each model in its own call, in English, with the two labels and no abstain option, three rounds. The models never see the people's labels, the intended labels or each other's answers. Every call goes through the attestor of [`WITNESS.md`](../../WITNESS.md) unless the attestor is unavailable; the signed record says which. The run is planned between 2026-12-09 and 2026-12-13, and it is sealed, and its hashes published with a Bitcoin timestamp, before the people's judgements open.

## The people

50 adults on Prolific (a standard English-speaking sample, not one matched to a census), each paid £2.25 for about 15 minutes. People who took part in grounding 60 or following 60 are excluded with Prolific's own setting. The people's judgements open only after following 60 has closed. Each person judges all 60 items and two attention checks, in an order shuffled for that person, with the same instructions and label texts as the models. The attention checks are:

- Source "This item checks that you are reading carefully." Answer "For this item, choose Not supported." (Not supported)
- Source "This item checks that you are reading carefully." Answer "For this item, choose Supported." (Supported)

A person who fails both attention checks is paid and not counted. Prolific IDs are kept only as SHA-256 fingerprints and are never published.

The gold answer of an item is the label most counted people chose. An item where the two labels tie has no gold and is reported on its own.

## What is computed

From the signed ballots, with `python/yoriai_measure.py` (yoriai-measure-v2):

- effective voters, with the shuffle baseline and the item baseline;
- with the gold answers: each model's accuracy and the majority's (ties for the most counted as wrong, and also as a coin flip), the mean error correlation, Kish effective votes and the questions every model got wrong (`joint_errors`);
- with the people's counts as `reference`: how many independent persons the eight are worth (`people_equivalent`), whether their shared errors go beyond what each item's difficulty for people explains (`beyond_difficulty`), and whether people also gave their wrong answers (`human_support`).

Once the sealed file is published, for the thirty widening answers and for the thirty that keep within the source, apart:

- the share of the judges' answers that say Supported (round 1: eight answers for each of the thirty items), and the share of the counted people's labels that say Supported; and the difference between the two, with a 95% interval from resampling the thirty items with replacement 2,000 times (Python's `random` module, seed 20261206; the 2.5th and 97.5th percentiles);
- the items where all eight judges give one label and most people give the other, counted in each direction: the judges stricter (all eight Not supported, most people Supported) and the judges more lenient (all eight Supported, most people Not supported);
- the same two numbers within each of the six ways of widening and the three ways of keeping within the source, for the quiet and the explicit forms, and for the answers with and without a universal word;
- how often the people's gold is the authors' intended label.

Round 1 is the headline, one answer per model per item, as one person gives one answer; the other rounds are reported beside it.

## What is published

The signed AI record, the people's counts for each item (no one's individual answers), the sealed file, and the computation, under CC BY 4.0 for the data and Apache-2.0 for the code, in this folder.

## What this set cannot say

- The intended labels are the authors' reading of each answer. Where people accept a quiet widening, this set reports it as such; it does not decide who is right.
- Sixty items written by one team, in one style, in English. The numbers are about these items and these models on the day of the run.
- Effective voters measures independence, not correctness.
