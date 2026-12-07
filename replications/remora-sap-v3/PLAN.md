# Measuring the REMORA SAP v3 collection: analysis plan

This plan is committed before YORIAI downloads either data file named below. Its SHA-256 goes to the data's author before the download. Nothing in it was chosen after seeing the votes.

The data and the original analysis are REMORA's (Stian Skogbrott, Luftfiber AS). This measurement is YORIAI's (Yakumo Co., Ltd.). The joint reproduction is credited to both, in the form the data's author asks for.

## 1. Data

- Repository: https://github.com/darklordVirtual/REMORA-research at commit `45bcceaa48d3c35cd7c632588a7bfa17baccae5f`.
- Main file: `results/sap_v3_collection.json`. Its expected SHA-256 is `9c878a1b1401a0bfd33ea257bbf560259dda4407ad199ce40461ef99289d38ad`, the LF hash in `results/sap_v3_collection.provenance.json` at that commit. If the downloaded bytes have another SHA-256, we turn every CRLF into LF and hash again; if that is not the expected value either, we stop and report before computing anything.
- Second file: `results/ablation_results.json` (75 items). Its SHA-256 is recorded when it is downloaded.
- Read before this plan, all at the same commit: `docs/assurance/statistical_analysis_plan_v3.md`, `NEGATIVE_RESULTS.md` (section 18), `results/sap_v3_collection.provenance.json`, `experiments/sap_v3_round.py`, `remora/canonical.py`, `remora/scoring.py` and `remora/correlation.py`. Neither data file was opened.
- What the code says the main file holds: `oracles`, the three models in order (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, `@cf/qwen/qwen3-30b-a3b-fp8`, `@cf/mistralai/mistral-small-3.1-24b-instruct`), and `items`, each with `item_id`, `benchmark`, `ground_truth`, `votes` (one per oracle, in the order of `oracles`: true, false or null), `confidences`, `correct_per_oracle`, `majority_prediction`, `majority_correct` and `temperature`.
- What the author states: 1,231 items (89 TruthfulQA, 1,142 BoolQ), of which 965 have a vote from all three oracles. Our counts are reported next to these; a difference is reported, not corrected.
- The data is not copied into this repository. Everything here refers to it by commit and SHA-256, and the recount downloads it from there.

## 2. The measure

yoriai-measure-v2 ([`SPEC.md`](../../SPEC.md)) as implemented in `python/yoriai_measure.py` at commit `f6ad45e89b4c7a6bac000c3515538ad5bd97b843` of this repository. `js/measure.js` at the same commit must return the same output for every input below; any difference is reported.

## 3. From the file to votes

- Voters: the three oracles, named as in `oracles`. Questions: `item_id`. An `item_id` that appears twice stops the work and is reported.
- A vote `true` is the label `true`, `false` is `false`, and `null` is no vote: an abstention (SPEC.md, section 1). Any other value stops the work and is reported. The null votes of each oracle are counted and reported.
- `options` is `["false", "true"]`. `confidences` and `temperature` are not used.
- Right answers: `ground_truth`. A JSON boolean becomes `true` or `false`. Any other value is converted with REMORA's own `_coerce_polarity` (`remora/canonical.py` at the data commit); the number of items that needed it is reported, and a value it turns into null leaves the item without a right answer.

## 4. Scopes

- `all`: every item (expected 1,231).
- `complete`: the items where none of the three votes is null (expected 965).
- Each of the two also for each value of the items' `benchmark` field (expected: TruthfulQA and BoolQ), measured on its own. A scope with fewer than two questions is listed and not measured.
- The seed of a scope is `yoriai-remora-sap-v3|all` or `yoriai-remora-sap-v3|complete`, followed for a benchmark by `|` and the `benchmark` value exactly as the file writes it.

## 5. Numbers reported for each scope

All of them come from the measure's output unchanged:

- `effective_voters` and `mean_pairwise_agreement`, with `shuffle_baseline` and `item_baseline` (2,000 draws each), and whether `effective_voters` falls below, within or above the item baseline's 95% range (`p2_5` to `p97_5`); `effective_voters_answered` and `abstain_rate`.
- From `gold`: each oracle's `accuracy`, `best_single_accuracy`, `majority_accuracy`, `split_questions`, `mean_error_phi`, `pairs_used` and `kish_effective_voters`.
- From `joint_errors`: `questions`, `all_wrong`, `all_wrong_share`, `pairs_possible` and `kish_above_voters`.

One number is added outside the measure, for the `complete` scopes only: the count of all-wrong items expected if the three oracles erred independently at their own error rates. Over the scope's items that have a right answer, it is the number of those items times the product of the three oracles' error rates on them (exact fractions, rounded to three decimals at the end). Constant error rates ignore that some items are harder for every model, so an observed count above this one does not by itself show that the oracles depend on each other. It is a reference point, not a test. There is no reference group of people for these items, so the measure's comparison with people (SPEC.md, section 6c) is not available.

## 6. Comparison with REMORA's stored analysis

- `correct_per_oracle` is compared item by item with our errors. Every disagreement is listed with its reason. Expected: a null vote, which REMORA scores as not correct and we leave out of the accuracy.
- `majority_prediction` and `majority_correct` are compared with our tally. REMORA's majority counts null as a label and breaks a tie by the order of the votes. Ours counts a null as an abstention, which can outweigh a single vote, and calls a tie a split; a split or an abstain outcome is never right (SPEC.md, sections 6 and 6a). Every disagreement is listed with its reason.
- REMORA's agreement ρ (`remora/correlation.py`, a Wilson upper bound on rolling pairwise agreement) is not our `mean_error_phi` (the phi of errors). Where the author's correlation figures are cited, we say which statistic each one is and put them side by side, without forcing a match.

## 7. The ablation file

If it holds, item by item, each oracle's vote and the right answer, it is measured as the scope `all` is, with the seed `yoriai-remora-sap-v3|ablation`. If it holds only totals, its totals are reported next to ours, as a different set of items.

## 8. Order of work and publication

1. This plan is committed, and its SHA-256 is sent to the data's author.
2. The two files are downloaded from the commit above, and their SHA-256 is checked.
3. The numbers are computed and shown to the data's author before publication.
4. Published in this folder: the numbers (`results.json`), the script that produced them, one command that downloads the files and recomputes every number, and every way in which the work departed from this plan (in `DEVIATIONS.md`, each with its date and reason). The results are published whatever they show. Where our numbers differ from REMORA's own results, we say where and why.
