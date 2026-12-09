# yoriai-select-v1

Which judges to keep?

Given the votes of a panel and the correct answers to some of its questions, this method scores every sub-panel: how often its majority is right, how often all of its members are wrong together, and how independent their errors are. It lists the best sub-panel of every size, what removing each voter changes, and whether a sub-panel chosen on half of the questions stays as accurate on the other half.

This document fixes the computation so that any language reproduces every digit. Two reference implementations follow it: `python/yoriai_select.py` and `js/select.js`. The file `vectors/select-v1.json` holds 54 inputs with their expected outputs, 14 of them errors. An implementation conforms when it returns the same values for every vector. The measurement it builds on is [`SPEC.md`](SPEC.md) (`yoriai-measure-v2`).

Words: MUST and MUST NOT are normative. "Sorted" always means sorted by Unicode code point.

Revision of 2026-12-07 (YORIAI 0.16.5): the checks on `options` and `abstain_labels`, the trimming of `abstain_labels` and the characters that trimming removes follow `yoriai-measure-v2` section 1 as revised the same day. Three vectors fix this; the earlier ones did not change.

## 1. Input

The input of `yoriai-measure-v2` section 1, with `gold` (section 6a there) required:

```json
{
  "votes": { "<voter>": { "<question>": "<choice or null>" } },
  "gold": { "<question>": "<correct choice or null>" },
  "options": ["<every choice a voter could pick>"],
  "abstain_labels": ["<labels that mean abstain>"]
}
```

`seed` and `reference` may be present and are not used: nothing here is random. There MUST be at most 12 voters, so at most 4,095 panels.

The checks run in this order, and the error texts are those of the reference implementations:

1. the checks on `votes` of `yoriai-measure-v2` section 1: two or more voters, an object per voter, choices that are strings or null, no tab or line break in ids and choices;
2. an `options` or `abstain_labels` that is not a list of strings, with the texts of `yoriai-measure-v2` section 1 (`seed` is not checked, as it is not used);
3. more than 12 voters: `select works with up to 12 voters`;
4. fewer than two questions, a vote outside `options`, and no real label at all (tested after the non-abstaining `options` are joined to the labels), with the texts of `yoriai-measure-v2`;
5. `gold` missing or null: `select needs gold: the correct choice for some of the questions`;
6. the checks of `yoriai-measure-v2` section 6a on `gold`, in its order.

## 2. Panels and their numbers

Questions, real labels, abstentions (a missing vote abstains) and G, the questions with a usable gold answer in sorted order, are those of `yoriai-measure-v2` sections 1 and 6a, taken from the whole input. Voters are taken in sorted order. A panel is a non-empty set of voters, also taken in sorted order; with n voters there are 2^n - 1 panels.

For a panel P, over the questions of G:

- `right`: the questions whose tally over the voters of P (`yoriai-measure-v2` section 6) is a single label that is exactly the gold text. `majority_accuracy` = right / |G|.
- `split_questions`: the questions whose tally over P is `split`.
- `all_wrong`: the questions on which two or more voters of P did not abstain and every voter of P that did not abstain chose a label other than the gold text.
- `mean_error_phi`, `pairs_used`, `kish_effective_voters`: `yoriai-measure-v2` section 6a over the voters of P only: the pairs a < b of P in sorted order, phi from the four counts with exact integer products, the left-to-right mean of the phis, and k the number of voters of P.
- `effective_voters`: `yoriai-measure-v2` section 3 over the vectors of section 2 there for the voters of P, built with the real labels of the whole input.

For the whole panel these are exactly the `gold`, `joint_errors.all_wrong` and `effective_voters` of `yoriai-measure-v2`. For a smaller panel, `yoriai-measure-v2` on its votes alone gives the same numbers when `options` lists every real label of the input and the voters of the panel together have votes on every question. One difference is deliberate: `yoriai-measure-v2` section 6a compares the outcome text with the gold text, so a real label spelled `split` lets a split count as right there; here a split is never right. A vector fixes this.

