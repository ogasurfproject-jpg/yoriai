# Enclave programs

The programs that run inside Google Confidential Space on Intel TDX. Their records are checked by the checkers in
`python/` and `js/`, against `vectors/`.

| Folder | What | Document |
|---|---|---|
| `core/` | the skeleton both programs share: keys made at every boot, the boot record with Google's token and the raw TDX evidence, the per-boot hash chain, HPKE (RFC 9180) to open a sealed secret | |
| `fetch/` | calls a model provider itself over TLS, with the API key sealed to the boot | `ENCLAVE_FETCH.md`, WITNESS.md section 14 |
| `judge/` | runs an open-weights model with llama.cpp, the weights fetched at boot and checked by SHA-256 | `ATTESTED_JUDGE.md`, WITNESS.md section 15 |
| `ct/` | Chrome's Certificate Transparency log list baked into the fetch image | |
| `RUN_PLAN_1.md` | the plan of the first whole run (draft) | |
| `JUDGE_PLAN_1.md` | the plan of the attested judge's first runs, also inside its image | `ATTESTED_JUDGE.md` |
| `JUDGE_PLAN_2.md` | a plan of a council of eight open models that could not sit: six of ten models passed its smoke test | `ATTESTED_JUDGE.md` |
| `JUDGE_PLAN_3.md` | the plan that takes its place, also inside its image: the same council with the form of the answer held fixed; `judge/make_job.py` makes its question file, `judge/smoke.py` asks who can sit | `ATTESTED_JUDGE.md` |
| `JUDGE_PLAN_4.md` | the plan of four small models on the portable judge (`portable/`), also inside its image: signed answers that any computer can repeat to the last bit | `ATTESTED_JUDGE.md` |

Status (2026-12-24): the fetch image `sha256:7074777adbf88d81b28e741b877cf0268fef1f008747bf1dc7e5888247dd3f22` (commit `76864c5`, workflow run 48802046773, the program's fourth image, the first that asks the launcher for a PKI token) is built and listed in `programs.json`; the second, which exposed no port, and the third, whose OIDC token carried no certificate chain, were taken out before any run. The fetch program has made three series of real runs with this image; the third counts ([`records/enclave-fetch-h981144-20261223_133544/`](../records/enclave-fetch-h981144-20261223_133544/)). The judge's image is `sha256:69613733e1cb3e2f2d890abe841454453a0dcea9f582d238171014cd1195fcf1` (commit `c856d61`, workflow run 51533559506); its first four boots, by the plan in `JUDGE_PLAN_1.md`, are in [`records/attested-judge-1/`](../records/attested-judge-1/).

## Images

`.github/workflows/enclave-image.yml` (started by hand) builds `fetch/Dockerfile` or `judge/Dockerfile` twice, on two
fresh BuildKit builders, with the repository root as the build context, and compares the two OCI archives byte for
byte. Only when they match, and only when asked, it copies the image unchanged to
`ghcr.io/ogasurfproject-jpg/yoriai-enclave-<image>:<tag>` and reads the registry back until it names the same digest.
An image digest goes into the checkers' pinned list only after that.

What is pinned:

| Input | Pinned as |
|---|---|
| Base image (both images) | `node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7` (index digest, read 2026-12-09T18:09Z) |
| BuildKit | `moby/buildkit:buildx-stable-1@sha256:0039c1d47e8748b5afea56f4e85f14febaf34452bd99d9552d2daa82262b5cc5` |
| Time | `SOURCE_DATE_EPOCH` = the time of the commit built, and `rewrite-timestamp` |
| Debian packages for the judge's build stage | `snapshot.debian.org`, date `20261201T000000Z` |
| llama.cpp (judge) | commit `9b4a75c47316f83f3d14ab8ac1189d9f459b7c26` (tag b12938), checked with `git rev-parse` |
| CT log list (fetch) | `ct/log_list.json`, SHA-256 `946ad696a5d62effd5794ac7a3c8ef2f57644ca1412ba9a9128735c35403f4c7`, fetched 2026-12-09T17:29:34Z; the workflow checks it before building |
| Weights (judge) | not in the image (fourteen models are pinned: two for the first runs, eight more on 2026-12-24, and four small ones for the portable judge on 2026-12-25); `judge/policy.json` pins each model's URL at a fixed commit, its size and its SHA-256 |
| Questions (judge) | `judge/jobs/`, in the image; `judge/policy.json` pins each file's SHA-256 |

To rebuild by hand on a Linux x86-64 machine with Docker and buildx, run the commands of the workflow's step "Build
twice on two fresh builders, compare" from the repository root, with `IMAGE`, `BUILDKIT` and `SOURCE_DATE_EPOCH` set
as the workflow sets them. The digest printed must equal the one in the checkers' pinned list and in Google's token.

What the image does not fix: the Confidential Space image itself (Google's launcher and OS), chosen when the machine
is made; its version shows in the token (`swversion`) and, with raw evidence, in RTMR0 to RTMR2 (WITNESS.md section 13).
