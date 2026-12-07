# Deviations from PLAN.md

None in what was measured or how it was computed. The notes below give the order of events with times (JST, 2026-12-07), so that where the measurement ran, and who held the data when, can be answered from this file.

1. Where it ran. PLAN.md does not say where the measurement runs. The script ran first in YORIAI's own workspace at 11:24, on files it downloaded itself, and then in this repository's GitHub Actions at 11:49 ([run 47738156202](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/47738156202)), which downloaded them again. Both gave byte-identical results, SHA-256 `f31dc5cfd48622b1767f3f3b63ab83d8a494f4cd0895bb09bbe50fcbde3a7ff7`. The copy in note 2, given to the same script, gave the same results. REMORA's own code, which the plan allows only when a right answer is not a JSON boolean, was not needed and ran nowhere.

2. Who held the data, and when. The plan was committed at 10:17 (`cb29e1b`) and pushed at 10:24, and its SHA-256 went to the data's author at 11:11. At 11:12:48, YORIAI's side fetched both files only to check their SHA-256 against the author's provenance record, and kept that copy in a private place. Until 11:54 the copy was only taken out of the git objects and hashed, and the provenance file was read. `compute.py` was committed at 11:14:00 (`e8a586c`), 72 seconds after the fetch. Its commit message says "before the data is downloaded": that is true of the script's own download and of its first run, not of that hash check. `compute.py` has not changed since `e8a586c`. YORIAI's own run downloaded the files at 11:24, and its numbers were out at 11:25. The private copy was first opened at 11:54, after those numbers were out, to recount them independently with the same script.

3. Section 6, ρ. The collection file carries no ρ and none is stated for SAP v3 in REMORA's documents, so nothing is set beside the mean error phi for this set ([`README.md`](README.md), "What the plan could not do here").

4. Section 7, the ablation file. It holds no per-oracle votes, so its totals are reported as a separate set, as the plan says for that case.

5. One observation outside the plan is reported in [`README.md`](README.md) and marked as such.

6. When it was published. The results here were ready at 12:14 (`d7368e9`), and the numbers went to the data's author at 12:26. At 15:47 he asked for the complete results file before anything was published; it went to him at 16:41, the same bytes as `results.json`, and at 16:50 he confirmed that it had arrived. These files were then published on 2026-12-09 (JST), right after a package release of this repository that was already set for that morning. Every commit keeps the time it was made.

7. Addendum 1. After the results went to the data's author, he asked for SAP v3's majority-dependent statistics under both tallies, for REMORA's correlation matrix with several windows, and for every accuracy on one footing; YORIAI added how far the correlation term SAP v3 never fed could have moved its selection arms. [`ADDENDUM-1.md`](ADDENDUM-1.md) fixes all of it after the plan and before any of it runs, and its SHA-256 went to him in [issue #5](https://github.com/ogasurfproject-jpg/yoriai/issues/5) first. None of it changes what `PLAN.md` fixed or what `results.json` holds.
