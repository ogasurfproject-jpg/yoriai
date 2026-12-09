# Packages

The Python package and the npm package named `yoriai` are built from this repository, its files copied byte for byte.

```
python3 packages/build.py --out build-out    # build-out/python (pyproject) and build-out/npm (package.json)
```

`build.py` copies the reference implementations, the conformance vectors with their checkers, the witnessed council record the Python checker reads, the pinned log key and attestor addresses, the three specifications and the licence. It stops when any of them differs from the commit at HEAD, and writes `VENDORED.json` with that commit and each file's SHA-256. Each package adds only a thin interface: `python/src/yoriai/__init__.py` and `__main__.py`, `npm/index.js` and `cli.js`.

Anyone can check an installed package against this repository:

```
yoriai provenance        # or: npx yoriai provenance ; the commit, and every SHA-256 checked
yoriai selftest          # or: npx yoriai selftest   ; this repository's checkers, on the package's files
```

Releases run in GitHub Actions from [`workflows/`](workflows/) (copied to `.github/workflows/`), building from the release tag: PyPI with Trusted Publishing and attestations, npm with trusted publishing and provenance, so each release says which commit and which workflow built it.

The package version follows the reference implementation's (`VERSION` in `python/yoriai_measure.py` and `js/measure.js`); a change to the interface alone, or to how the packages are built or published, raises the last number.

The first release, 0.16.0 (2026-12-05, tag `v0.16.0` at 8837dac), went to PyPI that way, with attestations from `publish-pypi.yml`. On npm it was published from the maintainer's machine, because npm lets a package name a trusted publisher only once the package exists; npm 0.16.0 therefore has no provenance statement, though `npx yoriai provenance` still checks every one of its files against the commit. 0.16.1 carries the same reference files, conformance vectors and records as 0.16.0; only the version number and the commit named in `VENDORED.json` differ. It is the first release published from both workflows, so it has attestations on PyPI and provenance on npm.

0.16.6 carries the checkers as WITNESS.md and LOG.md stand on 2026-12-09. A witness record from an attestor that runs in a confidential VM holds when the attestor's attestation token, from Google Confidential Space and, where the listed entry asks for it, from Intel Trust Authority, names the key that signed the record, checked up to roots the packages carry (WITNESS.md section 13). `witness/attestors.json` now lists such an enclave, and receipts check it too (LOG.md section 5). The whole-body check (WITNESS.md section 3, check 8) also asks that the body the attestor extracted is not empty; before, a record with an empty body passed it and failed only where the reply is read. The witness vectors grow from 73 to 217, among them records of the measurement service itself (WITNESS.md section 12), and the log vectors from 452 to 454; the earlier ones did not change. SPEC.md section 5a gains two notes on what the item baseline cannot show. The Action's description is shorter, to fit the GitHub Marketplace. `VERSION` stays 0.16.0: no output of a published record or earlier vector changes.

0.16.5 closes three holes. Two were found by the review of a port to DeepEval. A classifier that gives several labels in a DeepEval test run now has no vote there, as CONVERT.md section 6.3 says; DeepEval 4.3.7 names the evaluation model on the first label only, and 0.16.4 counted the first label as the vote. And `majority_accuracy` and `split_questions` read the tally itself, so a real label spelled `split` or `abstain` can no longer make a tie or no majority count as right (SPEC.md, revision of 2026-12-07). The third was reported by a review of 2026-12-01 and left open: the two reference implementations disagreed on some inputs. Now `seed` must be a string and `options` and `abstain_labels` lists of strings, `abstain_labels` are trimmed as choices are, and both languages trim the same characters (SPEC.md, second revision of 2026-12-07; SELECT.md and WITNESS.md follow). The measurement vectors grow from 111 to 120, the select vectors from 51 to 54, the witness vectors from 72 to 73 and the conversion vectors from 45 to 47; the earlier ones did not change. It also follows LOG.md's revision of 2026-12-07, which removes a limit the log had written down: a publication showed the receipt's salt, and with the counts in the answer a vote table could often be found by trying the few tables they allow. An entry made since version 0.23.0 of the service also commits to the answer under a publish salt drawn apart from the salt, and its publication shows only the publish salt. `measure` with `publish` checks that the publication is the receipt's by its leaf hash and the salt it shows. The log vectors grow from 438 to 452 after the earlier ones, which did not change. `VERSION` stays 0.16.0: no output of a published record or earlier vector changes.

0.16.4 adds `from_deepeval` (`fromDeepeval` in JavaScript): the judges' votes read from a DeepEval test run, the `test_run_<time>.json` DeepEval writes to `results_folder` (CONVERT.md, section 6), with `--from deepeval` on the command line and `from: deepeval` in the GitHub Action. Each metric and each classifier that names its evaluation model is a judge. The conversion vectors grow from 31 to 45 cases; the 31 earlier ones did not change.

0.16.3 adds to both packages `from_promptfoo` and `from_inspect` (`fromPromptfoo`, `fromInspect` in JavaScript): the judges' votes read from a promptfoo results file or an Inspect AI eval log (yoriai-convert-v1, `CONVERT.md`), with `--from promptfoo|inspect` on the command line and `yoriai convert` to print the votes alone. The GitHub Action gains `from`, `question-var` and `scorers`. The packages carry `CONVERT.md` and its 31 vectors, which `yoriai selftest` runs.

0.16.2 adds to both packages `publish` (the answer, never the input, published with a badge and checked against the log; `--publish` on the command line), `published` (check a published answer) and `select` (which judges to keep, yoriai-select-v1), and to the Python package `compare` (two answers side by side). It also carries `SELECT.md` and the select vectors, which the conformance checkers of the repository now run, so `yoriai selftest` covers them. The GitHub Action gains `publish`, `previous`, `max-drop` and `readme`, for a check that runs every month.

The GitHub Action at the root of this repository ([`action.yml`](../action.yml), step in [`action/run.py`](../action/run.py)) uses the same interface over the repository's own files.
