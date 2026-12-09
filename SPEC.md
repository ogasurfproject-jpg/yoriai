# yoriai-measure-v2

How many independent judgements does a panel of voters really hold?

This document fixes the computation so that any language reproduces every digit. Two reference implementations follow it: `python/yoriai_measure.py` and `js/measure.js`. The file `vectors/measure-v2.json` holds 120 inputs with their expected outputs, 43 of them with known answers and 16 with a reference group. An implementation conforms when it returns the same values for every vector.

Receipts for measurements and the public measurement log they go into are fixed separately, in [`LOG.md`](LOG.md) (`yoriai-log-v1`).

Words: MUST and MUST NOT are normative. "Sorted" always means sorted by Unicode code point (not UTF-16 code units, not locale).

Revision of 2026-12-02 (YORIAI 0.9.0): sections 5a and 5b and the outputs `item_baseline`, `effective_voters_answered` and `abstain_rate` are added. No earlier output changes.

Second revision of 2026-12-02: section 9 now covers records that put one question per call and records whose definition has no abstain option; sections 9a (the index of an issue, `yoriai-index-v3`) and 9b (comparisons with known answers) are added. No output of sections 1 to 8 changes.

Revision of 2026-12-04 (YORIAI 0.12.0): section 6b adds the output `joint_errors`, which appears beside `gold`. `gold` itself and every earlier output are unchanged, so records sealed before this revision still recompute. Two vectors with known answers are added.

Third revision of 2026-12-04 (YORIAI 0.15.0): section 1 now says in so many words that choices are compared exactly as written, spaces included, as the reference implementations always did. The service had removed leading and trailing spaces from choices; it now runs `js/measure.js` itself. Two vectors fix this. No output changes.

Second revision of 2026-12-04 (YORIAI 0.13.0): section 6c adds the input `reference`, how a reference group (usually people) answered the same questions, and the output `reference`: how many independent persons of that group the voters are worth and, with `gold`, how much of the voters' shared error the difficulty of each question for that group explains. Every earlier output is unchanged. Sixteen vectors are added.

Revision of 2026-12-07 (YORIAI 0.16.5): in section 6a, a question counts toward `majority_accuracy` only when its tally names a winning label that is exactly the gold text, and `split_questions` counts only the questions whose tally is a split. Before, both compared the outcome text, so a real label spelled `split` or `abstain` (the second possible when `abstain_labels` leaves it out) could turn a tie or no majority into a right answer, or a win of that label into a split. No output changes unless a real label is exactly `split` or `abstain`; two vectors with known answers fix it. The review of this section's port to DeepEval found it.

Second revision of 2026-12-07 (YORIAI 0.16.5): section 1 now checks the types of `seed`, `options` and `abstain_labels`, trims the entries of `abstain_labels` as it trims choices, and names the characters that trimming removes, so that the two reference implementations agree on every input. Before, a `seed` that was not a string, or an entry of `options` or `abstain_labels` that was not a string, made one implementation fail and the other compute; an entry of `abstain_labels` with spaces around it never matched; the JavaScript implementation refused an input whose every vote abstains even when `options` names the labels, although L always included the entries of `options`; and the two languages trimmed different characters (Python also removed U+001C to U+001F and U+0085, JavaScript also U+FEFF). Where `seed`, `options` and `abstain_labels` have the right types, an output changes only when an entry of `abstain_labels` has a character that trimming removes at either end, or when a choice, an entry of `options` or a gold answer begins or ends with U+001C to U+001F, U+0085 or U+FEFF. A review of 2026-12-01 had reported the type differences, and they were left open until now. Seven vectors fix this, with three of `yoriai-select-v1` and one of `yoriai-witness-v1`, which use this section.

## 1. Input

```json
{
  "votes": { "<voter>": { "<question>": "<choice or null>" } },
  "options": ["<every choice a voter could pick>"],
  "abstain_labels": ["<labels that mean abstain>"],
  "seed": "<text that fixes both baselines>",
  "gold": { "<question>": "<correct choice or null>" },
  "reference": { "<question>": { "<choice>": "<how many of the reference group gave it, a whole number>" } }
}
```

