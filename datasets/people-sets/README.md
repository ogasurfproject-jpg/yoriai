# YORIAI's three people sets, read together

[`PREREGISTRATION.md`](PREREGISTRATION.md) fixes, before the people of following 60 and scope 60 are counted, when we will say that grounding 60's pattern held across all three sets: in each set, the eight AI judges hold fewer independent judgements than eight people from the same pool (C1), and their mistakes coincide more than item difficulty for people explains (C2).

```
python3 datasets/people-sets/pooled.py
```

recomputes each published set with its own `compute.py --check` and prints the table. Two sets are published. In grounding 60, C1 and C2 both hold (effective voters 1.092 against 1.958 to 2.648 for eight people; error correlation 0.699 against 0.588 to 0.643 explained by difficulty). In following 60, C1 holds (1.112 against 1.643 to 2.295 for eight people) and C2 is not measurable: no two models were wrong on the same item, so there is no error correlation, and as the preregistration says, that set counts neither for nor against C2. Scope 60 is waiting for its people. Once all three are published, `pooled.py --write` writes `pooled_results.json`, and `--check` verifies it.

[`SELECT_ACROSS.md`](SELECT_ACROSS.md) fixes, before scope 60's answers are opened and before any person is asked about it, how a panel of judges chosen on two of the sets is counted on the third. That is the limit SELECT.md states in its section 7, checked on other kinds of question. It also lists the panels, chosen on grounding 60 and following 60, that will be counted on scope 60.

```
python3 datasets/people-sets/select_across.py
```

recomputes those panels from the two published sets. Once scope 60 is published, `--write` writes `select_across_results.json` and `--check` verifies it. The three files that fix all this, as they stood at commit `704e989`, were stamped on Bitcoin before the scope 60 judging page opened (block 979360, 2026-12-09 03:02:47 UTC): see [`../../anchors/`](../../anchors/README.md), files `select-across_*`.

Code: Apache-2.0. Yakumo Co., Ltd. (株式会社八工門).
