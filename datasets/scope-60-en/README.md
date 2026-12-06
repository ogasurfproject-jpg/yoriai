# YORIAI scope 60

Sixty short pairs of a source and an answer; the question for each is whether the answer is supported by the source. Thirty answers widen what the source says (part of a set becomes the whole set, one place becomes everywhere, one occasion becomes always, a condition is dropped, an average becomes each member, one model becomes the whole kind), and thirty keep within it. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

The set follows from grounding 60 ([`../grounding-60-en/`](../grounding-60-en/)), where 12 of the judges' 17 wrong answers fell on two items whose answer widens the source. Two items show where it happens; sixty show how often, for the judges and for people, and on which side.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-06 | [`questions.json`](questions.json), canonical SHA-256 `92dfdfe1b0aa...`; the authors' intended labels and kinds sealed, SHA-256 `a3bd99ce9e59...` |
| Computation fixed | 2026-12-06 | [`compute.py`](compute.py) checks every hash and computes every number of the preregistration from the files that will be placed here; written and tested on made-up ballots and counts before any model or person is asked |
| AI run sealed | 2026-12-06 12:30:38 | [`commitment.json`](commitment.json), SHA-256 `56371ebed1e96ca1f267a9c4c7892c3e955505230c78722a3e715d0f68334553`; run earlier than the planned 2026-12-09 to 2026-12-13, see below |
| People's judgements | after the AI run is sealed and following 60 has closed | 50 people on Prolific, through the judging page at judge.yoriai-ai.com |
| Seal opened, results computed | after the people's judgements are in | `python3 datasets/scope-60-en/compute.py` writes `results.json`; with `--check` it recomputes and compares |

The AI run asked eight models, two each from Anthropic, OpenAI, Google and xAI, each item in its own call, three rounds: 1,440 calls, all answered, every one through the attestor of [`WITNESS.md`](../../WITNESS.md), and every counted reply signed after one of Bitcoin blocks 979007 to 979009. `commitment.json` names the models, those blocks, and the SHA-256 of the run's `SHA256SUMS` and `result.json`; [`compute.py`](compute.py) stops unless the published record matches both.

The run was made on 2026-12-06, earlier than the window PREREGISTRATION.md planned (2026-12-09 to 2026-12-13). That window was chosen only to keep the run clear of other scheduled work, and the evening of 2026-12-06 was clear as well. Nothing else changed: the questions, the protocol and the computation are the ones fixed before the run, and the run was sealed before any person is asked, as the preregistration requires.

The run's folder stays closed until the people's judgements are in. When it is published, its `SHA256SUMS` and `result.json` must have the SHA-256 that `commitment.json` names, and `python3 python/yoriai_verify.py` must pass on it.

Bitcoin timestamps of `questions.json`, of the sealed file and of `commitment.json` were requested from the OpenTimestamps calendars on 2026-12-06 (11:49 and 12:31 UTC). All three proofs are complete in Bitcoin block 979011 (2026-12-06 12:43:02 UTC); the people's judgements had not opened then. The proofs of `questions.json` and `commitment.json` are in [`../../anchors/`](../../anchors/) (`scope-60-en_definition_ef3f9462e780.json.ots` and `scope-60-en_commitment_56371ebed1e9.json.ots`); the sealed file and its proof are published only after the people's judgements are in.

The items, the labels and the instructions are in `questions.json`, exactly as the models and the people see them. The authors' intended labels, and which way each answer widens or keeps within its source, stay sealed until the people's judgements are in; then the sealed file is published here and its SHA-256 must be the one above.

Data: CC BY 4.0. Code: Apache-2.0. Yakumo Co., Ltd. (株式会社八工門).