- `votes` MUST hold two or more voters. Voter ids, question ids and choices MUST NOT contain a tab or a line break.
- The questions are the union of the question ids of all voters. There MUST be two or more.
- `seed`, when present and not `null`, MUST be a string; an empty string counts as absent. `options` and `abstain_labels`, when present and not `null`, MUST each be a list of strings. These checks come right after the checks on `votes`, in this order, and fail with `seed must be a string`, `options must be a list of strings` and `abstain_labels must be a list of strings`.
- Trimming removes, from both ends of a text, every character in U+0009 to U+000D, U+001C to U+001F, U+0020, U+0085, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF: each character that Python's `str.strip()` or JavaScript's `String.prototype.trim()` removes. Lower-casing is the full Unicode lower-case mapping without a locale (Python's `str.lower()`, JavaScript's `String.prototype.toLowerCase()`).
- A choice abstains when it is `null`, missing for that voter, or when its trimmed, lower-cased text is in the abstain set. The abstain set is the entries of `abstain_labels`, each trimmed and lower-cased, when it has at least one entry, else: the empty string, `abstain`, `unknown`, `判断できない`, `棄権`, `わからない`, `分からない`, `n/a`, `none`.
- Apart from that test, choices are compared exactly as written: `yes` and `yes ` are two labels, and an entry of `options` matches only a choice written the same way.
- The real labels L are the sorted set of non-abstaining choices, joined with the non-abstaining entries of `options`. When `options` is given, a vote outside it is an error. When L is empty, the input is an error. When L has one label, an extra label `(other)` is added, so every question has at least two real choices.

## 2. Vote vectors

Voters are taken in sorted order and questions in sorted order. Let k be the number of real labels. Each voter gets one vector of length k times the number of questions. For each question, in order, append k numbers:

- the voter chose label c: `1 - 1/k` at the position of c, `-1/k` at the others;
- the voter abstained: k zeros.

This is a centred one-hot code. For two choices it is the familiar +1 / -1 geometry, scaled.

## 3. Effective voters

1. Drop every all-zero vector. Let n be the number left. If n is 0 the result is 0.
2. For each vector, its norm is the square root of the sum of its squared entries.
3. For every ordered pair (i, j), i and j both from 1 to n (so the diagonal is included), S_ij is the dot product divided by the product of the two norms.
4. Effective voters = n² / Σ S_ij².

Every sum in this document runs strictly left to right in IEEE 754 double precision: entries in vector order; pairs with i outer and j inner. Do not use pairwise, Kahan or Neumaier summation (Python 3.12 changed `sum()` for floats; v2 does not use it).

Identical voters give 1. Voters whose vectors are orthogonal give n.

## 4. Mean pairwise agreement

For each pair of voters a < b (in sorted order), take the questions where neither abstained. If there are any, the pair's rate is matches divided by that count. The result is the left-to-right sum of the rates divided by the number of rates, or 0 when no pair has a shared question.

## 5. Shuffle baseline

What the same voters would score if their choices were unrelated across questions. Each voter keeps how often it chose each label; which question got which choice is shuffled.

Seed text: `seed` when given. Otherwise `"yoriai-mcp|"` followed by the lower-case hex SHA-256 of the seed material. The seed material is one line per (voter, question) present in the input, `voter TAB question TAB choice`, where choice is the raw text as given (`null` becomes the empty string). The lines are sorted as tuples (voter, question, choice) and joined with a single line feed, with no final line feed.

Random words: block number c = 0, 1, 2, ... is SHA-256(UTF-8 seed text followed by c as 8 bytes big-endian). Words are read four bytes at a time from each block, big-endian, as unsigned 32-bit integers, then the next block.

`below(m)`: let b = max(1, bit length of m - 1). Take a word, shift it right by 32 - b. If the result is less than m, return it; otherwise take the next word and try again.

One draw: for each voter in sorted order, take its choices in question order (abstentions included, as abstentions) and shuffle them with Fisher-Yates from the end: for i from length - 1 down to 1, j = below(i + 1), swap positions i and j. Compute effective voters of the shuffled votes (section 3).

Run 2000 draws with one random stream. Sort the 2000 values ascending. Then:

- `mean` = left-to-right sum / 2000
- `p2_5` = the value at index 50 (zero-based)
- `p97_5` = the value at index 1949
- `draws` = 2000

## 5a. Item baseline

