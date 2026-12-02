# Timestamps

Each `.json` here is a byte-for-byte copy of a file YORIAI published, named `<label>_<first 12 hex of its SHA-256>.json`. Each `.ots` next to it is an [OpenTimestamps](https://opentimestamps.org) proof that ties the file's SHA-256 to the Bitcoin blockchain, so anyone can check that the file existed, unchanged, by that block's time. It does not depend on this repository or on Yakumo Co., Ltd.

| Files | What |
|---|---|
| `index_2027-01_*` | the Japanese questions of Issue 2, the same bytes as [`../index/2027-01/questions.json`](../index/2027-01/questions.json) |
| `index_2027-01-en_*` | the English questions of Issue 2, the same bytes as [`../index/2027-01-en/questions.json`](../index/2027-01-en/questions.json) |
| `panel_2027-01_*`, `panel_2027-01-en_*` | the settings of the people's ballots on the same questions (vote.yoriai-ai.com): who may answer, when, and how the answers are counted |
| `commitments_2027-01_*`, `commitments_2027-01-en_*` | the Merkle roots of the hashed ballot codes of each way people are recruited, fixed before any ballot; `_served` is the same as the ballot site serves it. The code hashes are published after the close |
| `chaosnli-std-60_*` | the public keys, the definition, the sealed result and the signed comparison of [`../records/compare-chaosnli-mnli-60-std/`](../records/compare-chaosnli-mnli-60-std/), the same bytes as there |

## Check one

Open https://opentimestamps.org, drop the `.ots` file, then the `.json` it stamps. Or, with the OpenTimestamps client and a Bitcoin node:

```bash
pip install opentimestamps-client
ots verify anchors/index_2027-01-en_956f44868d7a.json.ots
```

A new proof first holds only the promises of the timestamp calendars, until the calendars' Bitcoin transaction is confirmed (a few hours). The proofs published on 2026-12-02 are at that stage; `ots upgrade` completes them, and the completed proofs replace these files.
