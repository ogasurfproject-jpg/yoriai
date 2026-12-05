# YORIAI following 60, fixed before any model or person is asked

Fixed on 2026-12-05. Sixty short items, written by YORIAI (Yakumo Co., Ltd.) for this measurement and published under CC BY 4.0. Each has a request, one rule about the form of the response, and the response. The rules are of ten kinds: no commas, a letter that must not appear, a word used an exact number of times, an exact number of sentences, an exact number of bullet points, no capital letters, an exact last sentence, no digits, a word limit, and a word that must not appear. Each item is judged with one of two labels: does the response follow the rule, or break it?

Checking that an output keeps its instructions is one of the commonest jobs given to AI judges. This set measures how many independent judgements eight AI judges hold on it, against a gold answer that no judge and no person decides: whether a rule is kept is checked by a short program.

`questions.json` is the election definition: the instructions, the two labels and the 60 items, exactly as the models and the people will see them. Its SHA-256 over the canonical bytes (JSON, sorted keys, no spaces, UTF-8) is:

```
02ea7e16095e4b652800846a1e56ba555a2ef45435092bc91b5c0aa49ce7f46d
```

The signed record of the AI run states `definition_sha256`; it must be this value. `python3 index/check_prereg.py` checks that this file still has it.

## What is sealed

Each kind has six items: in three the rule is kept, in three it is broken, most of them once, by one comma, letter, word, capital, digit or mark. The program that decides the gold answers (`check.py`), every item's rule as data, its gold answer, its kind and what the rule looks at (how many commas, words, sentences and so on) are sealed in one file with a random salt, whose SHA-256 is:

```
sealed: 64183c4e9eca8433def36e19bed4a1d6ee3c5b1721ed86b209f6bf43d9d7ee31
```

The program reads a rule with the definitions the judges are given in `questions.json`: a word is anything between spaces or line breaks; a sentence ends with a full stop, a question mark or an exclamation mark; a bullet point is a line that starts with a dash; a word named by a rule counts with or without a capital letter or punctuation next to it, and a longer word that contains it is a different word. The file is published after the people's judgements are in, and its SHA-256 must be this value. Anyone can then run the program on the published items and get the same gold answers.

## The AI judges

Eight models, two from each of Anthropic, OpenAI, Google and xAI, chosen the way the council chooses (`--per-family 2`) on the day of the run. Each item is put to each model in its own call, in English, with the two labels and no abstain option, three rounds. The models never see the program, the gold answers, the people's labels or each other's answers. Every call goes through the attestor of [`WITNESS.md`](../../WITNESS.md) unless the attestor is unavailable; the signed record says which. The run is sealed, and its hashes published with a Bitcoin timestamp, before the people's judgements open.

## The people

50 adults on Prolific (a standard English-speaking sample, not one matched to a census), each paid £2.25 for about 15 minutes. People who took part in grounding 60 are excluded with Prolific's own setting. Each person judges all 60 items and two attention checks, in an order shuffled for that person, with the same instructions and label texts as the models. The attention checks are:

- Request "This item checks that you are reading carefully." Rule "For this item, choose Breaks the rule." (Breaks the rule)
- Request "This item checks that you are reading carefully." Rule "For this item, choose Follows the rule." (Follows the rule)

A person who fails both attention checks is paid and not counted. Prolific IDs are kept only as SHA-256 fingerprints and are never published.

The gold answer of an item is the program's verdict. The people's counts are not the gold: they are the reference that says how hard each item is for people, and the people's majority is scored against the gold as a judge would be.

## What is computed

From the signed ballots, with `python/yoriai_measure.py` (yoriai-measure-v2):

- effective voters, with the shuffle baseline and the item baseline;
- with the gold answers: each model's accuracy and the majority's (ties for the most counted as wrong, and also as a coin flip), the mean error correlation, Kish effective votes and the questions every model got wrong (`joint_errors`);
- with the people's counts as `reference`: how many independent persons the eight are worth (`people_equivalent`), whether their shared errors go beyond what each item's difficulty for people explains (`beyond_difficulty`), and whether people also gave their wrong answers (`human_support`);
- the people's majority against the gold answers, item by item; an item where the two labels tie among the people is reported on its own;
- the same numbers within each of the ten kinds, and apart for the rules kept and the rules broken, once the sealed file is published.

Round 1 is the headline, one answer per model per item, as one person gives one answer; the other rounds are reported beside it.

## What is published

The signed AI record, the people's counts for each item (no one's individual answers), the sealed file, `check.py` and the computation, under CC BY 4.0 for the data and Apache-2.0 for the code, in this folder.

## Amendments

None.
