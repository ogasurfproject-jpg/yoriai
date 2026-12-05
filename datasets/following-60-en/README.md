# YORIAI following 60

Sixty short items, each a request, one rule about the form of the response, and the response; the question for each is whether the response keeps the rule. No one decides the gold answer: a short program checks each rule, and the program and its verdicts are sealed until the people's judgements are in. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-05 | [`questions.json`](questions.json), canonical SHA-256 `02ea7e16095e...`; the program and its verdicts sealed, SHA-256 `64183c4e9eca...` |
| AI run sealed | 2026-12-05 16:11:17 | [`commitment.json`](commitment.json), SHA-256 `39e5c195a1a7c3790e34ff7b94f7b44915189a951dec9e2766d0e3d196dcaf23` |
| People's judgements | opened on Prolific 2026-12-05 23:17 | 50 people, through the judging page at judge.yoriai-ai.com |
| Seal opened, results computed | after the people's judgements are in | |

The AI run asked eight models, two each from Anthropic, OpenAI, Google and xAI, each item in its own call, three rounds: 1,440 calls, all answered, every one through the attestor of [`WITNESS.md`](../../WITNESS.md), and every counted reply signed after one of Bitcoin blocks 978890 to 978906. `commitment.json` names the models, those blocks, and the SHA-256 of the run's `SHA256SUMS` and `result.json`.

Google's two models refused every call at first: the Google project had reached its monthly spend cap, and each call came back HTTP 429. After the cap was raised, the run's second pass asked again every item left unanswered, and every one was answered. The record keeps the counted calls; the refused calls are not counted.

The run's folder stays closed until the people's judgements are in; the run printed none of the models' answers to the screen. When the folder is published, its `SHA256SUMS` and `result.json` must have the SHA-256 that `commitment.json` names, and `python3 python/yoriai_verify.py` must pass on it.

Bitcoin timestamps of `questions.json` (the same bytes, SHA-256 `7061f810af0f...`), of the sealed file and of `commitment.json` were requested from the OpenTimestamps calendars on 2026-12-05. The proofs of `questions.json` and of the sealed file are complete in Bitcoin block 978892 (2026-12-05 14:07:13 UTC), and the proof of `commitment.json` in block 978911 (16:59:36 UTC), before the people's judgements opened on Prolific at 23:17 UTC. The proofs of `questions.json` and `commitment.json` are in [`../../anchors/`](../../anchors/); the sealed file and its proof are published only after the people's judgements are in.
