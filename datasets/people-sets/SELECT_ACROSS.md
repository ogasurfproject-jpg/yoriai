# Panels chosen on two people sets, counted on the third

Fixed on 2026-12-08 (JST), before scope 60's AI answers are opened and before any person is asked about scope 60.

[`SELECT.md`](../../SELECT.md) (yoriai-select-v1, as revised on 2026-12-07 for YORIAI 0.16.5) chooses the best panel of judges on a set of questions, and checks it on the other half of the same set. Its section 7 says what that check cannot show: a panel chosen on one set may not hold on questions of another kind. YORIAI's three people sets ask the same eight models three kinds of question, so this file fixes, in advance, how a panel chosen on two of the sets is counted on the third.

## Where things stand on the day this is fixed

- Grounding 60 and following 60 are complete and published, with their AI records, their people's counts and their results. The panels below were chosen on them.
- Scope 60's AI run was sealed on 2026-12-06 (`datasets/scope-60-en/commitment.json`, SHA-256 `56371ebed1e96ca1f267a9c4c7892c3e955505230c78722a3e715d0f68334553`). Its answers have not been opened, and no person has been asked. Its gold is the people's majority, which does not exist yet.
- Every reading below needs scope 60, either as the set held out or as one of the two sets a panel is chosen on. So no number of this file can be computed before scope 60 is published.
- Two of the three sets were known when this was written. For that reason the procedure adds nothing to yoriai-select-v1: no parameter, no threshold and no choice of sizes.

## What is read

Each set is read through its own `compute.py`, whose `verify()` checks the signed record against the set's commitment before any vote is used. From each set:

- the votes of the eight models in each round, matched across the sets by the model that each commitment names. The three commitments name the same eight models; if they did not, the script would stop.
- the gold that the set's own preregistration defines: the people's majority for grounding 60 and scope 60 (an item without a majority has no gold), and the sealed program for following 60.

## The procedure

For each set S held out, in each round:

1. The other two sets form one input of yoriai-select-v1. Each question is named by its set and its id, and the labels of both sets are the options.
2. SELECT's order (section 3) picks the best panel of each size, 1 to 8, on that input.
3. Each chosen panel is counted on S with SELECT's `right` (section 2): the items with gold whose tally is that gold label. Beside it go three numbers on S:
   - the whole panel's `right`;
   - the best `right` of any panel of that size, chosen on S itself, which is the most a panel of that size could have;
   - how many panels of that size were right more often.
4. **across** is the smallest size whose chosen panel is right on S at least as often as the whole panel of eight. It always exists, because at size 8 the chosen panel is the whole panel.
5. **within** is SELECT's own `smallest_size_matching_whole` on S, from its half split of S.

Round 1 is the reading. Rounds 2 and 3 are reported beside it.

## Fixed now: the panels that will be counted on scope 60

These are the best panels of each size, chosen on grounding 60 and following 60 together. `select_across.py` recomputes them from the two published sets and stops if they differ.

Round 1:

1. claude-sonnet-5-5
2. claude-sonnet-5-5, grok-4.6
3. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini
4. gpt-5.4-mini, gpt-5.5, grok-4.6, grok-4.7
5. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini, gpt-5.5, grok-4.6
6. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini, gpt-5.5, grok-4.6, grok-4.7
7. the eight without gemini-3.8-flash
8. all eight

Round 2:

1. claude-sonnet-5-5
2. claude-sonnet-5-5, grok-4.6
3. claude-opus-5-5, gpt-5.4-mini, grok-4.7
4. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini, grok-4.7
5. claude-opus-5-5, gpt-5.4-mini, gpt-5.5, grok-4.6, grok-4.7
6. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini, gpt-5.5, grok-4.6, grok-4.7
7. the eight without gemini-3.8-flash
8. all eight

Round 3:

1. claude-opus-5-5
2. claude-opus-5-5, claude-sonnet-5-5
3. claude-opus-5-5, gpt-5.4-mini, grok-4.6
4. claude-opus-5-5, gpt-5.4-mini, grok-4.6, grok-4.7
5. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini, grok-4.6, grok-4.7
6. claude-opus-5-5, claude-sonnet-5-5, gpt-5.4-mini, gpt-5.5, grok-4.6, grok-4.7
7. the eight without gemini-3.8-flash
8. all eight

The Gemini models are named `models/gemini-3.1-pro-preview` and `models/gemini-3.8-flash` in the records. As in SELECT, the names only break ties between panels that are equal in every number, so their order carries no meaning.

## What will be said

For each set held out, in round 1:

- which single judge the other two sets chose;
- how often that judge was right on the held-out set, against the whole panel;
- across and within.

Then one sentence for all three: "A panel chosen on the other two sets matched the whole panel at size a on grounding 60, b on following 60 and c on scope 60; within each set, SELECT's half split gave x, y and z." Where across is larger than within, a panel chosen on other kinds of question needed more judges than the set's own check said it would.

No p-value is computed. Three sets are three cases, not a sample.

## What is published

`select_across_results.json`, written by `python3 datasets/people-sets/select_across.py --write` once scope 60's people's counts are published. `--check` recomputes it from the three signed records and stops unless every number matches.

## What this cannot say

These are three sets of sixty English items, with eight models, each set run on one day. If a panel carries across these three sets, that says it carried here. It does not say that a panel will carry to a fourth kind of question. And a panel can be worth keeping for reasons that a majority's accuracy does not measure (SELECT.md, section 7).
