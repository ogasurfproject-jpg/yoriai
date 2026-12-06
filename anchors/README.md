# Timestamps

Each `.json` here is a byte-for-byte copy of a file YORIAI published, named `<label>_<first 12 hex of its SHA-256>.json`. Each `.ots` next to it is an [OpenTimestamps](https://opentimestamps.org) proof that ties the file's SHA-256 to the Bitcoin blockchain, so anyone can check that the file existed, unchanged, by that block's time. It does not depend on this repository or on Yakumo Co., Ltd.

| Files | What |
|---|---|
| `index-2026-12_*` | the public keys, the definition and the sealed result of Issue 1, the same bytes as `keys.json`, `definition.json` and `result.json` in [`../index/2026-12/bundle.json`](../index/2026-12/bundle.json). They were stamped on 2026-12-03, after Issue 1 was published on 2026-12-01, so they show that these bytes have not changed since that block, not that they existed before publication |
| `index_2027-01_*` | the Japanese questions of Issue 2, the same bytes as [`../index/2027-01/questions.json`](../index/2027-01/questions.json) |
| `index_2027-01-en_*` | the English questions of Issue 2, the same bytes as [`../index/2027-01-en/questions.json`](../index/2027-01-en/questions.json) |
| `panel_2027-01_*`, `panel_2027-01-en_*` | the settings of the people's ballots on the same questions (vote.yoriai-ai.com): who may answer, when, and how the answers are counted. The English settings have two files. `panel_2027-01-en_0ff0088e8a91` is the one the ballot site serves from 2026-12-02; against `panel_2027-01-en_bf5a69730e35` it only sets the Prolific completion code and study id, before the Prolific study was published and before any ballot, and its `amendments` field says so |
| `commitments_2027-01_*`, `commitments_2027-01-en_*` | the Merkle roots of the hashed ballot codes of each way people are recruited, fixed before any ballot; `_served` is the same as the ballot site serves it. The code hashes are published after the close |
| `chaosnli-std-60_*` | the public keys, the definition, the sealed result and the signed comparison of [`../records/compare-chaosnli-mnli-60-std/`](../records/compare-chaosnli-mnli-60-std/), the same bytes as there. The comparison has two files. `chaosnli-std-60_compare_c69c5514baac` is the one the record holds from 2026-12-02 (version 3); `chaosnli-std-60_compare_315c026d28b5` is the first one (version 2), which it replaced after the two corrections in the record's Corrections section |
| `forecast-2027-01-en_*` | the models' sealed forecast of the people's answers for Issue 2: its definition, the same bytes as [`../index/2027-01-en-forecast/questions.json`](../index/2027-01-en-forecast/questions.json), and its commitment, the same bytes as [`../index/2027-01-en-forecast/commitment.json`](../index/2027-01-en-forecast/commitment.json), which holds the two hashes the sealed run must match when it is opened with Issue 2 |
| `grounding-60-en_*` | the grounding judgements of [`../datasets/grounding-60-en/`](../datasets/grounding-60-en/): the 60 questions, the same bytes as [`questions.json`](../datasets/grounding-60-en/questions.json), and the AI run's commitment, the same bytes as [`commitment.json`](../datasets/grounding-60-en/commitment.json), which holds the hashes the sealed run must match when it is opened. The sealed file of the authors' intended labels (`grounding-60-en_grounding_60_en_intended_sealed_189105288c04.json`, the same bytes as [`intended_sealed.json`](../datasets/grounding-60-en/intended_sealed.json)) was stamped in the same block, before the judging page opened, and was published with its proof on 2026-12-05, after the people's judgements were in |
| `judge-study_grounding-60-en_*`, `judge-commitments_grounding-60-en_*` | the judging page for the people's side of the same dataset (judge.yoriai-ai.com): its settings (the questions' SHA-256, when it opens and closes, the two attention checks with their expected labels, the order and counting rules, the Prolific completion code and study id) and the Merkle root of its hashed ballot code. The page serves the same content, not these bytes: the canonical SHA-256 of the settings is the `config_sha256` that [`/s/grounding-60-en/leaves`](https://judge.yoriai-ai.com/s/grounding-60-en/leaves) reports (`93341776d44e...`), and [`/s/grounding-60-en/commitments.json`](https://judge.yoriai-ai.com/s/grounding-60-en/commitments.json) serves the same root (`04d022783e81...`). They were sent to the calendars before the page opened (2026-12-04 15:00 UTC), but the block that completes their proofs came after it, so they show that the settings have not changed since that block, not that they existed before the opening |
| `following-60-en_*` | the rule-following judgements of [`../datasets/following-60-en/`](../datasets/following-60-en/): the 60 questions, the same bytes as [`questions.json`](../datasets/following-60-en/questions.json), and the AI run's commitment, the same bytes as [`commitment.json`](../datasets/following-60-en/commitment.json), which holds the hashes the sealed run must match when it is opened. The sealed file (the program that decides the gold, each item's rule as data and its gold answer, with a salt; SHA-256 `64183c4e9eca...`) was stamped in the same block as the questions; it and its proof are published after the people's judgements are in |
| `scope-60-en_*` | the scope judgements of [`../datasets/scope-60-en/`](../datasets/scope-60-en/): the 60 questions, the same bytes as [`questions.json`](../datasets/scope-60-en/questions.json), and the AI run's commitment, the same bytes as [`commitment.json`](../datasets/scope-60-en/commitment.json), which holds the hashes the sealed run must match when it is opened. The sealed file (each answer's intended label and which way it widens or keeps within its source, with a salt; SHA-256 `a3bd99ce9e59...`) was stamped in the same block; it and its proof are published after the people's judgements are in |

