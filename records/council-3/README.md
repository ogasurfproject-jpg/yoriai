# Sixty new disputes, put to four small judges and to four larger ones

On 30 December 2026 (UTC) two councils of open models answered the same sixty disputes, as [`COUNCIL.md`](../../COUNCIL.md) describes and as [`PLAN.md`](PLAN.md) had fixed before any judge was asked. Each dispute is a rule
and what happened; the question is whether the rule was kept. The right answers were computed by a program and stayed sealed until both records were there.

| | decided | right | wrong | not decided | of the decisions, right (95% interval) |
|---|---|---|---|---|---|
| the small council, four models of 2 to 4 billion weights | 35 | 32 | 3 | 25 | 91 in 100 (78 to 97) |
| **the larger council, four models of 8 to 14 billion weights** | **48** | **45** | 3 | 12 | 94 in 100 (83 to 98) |

## What was said before the run

1. **The larger council is right on more of the sixty than the small one: it held.** Sixteen items were decided rightly by the larger council only, three by the small one only (exact sign test, one-sided, p = 0.0022).
2. **Of what the larger council decides, at least 85 in 100 are right: reached,** with 45 of 48. This was an aim and not a test. The interval begins at 83.

## What these numbers do not say

- **One judge alone did better than the council.** Gemma 4 12B by itself is right on 57 of the sixty, the council on 45. A council needs three votes of four and leaves the rest undecided; what it gives in return is that no single maker decides, and
  that nobody has to know beforehand which judge is the good one. We did not know it either: it shows only now, on these sixty.
- **Asked once and believed, the larger four decide more, and about as well:** 51 with 48 right, or 53 with 49 right, depending on the order of the options. Leaving out the votes that turn with the options cost decisions here and took away no wrong
  one or one. For the small four it took away two wrong decisions or six, and five right ones or eight. (Counted after the runs; it was not in the plan.)
- The sixty are short, written by an AI agent of our house, and have an answer that a program can compute. A real dispute is longer, and often its facts are what is disputed. No judge looks into facts.
- Agreement is not proof. When all four larger judges agreed, they were right on all 26 items; the small four were right on 19 of 20. On D23 both councils are wrong, and with the same answer.

## Judge by judge

| judge | right | wrong | no vote | one answer on GitHub's free machines (Linux on x86-64) |
|---|---|---|---|---|
| Ministral 3 3B | 39 | 11 | 10 | |
| Granite 4.2 3B | 38 | 12 | 10 | |
| Qwen3 4B | 35 | 7 | 18 | |
| Gemma 4 E2B | 42 | 10 | 8 | |
| Gemma 4 12B | 57 | 2 | 1 | about 7 to 8 minutes |
| Phi-4 14B | 50 | 7 | 3 | about 9 minutes |
| Ministral 3 8B | 38 | 16 | 6 | about 5 minutes |
| Qwen3 8B | 40 | 10 | 10 | about 5 minutes |

The small four held 2.320 independent votes on these items, the larger four 2.244 (`yoriai-measure-v2`).

## By difficulty

| | small: decided | right | larger: decided | right |
|---|---|---|---|---|
| one step (20 items) | 18 | 17 | 18 | 18 |
| two steps (20) | 11 | 10 | 15 | 13 |
| three steps or more (20) | 6 | 5 | 15 | 14 |

The ten kinds of rule are in [`results.json`](results.json), six items each, too few to say anything about one kind.

## The records

The small council's record is the same file, byte for byte, on Linux on x86-64, on Linux on ARM and on Windows ([run 52666261642](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52666261642), at commit `0078db1`):

```
3fe0a6269dd021a7048fdf1743aae661f28a6440be2bfa0943f5153b2b5b1376  small-record.json
```

The larger council's record was made on Linux on x86-64 ([run 52743576799](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52743576799), at commit `8055fe1`, about 53 hours of machine time). Whether Linux on ARM and Windows come to the same
file is not known yet; that run follows, and its result is written here either way.

```
273e8c1957f119b067c7e165fa5d32892155f5207b9258130197566ccc06e18a  larger-record.json
```

To count again:

```
node records/council-3/count.mjs --check                                                  both records against the right answers
cd records/council-3 && python3 check.py                                                  the right answers, from the data of each item
python3 python/yoriai_council.py records/council-3/larger-record.json                     the votes and decisions, by the second program
node portable/council.mjs --check records/council-3/larger-record.json --draw 2           two answers, drawn on your computer, asked again
```

The numbers were counted by two programs in our house, and they are the same. `sealed.json` and `check.py` have the fingerprints that the plan gave.