## 3. Order

Panels of one size are ordered by, in turn:

1. `right`, more first;
2. `all_wrong`, fewer first;
3. `kish_effective_voters` as the unrounded double, higher first; a panel without one comes after every panel with one;
4. the list of its voters, compared voter by voter in code point order, a list that is a prefix of another first.

The best panel of a size is the first in this order. `tied` is the number of panels of that size equal to the best in `right`, `all_wrong` and the unrounded Kish number (both without one counts as equal), the best included. The names only break ties; they carry no meaning.

## 4. Held out

A panel chosen on the questions that also score it looks better than it will on new questions. With four or more questions in G, `held_out` shows how much of that survives on questions the choice did not see.

A is the questions of G at even positions (0, 2, 4, ..., zero-based) and B the others. For each size k:

- `chosen_on_a`: the best panel of size k by the order of section 3, with `right`, `all_wrong` and the Kish number computed over A instead of G; `right_on_b`: its `right` over B.
- `chosen_on_b` and `right_on_a`: the same with A and B swapped.
- `held_out_right` = right_on_a + right_on_b; `held_out_accuracy` = held_out_right / |G|.

`smallest_size_matching_whole` is the smallest k whose `held_out_right` is at least the whole panel's `right`. It always exists, because at k = n the only panel is the whole panel. With fewer than four questions in G, `held_out` and `smallest_size_matching_whole` are null.

Both halves still come from the same set of questions. A panel that holds up here can still fail on questions of another kind.

## 5. Numbers

As in `yoriai-measure-v2` section 7: every fractional number is a string with exactly three decimals, Python's `"%.3f" % x`. Counts are whole numbers.

## 6. Output

```json
{
  "voters": 8, "questions": 60, "gold_questions": 59, "panels": 255,
  "whole": { "voters": ["A1", "...", "A8"], "right": 57, "majority_accuracy": "0.966", "split_questions": 1, "all_wrong": 1,
             "mean_error_phi": "0.699", "pairs_used": 28, "kish_effective_voters": "1.358", "effective_voters": "1.092" },
  "without_one": [ { "without": "A4", "voters": ["A1", "A2", "A3", "A5", "A6", "A7", "A8"], "right": 57, "...": "...", "right_change": 0 } ],
  "best_by_size": [ { "size": 1, "voters": ["A1"], "right": 58, "majority_accuracy": "0.983", "...": "...", "tied": 3 },
                    { "size": 3, "voters": ["A1", "A2", "A4"], "right": 58, "...": "...", "kish_effective_voters": "1.586", "tied": 12 } ],
  "held_out": { "a": 30, "b": 29, "whole_right": 57,
                "by_size": [ { "size": 1, "chosen_on_a": ["A1"], "right_on_b": 29, "chosen_on_b": ["A1"], "right_on_a": 29,
                               "held_out_right": 58, "held_out_accuracy": "0.983" } ] },
  "smallest_size_matching_whole": 1,
  "reading": "...",
  "select_method": "yoriai-select-v1",
  "method": "..."
}
```

`without_one` lists, for each voter in sorted order, the panel of all the other voters, with `right_change` = its `right` minus the whole panel's. `best_by_size` lists sizes 1 to n. The numbers above are round 1 of `datasets/grounding-60-en` against the people's gold, one of the vectors; the `...` only shorten the shape. `reading` is for people and is not compared.

## 7. What it does not claim

- A best panel is best on these questions. `held_out` is a check on the same set of questions, not a promise about others. [`datasets/people-sets/SELECT_ACROSS.md`](datasets/people-sets/SELECT_ACROSS.md) fixes in advance a check across YORIAI's three people sets, three kinds of question asked of the same eight models.
- A majority is one way to combine judges; a panel can be worth keeping for reasons this does not measure.
- On round 1 of grounding 60 the best single model matches the whole panel of eight. That is a finding about those 60 questions, written after the fact, and not a preregistered number of that dataset.