What the questions alone explain. Each question keeps its own answers; which voter gave which of them is dealt out at random. The shuffle baseline breaks the link between a voter's answer and the question; this one keeps that link and breaks only the link between voters. Voters that never look at each other still agree on a question whose answer most of them would give, so a panel can score low against the shuffle baseline and still be explained by its questions.

Random words: as in section 5, from the seed text followed by `|item` (the seed text of section 5 with the four characters `|item` appended).

One draw: for each question in sorted order, take the choices of the voters in sorted order (abstentions included, as abstentions) and shuffle them with the Fisher-Yates of section 5. Voter k then holds the k-th entry of every shuffled question. Compute effective voters of these votes (section 3).

Run 2000 draws with one random stream and report `mean`, `p2_5`, `p97_5` and `draws` exactly as in section 5.

Effective voters inside the 95% range of the item baseline do not show that the voters depend on each other. Below it, some voters agree with each other more than their questions explain.

Inside the range does not rule out a blind spot the voters share on one kind of question either: with `gold`, measure each kind on its own and read its joint errors (section 6b). And with few voters and few labels the shuffle has little to deal out. With three voters and two labels, a question all three answered can only be unanimous or two against one, and the range can be the same to three decimals (as in [`replications/remora-sap-v3/`](replications/remora-sap-v3/)); then being inside it says little, and the joint errors say more.

## 5b. Effective voters over answered questions

Section 3 counts an abstention as a zero vector, so a voter that abstains often looks less similar to everyone. `effective_voters_answered` compares each pair only where both answered:

1. Drop every voter that answered no question. Let n be the number left. If n is 0 the result is 0.
2. For every ordered pair (i, j), i and j both from 1 to n, take the questions both answered, in sorted order. Over the entries of the vectors of section 2 at those questions (question by question, label by label), sum left to right: d = the products of i's and j's entries, a = the squares of i's entries, b = the squares of j's entries. S_ij = d / (sqrt(a) × sqrt(b)), or 0 when the two have no answered question in common.
3. `effective_voters_answered` = n² / Σ S_ij², summed as in section 3.

`abstain_rate` is the number of (voter, question) cells that abstain (a missing vote counts) divided by voters × questions.

## 6. Tally (per question)

Count each real label and the abstentions. Among real labels, find the top count and the labels that reach it (with a count above 0).

- No real label has a vote, or the abstentions exceed the top: the outcome is `abstain`.
- Two or more labels share the top, or the abstentions equal the top: the outcome is `split`.

The outcome text is the winning label, `split` or `abstain`. When a real label is itself spelled `split` or `abstain`, the text alone cannot tell a win of that label from a tie or from no majority; `counts` tells them apart, and section 6a reads the tally itself.
- Otherwise the outcome is the single top label.

One vote never outranks three abstentions.

## 6a. With known answers (optional `gold`)

When the correct choice is known for some questions, `gold` adds a second, label-based number next to the label-free one. Nothing in sections 2 to 6 changes when `gold` is given.

- `gold` keys MUST be questions that appear in `votes`. A `null` or abstaining gold value leaves that question out. G is the remaining questions, in sorted order. If G is empty, the input is an error.
- For each voter (sorted) and each question in G, the error is 1 when the voter chose a real label that is not exactly the gold text, 0 when it is exactly the gold text, and missing when the voter abstained.
- `accuracy` per voter = correct / answered over G (null when the voter answered none). `best_single_accuracy` is the highest of these.
- `majority_accuracy` = questions in G whose tally (section 6) names a winning label that is exactly the gold text, divided by |G|; a split or no majority is never right, whatever the gold text. `split_questions` counts the questions in G whose tally is a split. Both read the tally itself, not its outcome text (see section 6).
- For each pair of voters a < b, count over questions where neither is missing: n11 (both wrong), n10, n01, n00 (both right). With den = (n11 + n10)(n01 + n00)(n11 + n01)(n10 + n00), the pair is skipped when den is 0; otherwise phi = (n11 n00 - n10 n01) / sqrt(den). The products are exact integers.
- `mean_error_phi` = left-to-right sum of the phis divided by their number (null when there are none). `pairs_used` is that number.
- `kish_effective_voters` = k / (1 + (k - 1) * mean_error_phi), with k the number of voters, or null when the denominator is not above 0.

