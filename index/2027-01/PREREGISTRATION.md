# Issue 2 (2027-01), fixed before the run

Fixed on 2026-12-01, before any model was asked.

`questions.json` is the election definition. Its SHA-256 over the canonical bytes (JSON, sorted keys, no spaces, UTF-8) is:

```
e982157a00d6dbdd461d8c3aba921fa6fb7a22438bc92e19e5401a8568dcaee9
```

The signed record of Issue 2 states `definition_sha256`. It must equal this value. Recompute it with:

```bash
python3 -c "import sys,json; sys.path.insert(0,'python'); import afterai_core as ac; print(ac.sha256_hex(ac.canonical(json.load(open('index/2027-01/questions.json', encoding='utf-8')))))"
```

20 questions are new and chosen to divide opinion. A1 to A4 repeat Issue 1 (Q06, Q11, Q17, Q24) to show change over time.

The file as stored is timestamped in Bitcoin with OpenTimestamps: [`../../anchors/index_2027-01_3f30ba662035.json.ots`](../../anchors/).
