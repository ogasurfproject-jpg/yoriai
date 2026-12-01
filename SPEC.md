# yoriai-measure-v2

How many independent judgements does a panel of voters really hold?

This document fixes the computation so that any language reproduces every digit. Two reference implementations follow it: `python/yoriai_measure.py` and `js/measure.js`. The file `vectors/measure-v2.json` holds 65 inputs with their expected outputs. An implementation conforms when it returns the same values for every vector.

Words: MUST and MUST NOT are normative. "Sorted" always means sorted by Unicode code point (not UTF-16 code units, not locale).

## 1. Input

```json
{
  "votes": { "<voter>": { "<question>": "<choice or null>" } },
  "options": ["<every choice a voter could pick>"],
  "abstain_labels": ["<labels that mean abstain>"],
  "seed": "<text that fixes the shuffle baseline>"
}
```

- `votes` MUST hold two or more voters. Voter ids, question ids and choices MUST NOT contain a tab or a line break.
- The questions are the union of the question ids of all voters. There MUST be two or more.
- A choice abstains when it is `null`, missing for that voter, or when its trimmed, lower-cased text is in the abstain set. The abstain set is `abstain_labels` (lower-cased) when given, else: the empty string, `abstain`, `unknown`, `判断できない`, `棄権`, `わからない`, `分からない`, `n/a`, `none`.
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

## 6. Tally (per question)

Count each real label and the abstentions. Among real labels, find the top count and the labels that reach it (with a count above 0).

- No real label has a vote, or the abstentions exceed the top: the outcome is `abstain`.
- Two or more labels share the top, or the abstentions equal the top: the outcome is `split`.
- Otherwise the outcome is the single top label.

One vote never outranks three abstentions.

## 7. Numbers

Every number in the output is a string with exactly three decimals: the decimal closest to the exact value of the double, with exact ties going to the even last digit. This is Python's `"%.3f" % x`. In JavaScript, `toFixed(3)` is not the same; `js/measure.js` shows one correct way.

## 8. Output

```json
{
  "voters": 8, "questions": 24,
  "effective_voters": "1.730",
  "mean_pairwise_agreement": "0.892",
  "shuffle_baseline": { "mean": "6.184", "p2_5": "5.456", "p97_5": "6.829", "draws": 2000 },
  "tally": { "<question>": { "counts": { "<label>": 3 }, "outcome": "<label | split | abstain>" } },
  "seed": "...",
  "measure_method": "yoriai-measure-v2",
  "reading": "...",
  "method": "..."
}
```

`reading` and `method` are for people and are not compared. `counts` lists only labels with at least one vote, plus `abstain` when anyone abstained.

## 9. Signed council records

A YORIAI council record is a folder that anyone can recompute. It holds:

- `definition.json`: the questions and the choices; its SHA-256 over the canonical bytes is in every ballot and in the result.
- `keys.json`: the public keys of the record's owner and officer.
- `roster.json`: one attestation per AI voter, signed by the owner key, binding the voter's own key to a provider and a requested model.
- `ballots/*.json`: one ballot per voter and round, signed by that voter's key, with the votes, the reasons, and the SHA-256 of the raw reply.
- `raw/*.json`: the raw reply text of each call. The votes are read again from it during verification.
- `result.json`: the tally and every statistic of this document, signed by the officer key, with `measure_method`.
- `SHA256SUMS`, `votes.csv`, `badge.svg`, `report.html`, `prompts.txt`, and the verifier itself.

Envelopes are `{"payload": ..., "sig": {"alg": "Ed25519", "kid": "ed25519:<first 16 hex of SHA-256(public key)>", "public_key": "<base64>", "value": "<base64>"}}`. The signature covers the canonical bytes of the payload: JSON with sorted keys, no spaces, UTF-8, ASCII keys (an RFC 8785 subset). Ballots are committed with a Merkle root: leaves are the sorted SHA-256 hex of each canonical ballot, leaf = H(0x00 || leaf), node = H(0x01 || left || right), an odd node is promoted.

`python/yoriai_verify.py <folder>` checks all of it and prints `VERIFY_ALL_PASS`.

## 10. What it does not claim

- Effective voters measures independence, not correctness. A panel can be independent and wrong, or unanimous and right.
- Model providers do not sign their replies, so a record cannot prove which model produced a reply. It proves what was recorded, by whom, and that the numbers follow from it.
- The number depends on the questions. A record fixes its questions so the number can be checked against them.