This is the estimate used by Kohli (arXiv:2605.29800). The label-free number asks how much the voters move together; the Kish number asks how much they are wrong together. On questions with a right answer, independent voters that are all right also agree, so the label-free number reads low there; the Kish number does not.

## 6b. Joint errors (with `gold`)

The error correlation of 6a needs voters who are sometimes right and sometimes wrong. A pair is skipped when one of the two is right on every question it shares with the other, or wrong on every one, and the pairs that remain can rest on a handful of questions. Then the Kish number can even exceed the number of voters exactly where the voters fail together. `joint_errors` reports what the correlation cannot. It is computed over G with the errors of 6a, and appears whenever `gold` does.

- `questions` = the questions in G on which at least two voters are not missing.
- `all_wrong` = those of them on which every voter that is not missing has error 1. `all_wrong_share` = all_wrong / questions, or null when questions is 0.
- `pairs_possible` = the pairs of voters a < b that are both not missing on at least one question in G. `pairs_used` is the same number as in 6a.
- `kish_above_voters` = true when `gold.kish_effective_voters` is not null and, read as a number, is above the number of voters; false otherwise.

When `pairs_used` is below `pairs_possible`, or `kish_above_voters` is true, read `all_wrong` and the accuracies before the Kish number. To see this per category of question, measure each category on its own (with `compare_panels` on yoriai-ai.com, up to five categories in one call).

## 6c. Against people (optional `reference`)

A low error correlation can mean independent voters, and a high one can mean voters that copy each other, or only questions that are hard for everyone. Kohli's estimate (6a) cannot tell these apart, because it sees only the voters. `reference` adds how a reference group, usually people, answered the same questions: for each question, how many members of the group gave each answer. The output `reference` measures the voters against that group. Nothing in sections 2 to 6b changes when `reference` is given.

Input. `reference` MUST be an object whose keys are questions that appear in `votes`; each value MUST be an object of label to count. The labels MUST be real labels (section 1), or `(other)` when that label was added. The counts MUST be whole numbers from 0 to 1,000,000 (a JSON number without a fraction; `true` and `false` are not numbers). Every question in `reference` MUST have a total above 0. R, the questions in `reference` in sorted order, MUST have two or more. The checks run in this order, and the error texts are those of the reference implementations: not an object; questions without votes (sorted, the first five); an entry that is not an object (R in order); labels that are neither votes nor options (sorted, the first five); counts (R in order, labels sorted); a question whose total is 0; fewer than two questions.

`reference.questions` is the size of R, `people_per_question` the smallest and largest total, and `effective_voters` the voters' effective voters (section 3) with the vectors of section 2 built over R only. Below, e is that number unrounded, and k is the number of voters.

**`people`.** Persons P = max(k, min(30, max(10, 2k))). Random words as in section 5, from the seed text followed by `|people`. One draw: for each person 1 to P in order, for each question of R in order, take r = `below(total)` and walk the labels in option order (`(other)` first when it was added, then the real labels sorted), adding each label's count (0 when it has none); the person answers the first label at which the running sum is above r. Build the vectors of section 2 over R for the P persons. For every ordered pair (i, j), S_ij is the dot product divided by the product of the norms, as in section 3. For each m from 2 to P, the effective voters of the first m persons are m² / Σ S_ij² over i and j from 1 to m, summed with i outer and j inner, left to right; this is section 3 applied to the first m persons. Run 500 draws with one random stream. For each m, sort the 500 values ascending and take `mean` = left-to-right sum / 500.

- `same_size`: m = k, with `mean`, `p2_5` (index 12) and `p97_5` (index 486).
- `curve`: `{"persons": m, "mean": ...}` for m from 2 to P.
- `people_equivalent`: let f(1) = 1 and f(m) the unrounded means. When e is 0 it is null. When e is at most 1 it is 1. Otherwise take the first m with f(m) ≥ e; it is (m - 1) + (e - f(m - 1)) / (f(m) - f(m - 1)). When no m up to P reaches e, it is null and `above_all_persons` is true.

The persons draw every answer independently, so they share only what the questions make everyone share. Real people also share habits, so `people_equivalent` compares the voters with independent members of the group, an upper bound for a real panel of them.

**With `gold`.** GR is the questions in both G (section 6a) and R, in sorted order, and the errors are those of 6a.

