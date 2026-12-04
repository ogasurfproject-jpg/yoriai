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

The GitHub Action at the root of this repository ([`action.yml`](../action.yml), step in [`action/run.py`](../action/run.py)) uses the same interface over the repository's own files.
