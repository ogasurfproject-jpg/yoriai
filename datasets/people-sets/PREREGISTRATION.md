# YORIAI's three people sets read together, fixed before the people of the second and third sets are counted

Fixed 2026-12-06. The three sets this file reads, by the canonical SHA-256 of each set's questions:

```
grounding-60-en 973ff729c3dccf3fc8fa466b0f5e2a09b650054a42215e39fc8210c5ef30dbd0
following-60-en 02ea7e16095e4b652800846a1e56ba555a2ef45435092bc91b5c0aa49ce7f46d
scope-60-en     92dfdfe1b0aa5a4e93c0e77c0d5e6b2d9a0e2bf2a40126a744d6dca50bbd2b99
```

## Why

Grounding 60 found that eight AI judges from four companies held about one judge's worth of independent judgement, measured against 50 people, and that their mistakes coincided more than how hard each item was for people explains. One set of sixty items can show that once. It cannot show that it holds. The three sets are built differently: grounding 60 asks whether an answer is supported by its source, with the people's majority as the gold; following 60 asks whether a response follows one stated rule, with a sealed program as the gold and the people as the reference; scope 60 asks grounding 60's question of answers that widen or keep within their source, with the people's majority as the gold.

This file fixes, before the people of following 60 and scope 60 are counted, what we will call the same pattern, so that the reading cannot be chosen after the numbers are seen.

## Where things stand on the day this is fixed

- Grounding 60 is complete and published, so its numbers are known: round 1 effective voters 1.092 of 8; eight people from the same counted people hold 2.296 (95% 1.958 to 2.648); mean error correlation 0.699 against 0.588 to 0.643 explained by item difficulty for people; 1 of 59 items wrong for all eight.
- Following 60: the AI run was sealed on 2026-12-05 (`datasets/following-60-en/commitment.json`) and its answers have not been opened; no person has judged it yet.
- Scope 60: the questions are fixed; the AI run is planned between 2026-12-09 and 2026-12-13; no person has been asked.

## What is read from each set

Round 1 (one answer per model per item) from each set's `results.json`, computed by that set's own `compute.py` as its own preregistration defines:

- **E**, the effective voters of the eight judges;
- **P**, the effective voters that eight people drawn from the same counted people hold, with its 95% range (`people_same_size`);
- **phi**, the judges' mean error correlation against the set's gold, and the range that item difficulty for people explains (`beyond_difficulty`, its 2.5th and 97.5th percentiles);
- **J**, the items all eight judges got wrong, out of the items with a gold answer.

## The two conditions, in each set

- **C1, fewer independent judgements than people:** E is below the lower end of P's 95% range.
- **C2, mistakes that coincide beyond difficulty:** phi is above the upper end of the range item difficulty explains.

Where a condition cannot be computed in a set (for example, too few wrong answers for an error correlation), that set is reported as not measurable for that condition, and it counts neither for nor against the pattern.

## What will be said

- "The pattern held in all three sets" only if C1 and C2 both hold in all three.
- Otherwise: "C1 held in k of the measurable sets and C2 in m", naming each set where a condition did not hold, with its numbers.
- No pooled p-value is computed. The three sets differ in task, gold rule and possibly in the models of the panel (chosen the same way, two per company, on the day of each run), so they are not one sample. Three of three in one direction is itself a weak test: if each set were a coin flip, one time in eight. That sentence is part of the report.
- Rounds 2 and 3 are reported beside round 1 with the same two conditions.

## What is published

A table of E, P with its range, phi with its explained range, J, the items with a gold answer and the models of each panel (from each set's `commitment.json`), and the verdict above, written by `pooled.py` once the three sets' `results.json` files are published. `pooled.py` first runs each set's `compute.py --check`, so it reads only numbers that recompute from their signed records.

## What this cannot say

Three sets of sixty items, in English, with about fifty people each, are three small samples. A pattern that holds in all three says that it held on these items, with these panels, on these days. It does not say how often it holds elsewhere, and it does not say why.
