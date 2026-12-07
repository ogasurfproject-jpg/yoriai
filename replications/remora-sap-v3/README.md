# REMORA SAP v3, measured by YORIAI

A joint replication. The data and the original analysis are REMORA's (Stian Skogbrott, Luftfiber AS): the SAP v3 collection in [darklordVirtual/REMORA-research](https://github.com/darklordVirtual/REMORA-research) at commit `45bcceaa48d3c35cd7c632588a7bfa17baccae5f`, 1,231 BoolQ and TruthfulQA items, each answered true, false or not at all by three models served on Cloudflare Workers AI (Llama 3.3 70B, Qwen3 30B, Mistral Small 3.1 24B). The measurement here is YORIAI's (Yakumo Co., Ltd.). The data's author asked for the work to be credited to both, and for it to be published whatever it showed.

## How it was done

1. [`PLAN.md`](PLAN.md) fixed the measure, how the file is read, the scopes, the numbers to report and how they are compared with REMORA's stored analysis, before the data was downloaded for the measurement (commit `cb29e1b`, 2026-12-07 10:17 JST; SHA-256 `c1e90880e30350bba5730bc97d6bda601a0afb72b2a3e6e8105b3e82a749c016`). Its SHA-256 went to the data's author first.
2. [`compute.py`](compute.py) does what the plan says (commit `e8a586c`, written before either file had been opened for this replication; [`DEVIATIONS.md`](DEVIATIONS.md), note 2). It checks both files against their SHA-256, uses the measure exactly as it stood at commit `f6ad45e` (the Python implementation, with the JavaScript one required to give the same output), and writes [`results.json`](results.json).
3. The same script ran on three separate downloads: in YORIAI's own workspace on 2026-12-07 at 11:24 JST, in this repository's GitHub Actions at 11:49 JST ([run 47738156202](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/47738156202)), and on a copy fetched at 11:12:48 JST only to check its SHA-256 and first opened at 11:54 JST, after the first numbers were out, to recount them independently. All three gave byte-identical results, SHA-256 `f31dc5cfd48622b1767f3f3b63ab83d8a494f4cd0895bb09bbe50fcbde3a7ff7`. Until the results were published, the Actions run showed only that SHA-256 and kept nothing.
4. The results went to the data's author before they were published here.

Every right answer in the file is a JSON boolean, so REMORA's own code (`_coerce_polarity`, which the plan allows only for other values) was not needed and ran nowhere. Neither data file is copied into this repository. [`DEVIATIONS.md`](DEVIATIONS.md) gives the order of events with times.

## Recount it

In GitHub Actions: run the `remora-sap-v3` workflow by hand. It downloads both files at the pinned commit, measures them, and compares the result with `results.json` byte for byte: `REMORA_RESULTS_VERIFIED`.

On your own machine, in a full clone of this repository (the script reads the measure at commit `f6ad45e` from its history), with Python 3 and Node.js:

```bash
python3 replications/remora-sap-v3/compute.py --download remora-data --check     # REMORA_RESULTS_VERIFIED
```

## The numbers

Without the right answers. A missing answer counts as an abstention.

| Scope | Items | Effective voters (of 3) | Item baseline, 95% range | Mean pairwise agreement | Abstain rate |
|---|---|---|---|---|---|
| All | 1,231 | 1.366 | 1.370 (1.370 to 1.370), below | 0.919 | 0.084 |
| Complete | 965 | 1.221 | 1.221 (1.221 to 1.221), within | 0.927 | 0.000 |
| BoolQ, all | 1,142 | 1.339 | 1.343 (1.342 to 1.343), below | 0.923 | 0.075 |
| BoolQ, complete | 919 | 1.211 | 1.211 (1.211 to 1.211), within | 0.930 | 0.000 |
| TruthfulQA, all | 89 | 1.842 | 1.851 (1.834 to 1.857), within | 0.855 | 0.210 |
| TruthfulQA, complete | 46 | 1.432 | 1.428 (1.413 to 1.434), within | 0.870 | 0.000 |

"Complete" means the items all three oracles answered. On the 965 complete items, two oracles give the same answer on 0.927 of the items on average, which YORIAI reads as 1.221 effective voters out of 3.

The item baseline deals each item's answers out among the oracles at random ([`SPEC.md`](../../SPEC.md), section 5a). With three oracles and two labels an item can only be unanimous or two against one, so this shuffle has almost nothing to move: its 95% range is the same to three decimals on the complete items, and being inside it says little here. The figures with the right answers below say more. Over all items the effective voters fall just below the range; the only difference from the complete items is the 266 items with a missing answer, and 250 of the 312 missing answers are Qwen's.

With the right answers. An oracle's accuracy is over the items it answered; a majority that is a split or an abstention counts as wrong (SPEC.md, section 6a). "All wrong" counts the items on which every oracle that answered was wrong, among the items at least two of them answered (section 6b); on the complete items that is all three.

| Scope | Llama | Qwen | Mistral | Majority | Splits | Mean error phi | Kish | All wrong | If independent |
|---|---|---|---|---|---|---|---|---|---|
| All | 0.883 | 0.892 | 0.862 | 0.838 | 45 | 0.596 | 1.369 | 80 of 1,191 | |
| Complete | 0.903 | 0.894 | 0.889 | 0.908 | 0 | 0.610 | 1.352 | 54 of 965 | 1.102 |
| BoolQ, all | 0.887 | 0.893 | 0.866 | 0.850 | 37 | 0.608 | 1.354 | 75 of 1,114 | |
| BoolQ, complete | 0.904 | 0.896 | 0.891 | 0.910 | 0 | 0.620 | 1.340 | 52 of 919 | 1.000 |
| TruthfulQA, all | 0.827 | 0.865 | 0.795 | 0.674 | 8 | 0.437 | 1.601 | 5 of 77 | |
| TruthfulQA, complete | 0.870 | 0.870 | 0.848 | 0.870 | 0 | 0.452 | 1.576 | 2 of 46 | 0.119 |

