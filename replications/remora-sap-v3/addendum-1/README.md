# Addendum 1: the run

[`ADDENDUM-1.md`](../ADDENDUM-1.md) fixed what is below before any of it ran. Its SHA-256, `4fec24e2ee7d9b0126bab6785c1d4acd51b911a03b4ea04f806d8d8144bcc272`, went to the data's author in [issue #5](https://github.com/ogasurfproject-jpg/yoriai/issues/5#issuecomment-7481267465) at 20:57 JST on 2026-12-07. GitHub Actions ran it on the push of 21:31:47 JST the same evening, in [run 47821024763](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/47821024763), with REMORA's code at two commits:

- A = `45bcceaa48d3c35cd7c632588a7bfa17baccae5f`, the commit of the data (`results/sap_v3_collection.json`, SHA-256 `9c878a1b…`);
- B = `9850de5bba50cef75717c8b4855ab35d52d2f670`, the head of [darklordVirtual/REMORA-research#1301](https://github.com/darklordVirtual/REMORA-research/pull/1301).

| File | What |
|---|---|
| `results.json` | the numbers of the four sections, as `addendum1.py` wrote them in the run |
| `inputs_outputs.json` | the SHA-256 of every file the run read and of every file REMORA's code wrote |

Both are the run's artifact `remora-sap-v3-addendum-1`, unchanged:

```
ad2d8d9eaa03b115edaeaee0711beecd4043ad90f90e869a3146b0383952bcee  results.json
2ff482638eedafdfe2abdced3b350022f4827922651c8a66acfb3ea742356bbc  inputs_outputs.json
d450d04170dfa36361ab425005bb36234e7e2e088a42789aa565a67980e8e4fc  the artifact's zip, as GitHub reports it
```

Every later run of the workflow does all of it again and stops unless every number equals `results.json`. Without REMORA's code, `python3 addendum1.py --collection <the collection at A> --check` recomputes YORIAI's own numbers (sections 2, 3 and 4) and compares them with this file. REMORA's own output files are not copied here; anyone can make them again from the same commits.

## 1. SAP v3's majority-dependent statistics, under both tallies

At A, REMORA's `analyze`, run again on the collection, writes a file identical byte for byte to `results/sap_v3_round_results.json` as committed at A (SHA-256 `9b80136d…`). There is no difference to list.

At B, `analyze-corrected` changes only what depends on the majority. The values are as REMORA's code writes them:

| | stored tally (A) | corrected tally (B) |
|---|---|---|
| p0, the majority's accuracy on the development split (493 items) | 0.864097 | 0.839757 |
| the majority's accuracy on the test split (368 items) | 0.8505 | 0.8288 |
| McNemar, calibrated-confidence-weighted vote against the majority: items only the weighted vote got right, items only the majority got right, two-sided p | 11, 1, 0.006348 | 18, 0, 0.000008 |
| AURC, calibrated mean confidence | 0.066418 | 0.069987 |
| AURC, margin plus calibrated confidence | 0.067245 | 0.067738 |
| AURC, negative temperature | 0.09544 | 0.09898 |
| AURC of temperature minus calibrated confidence, bootstrap 95% interval | 0.029022 (0.011851 to 0.050315) | 0.028993 (0.012096 to 0.049693) |
| AURC of temperature minus the margin hybrid, bootstrap 95% interval | 0.028195 (0.011934 to 0.049595) | 0.031242 (0.015096 to 0.052667) |

Everything else is the same under both tallies:

- the SGR and CRC certification of all three selection arms, and their results on the test split;
- the calibrated-confidence-weighted vote's test accuracy (0.8777) and the single model's (0.856);
- their McNemar test (12 items only the weighted vote got right, 4 only the single model, p 0.076813).

`ADDENDUM-1.md` also lists the exact binomial against p0. It does not appear in either run: SAP v3 computes it only on the test items that the temperature arm's SGR accepts, and that arm certified no coverage under either tally.

## 2. `CorrelationMatrix`, as it would have been fed

The matrix was fed one `observe()` per item, in the collection's order, after that item's `mean_rho` was read. Each verdict carried only its vote, so what it counted is agreement on the answer. That is an upper bound on what REMORA's fingerprint matrix would have counted (`ADDENDUM-1.md`, section 2).

| window | `mean_rho` after the last item | mean of the `mean_rho` read before each item | `rho`: Llama and Qwen, Llama and Mistral, Mistral and Qwen | `rho_observed`, same order |
|---|---|---|---|---|
| 200 | 0.866 | 0.821 | 0.824, 0.946, 0.829 | 0.780, 0.920, 0.785 |
| 500 | 0.858 | 0.794 | 0.826, 0.922, 0.826 | 0.798, 0.902, 0.798 |
| 1,231 | 0.808 | 0.775 | 0.758, 0.888, 0.777 | 0.738, 0.873, 0.757 |

- Every pair ends with a full window of samples.
- The `mean_rho` read before each item runs from 0.0, before the first item, to 1.0.
- REMORA's `remora/correlation.py` at A and YORIAI's own code give every one of these numbers identically (largest difference 0.0).

In SAP v3 as it ran, `rho_bar` was 0.0 for all 1,231 items.

## 3. One footing for every accuracy

All 1,231 items. A null vote is no answer, and so is a majority with no winner:

| | answered | coverage | accuracy over the answered | accuracy over all |
|---|---|---|---|---|
| Llama 3.3 70B | 1,214 | 0.986 | 0.883 | 0.871 |
| Mistral Small 3.1 24B | 1,186 | 0.963 | 0.862 | 0.830 |
| Qwen3 30B | 981 | 0.797 | 0.892 | 0.711 |
| majority, YORIAI's tally | 1,146 | 0.931 | 0.900 | 0.838 |
| majority, corrected tally of B | 1,146 | 0.931 | 0.900 | 0.838 |
| majority, stored | 1,190 | 0.967 | 0.891 | 0.861 |

YORIAI's tally has 45 splits and 40 abstentions, and the corrected tally of B gives the same answer as it on every item. Over all 1,231 items, the best single model is right more often than any of the three majorities.

On the 965 items all three answered, nothing is missing and the three majorities are the same: Llama 0.903, Qwen 0.894, Mistral 0.889, the majority 0.908.

## 4. How much the missing term could have moved SAP v3

Had `observe()` been called, each item's temperature would have been its stored value plus `0.08 * rho_bar`. Here `rho_bar` is at least 0 and at most the window-500 `mean_rho` of section 2, read before that item. This table counts the pairs of items whose order by temperature could change somewhere in that range:

| split | items | pairs | could change | share |
|---|---|---|---|---|
| development | 493 | 121,278 | 55,144 | 0.455 |
| risk calibration | 370 | 68,265 | 30,052 | 0.440 |
| test | 368 | 67,528 | 28,910 | 0.428 |

At the far end, every temperature is raised by the full `0.08 *` that bound. Run there, REMORA's `analyze` (A) and `analyze-corrected` (B) change only the temperature arm; nothing that does not use the temperature moves:

| | A | A, far end | B | B, far end |
|---|---|---|---|---|
| AURC, negative temperature | 0.09544 | 0.103225 | 0.09898 | 0.106529 |
| AURC of temperature minus calibrated confidence, bootstrap 95% interval | 0.029022 (0.011851 to 0.050315) | 0.036807 (0.012609 to 0.061831) | 0.028993 (0.012096 to 0.049693) | 0.036542 (0.012665 to 0.061637) |
| AURC of temperature minus the margin hybrid, bootstrap 95% interval | 0.028195 (0.011934 to 0.049595) | 0.03598 (0.01225 to 0.061889) | 0.031242 (0.015096 to 0.052667) | 0.038791 (0.014928 to 0.064305) |
| CRC, certified coverage on risk calibration | 0.6297 | 0.573 | 0.6297 | 0.573 |
| CRC on the test split: accepted, errors, selective risk | 242, 24, 0.099174 | 219, 23, 0.105023 | 242, 24, 0.099174 | 219, 23, 0.105023 |
| SGR risk bound (certified in none of the four) | 0.084398 | 0.091694 | 0.084398 | 0.091694 |

At both ends and under both tallies, two things hold:

- the temperature ranks the items worse than either confidence signal, and the 95% interval of the difference lies above zero;
- its SGR certifies no coverage.

The far end was computed on a copy of the collection made inside the run and never stored. It shows how far the missing term could have gone; it is not a correction of SAP v3 and not its result.