- `human_support`: for each voter in sorted order and each question of GR in order where the error is 1, let c be the reference count of the voter's answer (0 when it has none) and t the question's total. `errors` counts these; `mean_share` is the left-to-right sum of c / t divided by `errors` (null when there are none). With exact integers, 10c < t counts in `share_under_0_1`, otherwise 10c < 3t in `share_0_1_to_0_3`, otherwise in `share_0_3_or_more`. `lockstep_questions` counts the questions of GR on which two or more voters are not missing, all of them are wrong, and all gave the same answer; `lockstep_share_under_0_1` counts those whose answer has 10c < t. A wrong answer that a third of the group also gives is a minority reading; one that almost nobody gives is a blind spot of the voters alone.
- `beyond_difficulty` is null when GR has fewer than two questions. Otherwise each question of GR gets the stratum min(9, floor(10 (t - g) / t)), with g the reference count of the gold answer, in exact integers: the tenth of the group that disagrees with gold. The observed `mean_error_phi` (6a), `all_wrong` (6b) and `kish_effective_voters` (6a) are computed over GR alone, with k the number of voters. Random words as in section 5, from the seed text followed by `|difficulty`. One draw: for each voter in sorted order, for each stratum in ascending order, take the voter's errors that are not missing at the stratum's questions (in GR order), shuffle them with the Fisher-Yates of section 5, and put them back in the same positions; then compute the three numbers. Run 2000 draws with one random stream. For each number, keep the draws where it is not null and sort them ascending (n of them, `draws_with_value`): `mean` = left-to-right sum / n, `p2_5` = the value at index floor(25n / 1000), `p97_5` = the value at index floor(975n / 1000) - 1, all null when n is 0. `as_extreme` counts the draws at least as far toward being wrong together as the observed value: a phi or an `all_wrong` at least the observed one, a Kish number at most the observed one (null when the observed value is null). `all_wrong` stays a whole number. `strata` lists each stratum that has questions, in ascending order, as `{"from": s / 10, "to": (s + 1) / 10, "questions": ...}`. `rank_correlation`: over the questions of GR on which at least one voter is not missing, x = (t - g) / t and y = wrong / not missing, both compared as exact fractions; rank each from 1 in ascending order, ties sharing the mean of their ranks; it is the sum of (rank x - mean) (rank y - mean) divided by the square root of the product of the two sums of squared deviations, all sums left to right, or null with fewer than two questions or a zero sum of squares.

The draws keep each voter's accuracy at each level of difficulty and change only which questions it fails on. They show how much being wrong together the difficulty for the group explains: a voter that fails only where the group finds a question hard stays inside them. An observed phi above their range means the voters fail on the same questions beyond that. Differences of difficulty inside one tenth count as none, so the draws can explain slightly less than the difficulty does.

## 7. Numbers

Every number in the output is a string with exactly three decimals: the decimal closest to the exact value of the double, with exact ties going to the even last digit. This is Python's `"%.3f" % x`. In JavaScript, `toFixed(3)` is not the same; `js/measure.js` shows one correct way.

## 8. Output

