# YORIAI's three people sets, read together

[`PREREGISTRATION.md`](PREREGISTRATION.md) fixes, before the people of following 60 and scope 60 are counted, when we will say that grounding 60's pattern held across all three sets: in each set, the eight AI judges hold fewer independent judgements than eight people from the same pool (C1), and their mistakes coincide more than item difficulty for people explains (C2).

```
python3 datasets/people-sets/pooled.py
```

recomputes each published set with its own `compute.py --check` and prints the table. All three sets are published, and [`pooled_results.json`](pooled_results.json) holds the table (`--check` verifies it). In round 1:

| Set | E, the eight judges | P, eight people (95% range) | C1 | Error correlation | Explained by difficulty (95% range) | C2 | All eight wrong |
|---|---|---|---|---|---|---|---|
| grounding 60 | 1.092 | 2.296 (1.958 to 2.648) | holds | 0.699 | 0.588 to 0.643 | holds | 1 of 59 |
| following 60 | 1.112 | 1.951 (1.643 to 2.295) | holds | not defined | not defined | not measurable | 0 of 60 |
| scope 60 | 1.272 | 2.740 (2.258 to 3.285) | holds | 0.545 | 0.160 to 0.346 | holds | 1 of 60 |

Scope 60's people were counted twice, 49 and then 50, because one ballot reached the judging page after the first count (its [README](../scope-60-en/README.md) has the account). The table is from the second count; C1 and C2 read the same in both.

In the words PREREGISTRATION.md fixed: C1 held in 3 of the measurable sets and C2 in 2. C2 is not measurable in following 60, where no two models were wrong on the same item, so that set counts neither for nor against it. This is not "the pattern held in all three sets", which needs C1 and C2 in all three. No pooled p-value is computed.

[`SELECT_ACROSS.md`](SELECT_ACROSS.md) fixes, before scope 60's answers are opened and before any person is asked about it, how a panel of judges chosen on two of the sets is counted on the third. That is the limit SELECT.md states in its section 7, checked on other kinds of question. It also lists the panels, chosen on grounding 60 and following 60, that will be counted on scope 60.

```
python3 datasets/people-sets/select_across.py
```

recomputes those panels from the published sets, and with `--check` verifies [`select_across_results.json`](select_across_results.json). In round 1, for each set held out in turn, the panel chosen on the other two was a single judge (claude-opus-5-5 with grounding 60 held out, claude-sonnet-5-5 with following 60 or scope 60 held out), and on the held-out set it was right as often as the whole panel of eight: on 57 of 59 grounding items, 60 of 60 following items and 59 of 60 scope items. Within each set, SELECT's own half split also gives a panel of one. Rounds 2 and 3 give the same sizes. The three files that fix all this, as they stood at commit `704e989`, were stamped on Bitcoin before the scope 60 judging page opened (block 979360, 2026-12-09 03:02:47 UTC): see [`../../anchors/`](../../anchors/README.md), files `select-across_*`.

Code: Apache-2.0. Yakumo Co., Ltd. (株式会社八工門).
