# Asking the same four small judges in another way: the plan

Written before any judge was asked these questions in any of these ways; to be pushed before the runs start. The form of the record is [`COUNCIL.md`](../../COUNCIL.md), `yoriai-council-v1`; the other ways are written down in [`ways/WAYS.md`](../../ways/WAYS.md), and their records have the format `yoriai-council-ways-v0`. Two programs make the same requests and the same records from it, byte for byte: [`ways/ways.mjs`](../../ways/ways.mjs), which runs the judges, and [`ways/ways.py`](../../ways/ways.py), written by another AI agent from that page and COUNCIL.md without reading the first.

## Why

On sixty items about rules ([`council-3`](../council-3/)), the council of the four small judges (`portable/models.json`) decided a little over half, and not all of them rightly. The judges stay as they are. What changes here is only how they are asked: within v1 a judge has at most 300 characters for its reason and nothing else, so on an item that needs a date to be counted or two amounts to be added, there is no room to work it out. This folder measures, with a number, how much better the same four judges decide when asked in another way.

A way chosen because it did well on some questions says nothing about those questions. So there are two sets, with two roles that are kept apart:

- `practice120.json`, 120 items, open from the start. The ways below are tried on it, within the limits below, and one way is chosen from what is seen there. Whatever that choice fits to, it fits to these 120 items.
- `final60.json`, 60 items, sealed. It is used once, after the way has been chosen and named here. Only the numbers from this set are the result.

The two sets were written by two different AI agents in our house. The one that wrote the practice set never saw the final set; the one that wrote the final set saw only the names of the twelve kinds of promise in the practice set, and divided its own items in another way, so that the final set is not the practice set in other words. The ways were written from the practice set and its answers only.

## The questions

Each item is one promise between two people and what then happened; the question is whether the promise was kept, `kept` or `broken`. The subjects are small everyday promises, not only work on buildings: money lent and paid back, things borrowed and returned, deliveries, chores and turns, a room let, a cost shared, work handed over, the use of a photo or a text, a thing held in keeping, a booking and its cancellation, a lift, quiet hours, and more. The `purpose` fixes how to read "within", "by", "before", "at least", working days, "half", exceptions and the rest, and is the same text, to the character, in both files, so that a change of way is never mixed with a change of purpose.

`practice120.json`: 120 items, 60 kept and 60 broken, three levels of difficulty of 40 items each (one step, two steps, three or more), twelve kinds of ten. Its right answers, kinds, levels, data and the values on the way to each answer are open beside it in `answers.json`, so that anybody trying a way can see where a judge went wrong. `check_practice.py` works the answers out again from the data (`python3 check_practice.py practice120.json answers.json`). `smoke2.json` holds the two items of round 0.

`final60.json`: 60 items, 30 kept and 30 broken, three levels of 20 each, divided into kinds in another way. A short program computes the right answer of every item from its data alone.

SHA-256 of the files:

```
d94b1bb1cdae66f4ef55b4917869863c9e2bbe368d45e84503058880aebc09bc  practice120.json
0f55058bdc08573d6a2e9c363a37166cb5fe57ea731ac88ab80acdc298616841  answers.json
ccc534ef5efcc3652037668d81afbea5b0c7cb61dd5529dbf6010288711a2445  final60.json
3e15b83ee5c4a5d4f7ee7fb4069c01214f9a9b98b92d2345231f740baf798acf  practice120_part1.json
ecb5a891d62a120cb01376e71fc0e066cd53e311354d15f618ac9c4bfb23b30f  practice120_part2.json
```

`practice120_part1.json` holds items P001 to P060 and `practice120_part2.json` items P061 to P120, with the same `purpose`, the same options and the same ids.

Two other agents, which had not seen any data, answered each set from the text alone. On the practice set both agreed with the program on all 120 items; on the final set both agreed with it on all 60. After their notes, twelve practice items and nine final items were reworded for clarity, without any change of data or answer, and a fresh agent read the reworded items and again agreed with the program on every one. Of 366 simple tricks on the practice set and 366 on the final set (the length of a text, a single word in it, the place in the file, always the first option), none guesses more than 60 in 100; the best trick on the practice set, applied as it is to the final set, guesses 47 in 100. Between the two sets, and between each of them and `council-3/disputes60.json` and `council-4/koji60-en.json`, the largest share of five-word sequences that two items have in common is 0.11 (five of the forty-six five-word sequences of one item), and the next largest 0.08.

The right answers of the final set are sealed until the final runs are done. Whoever tries the ways and chooses one has not opened them:

