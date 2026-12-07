# Addendum 1 to PLAN.md

Fixed before anything below is run, after the results of [`PLAN.md`](PLAN.md) went to the data's author and he confirmed that they had arrived. It answers the requests he made on 2026-12-07, coordinated in [issue #5](https://github.com/ogasurfproject-jpg/yoriai/issues/5). Nothing in `PLAN.md` or in `results.json` changes. [`DEVIATIONS.md`](DEVIATIONS.md) records that this came after the plan. This file's SHA-256 is posted in issue #5 before the first run.

## Where it runs

REMORA's code runs only inside this repository's GitHub Actions, from REMORA's public repository at two pinned commits, so anyone can read the run:

- **A** = `45bcceaa48d3c35cd7c632588a7bfa17baccae5f`, the commit of the data: `results/sap_v3_collection.json`, SHA-256 `9c878a1b1401a0bfd33ea257bbf560259dda4407ad199ce40461ef99289d38ad`, as in `PLAN.md`.
- **B** = `9850de5bba50cef75717c8b4855ab35d52d2f670`, the head of [darklordVirtual/REMORA-research#1301](https://github.com/darklordVirtual/REMORA-research/pull/1301) when this file was fixed. If the pull request is merged with other code, B stays as it is; the merged commit may also be run, and is reported apart.

The run fetches those commits, checks the SHA-256 of the collection before using it, and reports the SHA-256 of every file it reads and every file REMORA's code writes. YORIAI's own code, in this folder, runs in the same job.

## 1. SAP v3's majority-dependent statistics, under both tallies

- At A: `python experiments/sap_v3_round.py analyze`, the stored tally (a null counted as a label, a tie broken by the order of the votes). Its output is compared with `results/sap_v3_round_results.json` as committed at A, and every difference is listed.
- At B: `python experiments/sap_v3_round.py analyze-corrected`, the corrected tally of #1301 (a null is an abstention; an answer wins only with more votes than the other answer and than the abstentions, and otherwise there is no winner), on the same collection, with everything else unchanged.

Reported side by side, as REMORA's code writes them: p0 (the majority's accuracy on the development split); for each selection arm, the SGR and CRC certification on the risk-calibration split and the realized results on the test split; AURC and the paired bootstrap differences; the aggregation arm's McNemar tests; and the exact binomial against p0. YORIAI computes none of these numbers itself.

## 2. `CorrelationMatrix`, as it would have been fed

Found at A (issue #5): in `experiments/sap_v3_round.py`, `collect()` creates `CorrelationMatrix(window_size=500)` and reads `mean_rho` before every item, but nothing calls `observe()`. With no samples, `rho()` is 0.0 for every pair, so `rho_bar` was 0.0 for all 1,231 items.

Run at A with `remora/correlation.py` and `remora/canonical.py` as they are there, for three windows: 200 (the default), 500 (as in `collect()`) and 1,231 (every item):

- Fed in the order of `items` in the collection file, one `observe()` per item, after that item's `mean_rho` is read, so that each item's value comes only from the items before it. Each item gives the three oracles' verdicts in the file's order of `oracles`, each as `CanonicalVerdict(polarity=vote, claim_hash="empty", magnitude=None, tags=())`.
- The collection keeps only each verdict's polarity, while REMORA's verdicts are equal only when their polarity, the content words of their claim and their tags are all equal (`fingerprint()`), and SAP v3's prompt asks every oracle for a claim. So what is measured here is agreement on the answer. Two verdicts with equal fingerprints have equal polarities, so for every pair and every window the agreement counted here is at least what REMORA's matrix would have counted, and, as the Wilson upper bound rises with the count, so are `rho` and `mean_rho`. These numbers are upper bounds on what the matrix would have held, not its values.
- Reported for each window: after the last item, `rho`, `rho_observed` and the number of samples for each pair, and their mean; and the series of `mean_rho` read before each item, with its smallest, largest and mean value.

The same numbers are computed a second time by YORIAI's own code, written from the definitions in `remora/correlation.py` (rolling window per pair, the one-sided Wilson upper bound with z = 1.6449, 0.0 for an empty window, the raw rate for `rho_observed`), without importing it. Every number must agree to the last printed digit; any difference is reported.

## 3. One footing for every accuracy

YORIAI's own code, on the same file, for the 1,231 items and for the 965 on which all three answered, for each oracle, for YORIAI's majority, for the stored majority and for the corrected majority of B:

- answered: items with an answer (a vote that is not null; a majority that names a winner);
- coverage: answered out of all items;
- accuracy over the answered: correct out of answered;
- accuracy over all: correct out of all items, a missing answer counted as not correct.

## 4. How much the missing term could have moved SAP v3

In `remora/thermodynamics.py` at A, the temperature SAP v3 used is `estimate_temperature`, a sum whose only term in `rho_bar` is `0.08 * rho_bar` (bounded to 0 to 1), and whose other terms keep it above its floor, so the term adds to the stored temperature unchanged. Had `observe()` been called, each item's temperature would have been its stored value plus `0.08 * rho_bar`, with `rho_bar` between 0 and the window-500 upper bound of section 2.

- YORIAI's code reports, within the development, risk-calibration and test splits of SAP v3, the number of item pairs whose order by temperature could change anywhere in that range, against all pairs.
- At A and at B, REMORA's `analyze` and `analyze-corrected` are run once more on a copy of the collection, made inside the run and never stored, whose temperatures are raised by `0.08 *` the window-500 upper bound of `mean_rho`. This is the far end of what the missing term could have done, not a correction of SAP v3 and not its result. Its numbers are reported beside those of section 1.

## What is published

In `replications/remora-sap-v3/addendum-1/`: the numbers of the four sections; the run's link; the commits; the SHA-256 of every input and output; and this file's SHA-256, which went to the data's author before the run. REMORA's own output files are not copied into this repository; anyone can make them again from the same commits.
