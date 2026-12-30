# The first council anybody can count again

On 29 December 2026 (UTC) four small open models from four makers decided twelve small disputes, as [`COUNCIL.md`](../../COUNCIL.md) describes and
as [`PLAN.md`](PLAN.md) had fixed before any of them was asked.

**The record is the same file, byte for byte, on Linux on x86-64, on Linux on ARM and on Windows**
([run 52520046153](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52520046153), at commit `97bfa56`). Its fingerprint:

```
f8aac008475b7739b6d1d9bf746ea6cfbc45fdd960b0d2c59fd735e6c1b1ff07
```

To count the votes again on your own computer, with nothing from us but the question:

```
npx yoriai council --new > question.json
npx yoriai council question.json --expect f8aac008475b7739b6d1d9bf746ea6cfbc45fdd960b0d2c59fd735e6c1b1ff07
```

## Were the decisions right?

The right answers were fixed in the plan. Twelve items are few, so read this as a first look and not as a rate.

| | decided | right | wrong | not decided |
|---|---|---|---|---|
| **the council: a vote counts only if it stands with the options turned** | 7 | 6 | 1 | 5 |
| the same answers, each judge believed the first time, options as listed | 11 | 7 | 4 | 1 |
| the same answers, each judge believed the first time, options turned | 8 | 7 | 1 | 4 |

Eight of the 48 votes were lost because the judge's answer turned with the order of the options. With the options as listed, asking once would have
decided four more disputes, and three of those four wrongly.

The wrong decision is Q11, and all four judges made it. The rule speaks of whoever takes the last sheet of paper; five sheets were left; all four
wrote that Kai had taken the last one. Four judges who agree can be wrong together, and nothing in their agreement shows it.

| judge | right | wrong | no vote |
|---|---|---|---|
| Ministral 3 3B | 6 | 5 | 1 |
| Granite 4.2 3B | 7 | 3 | 2 |
| Qwen3 4B | 7 | 1 | 4 |
| Gemma 4 E2B | 7 | 4 | 1 |

On these twelve items the four held 2.501 independent votes (`yoriai-measure-v2`).

`count.mjs --check` works all of this out again from `disputes.json`, `PLAN.md` and the program of the council.

## The same twelve, asked of four larger judges

[Run 52637969444](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52637969444), at commit `4841b2c`, put the same twelve disputes to four open models of 8 to 14 billion weights
([`portable/larger.json`](../../portable/larger.json)). **Their record, too, is the same file, byte for byte, on Linux on x86-64, on Linux on ARM and on Windows**:

```
npx yoriai council --new > question.json
npx yoriai council question.json --judges larger --expect 784fcbb60a0c35ece3a0ac528e8589545a5bc936ae16d3152c7fb806f9731c8d
```

The record is [`larger-record.json`](larger-record.json). They decided eleven of the twelve, all eleven rightly; on Q11 two said kept and two said broken. Whether this is more than luck, twelve small items cannot say, and the four had been chosen by how
they answered other questions of ours. [`records/council-3`](../council-3/) puts sixty new disputes to both councils.

| judge | right | wrong | no vote | one answer on GitHub's free machines |
|---|---|---|---|---|
| Gemma 4 12B | 12 | 0 | 0 | 240 to 280 seconds |
| Phi-4 14B | 11 | 1 | 0 | 320 to 390 seconds |
| Ministral 3 8B | 11 | 1 | 0 | 180 to 200 seconds |
| Qwen3 8B | 9 | 2 | 1 | 160 to 200 seconds |

## The second question

The sixty items of [following 60](../../datasets/following-60-en/) show a rule and an answer to it, and ask whether the answer follows the rule or breaks it. A program computed the
right answers, thirty of each. The record is again the same file, byte for byte, on Linux on x86-64, on Linux on ARM and on Windows
([run 52546363138](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52546363138), at commit `62fca56`):

```
f69b03f32e1c33a56d526c5034fb54a0f6eee1abc28a544f4bca48181a32a1b4
```

| | decided | right | wrong | not decided |
|---|---|---|---|---|
| **the council: a vote counts only if it stands with the options turned** | 39 | 28 | 11 | 21 |
| the same answers, each judge believed the first time, options as listed | 45 | 31 | 14 | 15 |
| the same answers, each judge believed the first time, options turned | 44 | 32 | 12 | 16 |

**Here, leaving out the votes that turn did not pay.** Of the decisions with the options as listed it took away three right ones and three wrong ones; of those with the options turned, four
right ones and one wrong one. What looked useful on twelve disputes does not show on sixty. The rule stays, because a vote that depends on the order of the options says
nothing about the item, but these numbers are no reason to expect better decisions from it.

**The four are weak judges of this question.** Each is right on 35 to 39 of the sixty. On 24 items all four agreed, and three of these decisions are wrong (F17, F45, F57): each time all
four said that the answer follows the rule, and it breaks it. Eight of the eleven wrong decisions go that way.

| judge | right | wrong | no vote |
|---|---|---|---|
| Ministral 3 3B | 37 | 20 | 3 |
| Granite 4.2 3B | 35 | 20 | 5 |
| Qwen3 4B | 39 | 17 | 4 |
| Gemma 4 E2B | 37 | 19 | 4 |

On these sixty items the four held 2.783 independent votes (`yoriai-measure-v2`).

These numbers were counted twice in our house, by two programs, and the second count was written down before the first was seen. They are the same. To count again:

```
node records/council-1/count.mjs --check                                                      both records against the right answers
python3 python/yoriai_council.py records/council-1/following60-record.json                    the votes and decisions, by the second program
node portable/council.mjs --check records/council-1/following60-record.json --draw 5          five answers, drawn on your computer, asked again
```

This question was started twice. The first start, in the minute the first question began ([run 52520225109](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52520225109)), gave each judge one machine
for all its 120 answers, and the slowest judge could not have been done with that within the 340 minutes such a machine is given. It was stopped, nothing of it is used, and the work of each judge was
divided into six shares. The question, the judges and the counting were not changed.
