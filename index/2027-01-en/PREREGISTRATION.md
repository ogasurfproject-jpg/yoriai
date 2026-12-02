# Issue 2 (2027-01), English questions, fixed before the run

Fixed on 2026-12-02, before any model was asked. The English run of Issue 2 and the English people's ballot use these questions.

`questions.json` is the English election definition. Each question is the English line already fixed in the Japanese set ([`../2027-01/questions.json`](../2027-01/questions.json), its `en` field), unchanged. Its SHA-256 over the canonical bytes (JSON, sorted keys, no spaces, UTF-8) is:

```
98b7693ee406ddecc50aefbdd3a9e4bf75b339feedb54ae6dfbbb56280994e75
```

The signed record of the English run states `definition_sha256`. It must equal this value. Recompute it with:

```bash
python3 -c "import sys,json; sys.path.insert(0,'python'); import afterai_core as ac; print(ac.sha256_hex(ac.canonical(json.load(open('index/2027-01-en/questions.json', encoding='utf-8')))))"
```

The definition names the Japanese set it translates, with that set's canonical SHA-256 (`e982157a...`, see [`../2027-01/PREREGISTRATION.md`](../2027-01/PREREGISTRATION.md)). The file as stored is timestamped in Bitcoin with OpenTimestamps: [`../../anchors/index_2027-01-en_956f44868d7a.json.ots`](../../anchors/).