```json
{
  "voters": 8, "questions": 24,
  "effective_voters": "1.730",
  "mean_pairwise_agreement": "0.892",
  "shuffle_baseline": { "mean": "6.184", "p2_5": "5.456", "p97_5": "6.829", "draws": 2000 },
  "item_baseline": { "mean": "1.738", "p2_5": "1.711", "p97_5": "1.755", "draws": 2000 },
  "effective_voters_answered": "1.477",
  "abstain_rate": "0.193",
  "tally": { "<question>": { "counts": { "<label>": 3 }, "outcome": "<label | split | abstain>" } },
  "seed": "...",
  "measure_method": "yoriai-measure-v2",
  "gold": { "questions": 60, "accuracy": { "<voter>": "0.850" }, "best_single_accuracy": "0.883", "majority_accuracy": "0.867",
            "split_questions": 1, "mean_error_phi": "0.391", "pairs_used": 28, "kish_effective_voters": "2.180", "method": "..." },
  "joint_errors": { "questions": 60, "all_wrong": 4, "all_wrong_share": "0.067", "pairs_possible": 28, "pairs_used": 28,
                    "kish_above_voters": false, "method": "..." },
  "reference": { "questions": 60, "people_per_question": { "min": 100, "max": 100 }, "effective_voters": "2.095",
                 "people": { "persons": 16, "draws": 500, "same_size": { "persons": 8, "mean": "4.203", "p2_5": "...", "p97_5": "..." },
                             "curve": [ { "persons": 2, "mean": "..." } ], "people_equivalent": "2.528", "above_all_persons": false, "reading": "..." },
                 "human_support": { "errors": 193, "mean_share": "0.264", "share_under_0_1": 4, "share_0_1_to_0_3": 109,
                                    "share_0_3_or_more": 80, "lockstep_questions": 6, "lockstep_share_under_0_1": 0 },
                 "beyond_difficulty": { "questions": 60, "draws": 2000, "strata": [ { "from": "0.000", "to": "0.100", "questions": 2 } ],
                                        "mean_error_phi": { "observed": "0.498", "mean": "0.019", "p2_5": "...", "p97_5": "0.071", "as_extreme": 0, "draws_with_value": 2000 },
                                        "all_wrong": { "observed": 7, "mean": "0.029", "p2_5": 0, "p97_5": 1, "as_extreme": 0, "draws_with_value": 2000 },
                                        "kish_effective_voters": { "observed": "1.782", "mean": "7.206", "...": "..." }, "rank_correlation": "-0.054" },
                 "method": "..." },
  "reading": "...",
  "method": "..."
}
```

`reading` and the `method` texts are for people; `reading` compares effective voters with both baselines. `gold` and `joint_errors` appear only when `gold` was given, `reference` only when `reference` was given, and its `human_support` and `beyond_difficulty` only when both were. The `reference` values are those of the ChaosNLI record's round 1 with the record's seed text (`records/compare-chaosnli-mnli-60-std/with_people.py`); the `...` only shorten the shape. Apart from those two, the numbers above are Issue 1's majority votes with the record's seed (section 9); the `gold` and `joint_errors` values only show the shape. `counts` lists only labels with at least one vote, plus `abstain` when anyone abstained.

## 9. Signed council records

A YORIAI council record is a folder that anyone can recompute. It holds:

- `definition.json`: the questions and the choices; its SHA-256 over the canonical bytes is in every ballot and in the result.
- `keys.json`: the public keys of the record's owner and officer.
- `roster.json`: one attestation per AI voter, signed by the owner key, binding the voter's own key to a provider and a requested model.
- `ballots/*.json`: one ballot per voter and round, signed by that voter's key, with the votes, the reasons, and the SHA-256 of the raw reply.
- `raw/*.json`: the raw reply text of each call. The votes are read again from it during verification.
- `result.json`: the tally and the statistics of sections 3 to 5, signed by the officer key, with `measure_method`. The baseline of the majority votes uses the seed text `yoriai-baseline|<election id>|panel|majority`. Records sealed so far do not hold the numbers of sections 5a and 5b. For Issue 1, measuring `majority_votes` with that seed text gives the sealed shuffle baseline again (6.184) and adds them. The index of an issue computes its item baseline from `majority_votes` with the seed text `yoriai-index-v2|<election id>` instead; for Issue 1 that is 1.737 (95% range 1.712 to 1.755), the number on the issue page.
- `SHA256SUMS`, `votes.csv`, `badge.svg`, `report.html`, `prompts.txt`, and the verifier itself.

Envelopes are `{"payload": ..., "sig": {"alg": "Ed25519", "kid": "ed25519:<first 16 hex of SHA-256(public key)>", "public_key": "<base64>", "value": "<base64>"}}`. The signature covers the canonical bytes of the payload: JSON with sorted keys, no spaces, UTF-8, ASCII keys (an RFC 8785 subset). Ballots are committed with a Merkle root: leaves are the sorted SHA-256 hex of each canonical ballot, leaf = H(0x00 || leaf), node = H(0x01 || left || right), an odd node is promoted.

Within a record, questions are taken in the order of `definition.json`, labels in the order of its options (abstain options left out), and voters in sorted order.

A definition MAY set `ask` to `each_item`: each question is then put to each voter in its own call. `raw/` holds every call's reply (`item_calls`), and the verifier reads each question's vote and reason again from that question's own reply.