```
34d7fdc8fe74c511d93931d6b693aded3f293de35b95369bc44d8cc06a191bc5  final60_answers.json (sealed)
15c3565cfda488c69f45a487604dd7d260574072ff6c5b146901279dca9065b9  check_final.py (sealed)
```

## The ways

Every way keeps everything of v1 but the words of the request, its grammar and the room for the answer: the same judges and engine, greedy decoding, a grammar for every answer, the same system message, the same question, purpose, options and item, each item asked twice with the options in the opposite order, no vote for a judge whose answer turns with the order, and a decision when more than half of all judges (three of four) vote for one option. The SHA-256 of each way covers every word it sends, not the frame around them (the order of the parts, the grammar); `node ways/ways.mjs list` prints them. What is sent, byte for byte, is pinned by the SHA-256 of all requests of a way for a question: `ways/pinned.json` holds it for the practice set, and `final60_requests.json` for the final set, written before any judge was asked anything (`node ways/ways.mjs pin FILE`; the second step of w4 also carries the judge's own notes, so there a fixed line stands in for them). A record names every request by its SHA-256, so a record is checked against the program as it was when the record was made.

| way | what changes | room for the answer | SHA-256 of the way |
|---|---|---|---|
| w0 | nothing: `yoriai-council-v1` as it is, and its record, byte for byte | a reason of 300 characters, 512 tokens | `9b0c18c4fc7749a5e464f6bf3fd3acf455c41b3c648bd1f55bac73773d68d17a` |
| w1 | a longer reason ("at most 1,000 characters"), nothing else | 1,500 characters, 1,536 tokens | `52bbef2d12c2bc7b9e17e861013d8a165227695f1fabee35aab0424da7b8e900` |
| w2 | three notes before the vote: what the promise requires, what happened, and the working | 600, 600 and 900 characters, 2,048 tokens | `11cc21e714bc8328678b8fff181cbb9ff20e389458c849d7c36ee68ea90f61cf` |
| w3 | w2 with a short guide to writing dates in full, the lengths of the months, periods, working days, sums and exceptions, the same text for every item and naming no answer | as w2 | `daa1f98f21d8dbfbb132ae4f5c3cccf113c9e3543c22f9d9993c3ed9ca87d1f6` |
| w4 | two steps: first only the working, without the options and without a vote (once for each item); then the request of v1 with that working shown as notes that may hold mistakes | 1,500 characters and 1,536 tokens, then as v1 | `7e5e179ec3f0fcc5d1d6d53e84c94f7240a27d932b1f3757d7a0cf19ad1a1b52` |
| w5 | one check for each thing the promise requires (one to six), each with the condition, what happened, and whether it was met (yes or no); then the vote | 200 and 200 characters a check, 2,048 tokens | `1dca81b518fa189d575a092ea167635a4257bc3ec185e74cf539575124cef3af` |

Every request and its answer fit in the 4,096 tokens of the context. The engine refuses a request when its prompt tokens and its `max_tokens` together are more than 4,096, so this was estimated for the longest item of the practice set, for each judge, from the prompt tokens the same four judges counted on the English questions of an earlier council (a fixed part, a part for each byte that is not a digit, and a part for each digit, with a tenth added): w0 1,699, w1 2,725, w2 3,327, w3 3,565, w4 3,290 (the second step, with the longest working the first step can give) and w5 3,307 (`node ways/ways.mjs fit`). The purpose is 3,151 characters, about 680 to 700 of the prompt tokens.

## How the way is chosen

This is fixed before any practice run.

1. **The number that chooses.** The number of practice items that the council decided, and decided rightly (three or four of the four judges for the right answer). More is better.
2. If two ways have the same number: the one with fewer items decided wrongly. If still the same: the one whose answers have fewer tokens in all (it is quicker to run and to read). If still the same: the lower way number.
3. **Ways that cannot be chosen.** w0, which is what the others are compared with; and a way in which more than 10 in 100 of the answers of any judge, at any stage of the way (the first step of w4 included), were cut off at their `max_tokens` (it gave its judges too little room, and the count would measure the room, not the way). The share is taken over every practice item the way was run on; `ways/count.py` prints it for every judge and says when it is over 10.
4. **The runs on the practice set, and their limit.**
   - Round 0: the six ways on two practice items (P003 and P087), to see that the engine reads every grammar and to time the answers. Its votes are not counted.
   - Round 1: the six ways on `practice120_part1.json` (60 items).
   - Round 2: w0 and the two ways other than w0 that come first in round 1, by the rule above, on `practice120_part2.json` (60 items).
   - The way chosen is the one of those two that comes first by the rule above over all 120 items. If one of the two is put out by rule 3 over the 120 items, the other is chosen; if both are, rule 5 applies to the ways that were run on part 1.
   - One repair is allowed in all: a way that cannot be chosen because of rule 3 may be given more room once, under a new name (for example w2b, with its own SHA-256), and run again on part 1, before round 2 starts. The repair changes only the room: `max_tokens`, the numbers of characters the grammar allows, and the numbers of characters the words name; no other word. No other way is changed after its first run, and no way is run a second time to get other answers. A job that timed out or broke down is run again; the answers it had kept are taken up as they are (`ways.yml` keeps them between attempts), and nothing that was answered is asked again.
   - So at most eight ways are run on part 1 and three on part 2. Every way that was run, and every count, is written in this folder, the ways that were dropped as well.
5. If no way is right on more practice items than w0, this is written here, and the way that comes first by the rule is still run on the final set, as said below.
6. **What is counted against the answers.** A practice record is counted with `ways/count.py ... --question practice120_partN.json`: a record of another question, or one whose votes are not what its answers say, is refused and not counted. The judges of every record are the four of `portable/models.json`, by name, SHA-256 and engine; a record that names others is not a run of this plan.

The chosen way is named here, with its SHA-256 and the SHA-256 of its requests, before the final runs.

## The runs

All runs are on GitHub's Linux machines on x86-64 (`ubuntu-24.04`, four cores), with the workflow `ways.yml`: each judge's work in each way is cut into shares of at most about four hours, eight jobs at a time; the parts of each way are joined into its record, the record is counted again from its answers, and the practice records are counted against `answers.json` (`ways/count.py`).

Final: `final60.json` is put to the same four small judges twice in one run, once in w0 (`yoriai-council-v1` as it is) and once in the chosen way. Nothing else changes between the two: the same items, the same purpose, the same options, each item asked twice with the options reversed, the same judges. If a machine breaks down, its part is run again; an answer that is there is not asked a second time to get a better one. The seal is opened when both records are there.

How long it takes, estimated from the seconds of 24 timed answers of each judge on the same kind of machine (`records/portable-judge-1`), a part for each prompt token and a part for each answer token: in v1, an answer to an item of this set takes about 4 to 5 minutes for three of the judges and about 1.5 minutes for the fourth, because every request carries the purpose and no part of a request is kept for the next. One way on all 120 items, eight jobs at a time:

| way | hours, if each judge fills half its room | hours, if each fills all of it |
|---|---|---|
| w0 | 10 | 11 |
| w1 | 12 | 16 |
| w2 | 14 | 20 |
| w3 | 14 | 20 |
| w4 | 16 | 20 |
| w5 | 14 | 20 |

Rounds 1 and 2 together, with the six ways in one run and then three: about 55 to 75 hours. The timed answers had prompts of 259 to 437 tokens; these have about 950 to 2,800, so the hours may be more. Round 0 times them, and the estimate is corrected before round 1.

## What is said before the run

1. **The chosen way is right on more of the sixty items than v1.** An item counts as right when the council decided it, and rightly. The items on which exactly one of the two ways is right are compared with the exact sign test, one-sided, chosen way against v1. Below p = 0.05 this folder says that it held; otherwise that it did not show.
2. **The chosen way does not decide fewer items than v1.** This is the aim, not a test: the number of items decided under each way is given, and if the chosen way decides fewer, it is written as it is.

## What else is counted

- For each of the two final runs: decided, right, wrong, not decided; the same for decisions of all four and of exactly three; for each judge right, wrong and no vote (cut off, or turned with the order of the options); the independent votes (`yoriai-measure-v2`).
- The four cells of the pair: right under both ways, under the chosen way only, under v1 only, under neither.
- By level of difficulty and by kind, for people to look at, without a claim.
- On the practice set, where each wrong vote went wrong, as far as a program can tell from the values on the way to the answer and the judge's own words: every value worked out and the vote still wrong; a date, day count or time not worked out; an amount not worked out; no working written; an item with an exception or a condition; a misread item of one comparison; other (`ways/count.py`). For each step of a way, how often the values an item turns on are in what the judge wrote.
- The gain on the practice set against the gain on the final set, so that the part of the practice gain that was fitting to the practice items can be seen.
- For w4: the two orders of the options are asked with the same notes, so a vote that turns with the order is rarer than in v1 for a reason that is not the judge's reading of the item; the share of judges without a vote under w4 is given beside that of v1 and read with this in mind.
- How long an answer takes on GitHub's machines under each way, from the seconds each job writes beside its part.

The results go into this folder as they are, with `final60_answers.json` and `check_final.py`, whether the statements held or not.