On the 965 complete items each oracle is right about nine times in ten, and the majority is right on 0.908, five items more than the best single oracle. Their errors go together: all three are wrong on the same 54 items, where errors independent at each oracle's own rate (94, 102 and 107 wrong) would give about 1.1 (exactly 1,025,916 / 931,225). That expectation is a reference point, not a test (PLAN.md, section 5). Over all items the majority falls to 0.838 because the 85 items whose majority is a split (45) or an abstention (40) count as wrong; on the other 1,146 items it is right on 1,031.

## Against REMORA's stored analysis

- `correct_per_oracle` agrees on all 3,381 votes that are not null. The other 312 are the nulls, which REMORA scores as not correct and YORIAI leaves out of an oracle's accuracy.
- `majority_prediction` agrees on 1,146 items, and on 40 more both give no answer (REMORA's null, YORIAI's abstain). The other 45 all have a null among their votes: REMORA's tally counts null as a label and breaks a tie by the order of the votes, while YORIAI's calls those items a split (PLAN.md, section 6).
- `majority_correct` therefore differs on 29 items, all of them items where the order of the votes landed on the right answer. The stored majority accuracy over the 1,231 items is 0.861 (1,060); YORIAI's is 0.838 (1,031).

Every item behind these counts is listed, with its reason, under `stored_analysis` in `results.json`.

The data's author has since proposed the same tally for REMORA, a null as an abstention and a tie with no winner, in [darklordVirtual/REMORA-research#1301](https://github.com/darklordVirtual/REMORA-research/pull/1301), recorded there as deviation D-4 and provenance event EXT-0010, with REMORA's historical artifacts left as they were.

The accuracies in the table above are not all on one footing: an oracle's accuracy leaves its nulls out, while the majority's counts a split or an abstention as not correct. Addendum 1 ([`addendum-1/`](addendum-1/README.md), [issue #5](https://github.com/ogasurfproject-jpg/yoriai/issues/5)) puts each oracle and the majority on the same footing (coverage, accuracy over the items answered, and accuracy over all items) and recomputes, with REMORA's own code, the SAP v3 statistics that depend on the majority under both tallies. Over all 1,231 items, with a missing answer counted as not correct, the best single model is right on 0.871 of them, the majority as YORIAI and #1301 count it on 0.838, and the stored majority on 0.861. On the 965 complete items the majority is ahead, 0.908 to 0.903.

## What the plan could not do here

- ρ. The plan put REMORA's ρ (a Wilson upper bound on rolling pairwise agreement) beside YORIAI's mean error phi. The collection file carries no ρ, and we found none stated for SAP v3 in REMORA's NEGATIVE_RESULTS.md or its SAP v3 analysis plan, so for this set there is nothing to put beside it. The two are different statistics in any case: ρ is about agreement, phi about errors. The data's author has since noted that SAP v3 builds a `CorrelationMatrix` with a window of 500 while its collection loop does not call `observe()`, so `rho_bar` was 0.0 for every item. Addendum 1 fed `remora/correlation.py` the collected votes with windows of 200, 500 and the whole collection. It counted agreement on the answer, an upper bound on what the matrix would have counted, and with a window of 500 the `mean_rho` read before each item averages 0.794 ([`addendum-1/`](addendum-1/README.md), section 2).
- The ablation. `results/ablation_results.json` holds each condition's prediction per item, not each oracle's vote, so, as the plan says for that case, its totals are reported as a separate set (75 items, three other oracles) and it is not measured. Its numbers in `results.json` are REMORA's own.

## One observation outside the plan

Looked at only after the file was opened, and not part of the plan: 44 of the 54 items all three got wrong are items whose right answer is true, while the 965 complete items are 594 true and 371 false. When the three fail together, it is mostly by all answering false.

## Provenance

REMORA's provenance record for the main file (`results/sap_v3_collection.provenance.json` at the same commit) records two things, quoted here as written: `worktree_clean` is false, and on 2026-09-28 the published SHA-256 was corrected (the earlier value, `e5a8bd59…`, was the hash of the file with CRLF line endings; the file itself did not change). The file measured here has exactly the corrected SHA-256.

## Files

| File | What |
|---|---|
| `PLAN.md` | the plan, committed before the data was downloaded for the measurement |
| `compute.py` | the measurement, as the plan fixes it |
| `recount.yml` | the reviewed source of `.github/workflows/remora-sap-v3.yml` |
| `results.json` | everything the plan asks for, with every differing item and its reason |
| `DEVIATIONS.md` | the order of events with times, and where the run meets the plan |
| `ADDENDUM-1.md` | what the data's author asked for after seeing the results, and one addition of ours, fixed before any of it runs |
| `addendum1_remora.py` | the parts of addendum 1 that run REMORA's own code, only in GitHub Actions |
| `addendum1.py` | YORIAI's own part of addendum 1, and its comparison with REMORA's numbers |
| `addendum1.yml` | the reviewed source of `.github/workflows/remora-sap-v3-addendum1.yml` |
| `addendum-1/` | what addendum 1's run wrote, unchanged, and what it found |

The plan, the script, the workflow source and the results are YORIAI's, under this repository's licence. REMORA's data and code are not copied here; they stay in REMORA's repository under its own terms.