A definition MAY have no abstain option, as in a benchmark with fixed labels. A voter's majority over the rounds (`majority_votes`) is then `null` on a question where no option won more than half of the rounds. `null` is no answer everywhere: k zeros in section 2, no label in the tally, and left out of every agreement.

`python/yoriai_verify.py <folder>` checks all of it and prints `VERIFY_ALL_PASS`.

## 9a. The index of an issue (yoriai-index-v3)

The `index.json` of an issue is computed from the sealed record alone (`result.json`, `roster.json`, `definition.json`), so `python/yoriai_index.py verify` and `check-live` recompute every value. Besides the sealed numbers (`effective_voters`, `shuffle_baseline`, `mean_pairwise_agreement`) it holds:

- `item_baseline`: section 5a on the record's `majority_votes`, with the seed text `yoriai-index-v2|<election id>` (so the random stream starts from `yoriai-index-v2|<election id>|item`). `reading` is `below`, `within` or `above` its 95% range.
- `question_bootstrap` (yoriai-question-bootstrap-v1): how far the number moves with the choice of questions. With n questions and one random stream as in section 5 from the seed text `yoriai-index-v3|<election id>|questions`, one draw takes `below(n)` n times and picks those questions (a question picked twice counts twice), then computes effective voters (section 3) of the majority votes on the picked questions. Run 1000 draws and sort the values ascending: `mean` is their left-to-right sum / 1000, `p2_5` the value at index 25, `p97_5` the value at index 974, and `draws` is 1000.
- `within_company_agreement`, `cross_company_agreement`, `matrix`: for each pair of voters, the share of the questions both answered (neither abstains nor is `null`) on which their majority votes are the same. The first two are the left-to-right means over the pairs (a < b) from one company and from different companies.
- `company_test` (yoriai-company-permutation-v1): do models of one company agree more than chance? The gap is `within_company_agreement` minus `cross_company_agreement`. The company labels of the voters (in sorted voter order) are dealt out again: all n! orderings of the label list when n!, for n voters, is at most 50,000 (`method` `exact`), otherwise 20,000 shuffles of the original list with the Fisher-Yates of section 5, one random stream from the seed text `yoriai-index-v3|<election id>|company` (`method` `random`). A deal that leaves no pair within a company or no pair across companies is skipped. `p` is the share of the remaining deals (`deals`) whose gap is at least the real gap minus 10^-12. There is no `company_test` when the real labels give no pair within a company or no pair across companies.

## 9b. Comparisons with known answers (yoriai-compare-v3)

A comparison is computed from a sealed record whose questions carry known answers, and is signed by the record's officer key (`compare.json`, an envelope as in section 9). `python/yoriai_compare.py check --out <folder>` runs the record's own verifier, recomputes the comparison from the signed ballots, and checks the signature. Each round's block, and the block of the majority over the rounds, is the measurement of sections 1 to 6a with the judges' labels as `votes` and the known answers as `gold`, with the seed text `yoriai-compare-v2|<election id>|round<r>` for round r and `yoriai-compare-v2|<election id>|majority` for the majority. The bootstraps, the company permutation of error correlations and the comparison with a crowd of annotators are fixed by `python/yoriai_compare.py`, not by this document. Every sum there also runs left to right. [`records/compare-chaosnli-mnli-60-std/`](records/compare-chaosnli-mnli-60-std/) is the first one.

Version 3 (2026-12-02) computes `kish_at_9_judges` from the unrounded mean error phi, as `kish_effective_voters` always was, and adds `mean_error_phi_precise` (the same phi to six places) and `majority_ties`: the questions where two or more answers share the most votes, and the majority accuracy with such a tie counted as wrong (as `majority_accuracy` does), with a coin flip among the tied answers, and with a tie that includes the right answer counted as right. The seed texts keep `yoriai-compare-v2`, so the bootstraps did not move.

## 10. What it does not claim

- Effective voters measures independence, not correctness. A panel can be independent and wrong, or unanimous and right.
- Model providers do not sign their replies, so a record cannot prove which model produced a reply. It proves what was recorded, by whom, and that the numbers follow from it.
- The number depends on the questions. A record fixes its questions so the number can be checked against them.
- A reference group is only as good as the way it was drawn. `people_equivalent` and `beyond_difficulty` compare the voters with that group, not with people in general.