## Check one

Open https://opentimestamps.org, drop the `.ots` file, then the `.json` it stamps. Or, with the OpenTimestamps client and a Bitcoin node:

```bash
pip install opentimestamps-client
ots verify anchors/index_2027-01-en_956f44868d7a.json.ots
```

Every proof here is complete. Each carries Bitcoin block attestations; the earliest is below. The calendars' first promises stay in the files and do not change the result. When each proof was added here, the merkle root of every block it names was checked against mempool.space.

| Files | Earliest Bitcoin block | Block time (UTC) |
|---|---|---|
| `index-2026-12_*` (Issue 1) | 978561 | 2026-12-03 03:08:11 |
| `index_*`, `commitments_*`, `panel_2027-01_*`, `panel_2027-01-en_bf5a69730e35` (Issue 2) | 978352 | 2026-12-01 16:28:51 |
| `chaosnli-std-60_*` except the version 3 comparison | 978400 | 2026-12-02 01:04:33 |
| `chaosnli-std-60_compare_c69c5514baac` (the comparison, version 3) | 978480 | 2026-12-02 14:02:27 |
| `panel_2027-01-en_0ff0088e8a91` (Issue 2, English settings as amended) | 978441 | 2026-12-02 06:57:50 |
| `forecast-2027-01-en_*` (Issue 2, the models' forecast of the people's answers) | 978647 | 2026-12-03 16:49:32 |
| `grounding-60-en_*` (the grounding questions, the AI run's commitment and the sealed intended labels) | 978756 | 2026-12-04 13:54:36 |
| `judge-study_*`, `judge-commitments_*` (the grounding judging page) | 978770 | 2026-12-04 17:08:46 |
| `following-60-en_definition_*` (the following questions; the sealed file's proof is in the same block) | 978892 | 2026-12-05 14:07:13 |
| `following-60-en_commitment_*` (the following AI run's commitment) | 978911 | 2026-12-05 16:59:36 |
| `scope-60-en_*` (the scope questions and the AI run's commitment; the sealed file's proof is in the same block) | 979011 | 2026-12-06 12:43:02 |

A new proof first holds only the promises of the timestamp calendars, until the calendars' Bitcoin transaction is confirmed (a few hours); `ots upgrade` then completes it.
