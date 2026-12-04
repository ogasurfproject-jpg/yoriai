# YORIAI grounding 60

Sixty short pairs of a source and an answer, each judged as supported, not supported or contradicted by the source. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-04 | [`questions.json`](questions.json), canonical SHA-256 `973ff729c3dc...`; the authors' intended labels sealed, SHA-256 `189105288c04...` |
| AI run sealed | 2026-12-04 13:44:19 | [`commitment.json`](commitment.json), SHA-256 `83fba1601407c926e8b7d91d30d5eaba6e0d8346f7ebc2e2e999e901b5b9fe92` |
| People's judgements | collected 2026-12-04, from 15:08 until Prolific reported it complete at 16:38 | 50 people on Prolific, through the judging page at judge.yoriai-ai.com; not yet counted. 50 people, lowered from about 100 on 2026-12-04 before anyone was asked ([amendment](PREREGISTRATION.md#amendments)) |
| Seal opened, results computed | after the people's judgements are in | |

The AI run asked eight models, two each from Anthropic, OpenAI, Google and xAI, each item in its own call, three rounds: 1,440 calls, all answered, every one through the attestor of [`WITNESS.md`](../../WITNESS.md), and every counted reply signed after one of Bitcoin blocks 978751 to 978754. `commitment.json` names the models, those blocks, and the SHA-256 of the run's `SHA256SUMS` and `result.json`.

The run's folder stays closed until the people's judgements are in; the run printed none of the models' answers to the screen. When the folder is published, its `SHA256SUMS` and `result.json` must have the SHA-256 that `commitment.json` names, and `python3 python/yoriai_verify.py` must pass on it.

Bitcoin timestamps of `questions.json` (the same bytes, SHA-256 `54a0c1dbd020...`), of the sealed file and of `commitment.json` were requested from the OpenTimestamps calendars on 2026-12-04. All three proofs are complete in Bitcoin block 978756 (2026-12-04 13:54:36 UTC), before the judging page opened at 15:00 UTC. The proofs of `questions.json` and `commitment.json` are in [`../../anchors/`](../../anchors/); the sealed file and its proof are published there only after the people's judgements are in.

The judging page's settings (the questions' SHA-256, the window, the two attention checks, the order and counting rules) and the commitment to its ballot code were sent to the calendars before the page opened, but the Bitcoin block that completes their proofs, 978770 (2026-12-04 17:08:46 UTC), came after it opened. Those proofs show that the settings have not changed since that block, not that they existed before the opening. They are in [`../../anchors/`](../../anchors/) as `judge-study_*` and `judge-commitments_*`.
