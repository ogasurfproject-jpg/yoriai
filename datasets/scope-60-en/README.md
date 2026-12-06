# YORIAI scope 60

Sixty short pairs of a source and an answer; the question for each is whether the answer is supported by the source. Thirty answers widen what the source says (part of a set becomes the whole set, one place becomes everywhere, one occasion becomes always, a condition is dropped, an average becomes each member, one model becomes the whole kind), and thirty keep within it. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

The set follows from grounding 60 ([`../grounding-60-en/`](../grounding-60-en/)), where 12 of the judges' 17 wrong answers fell on two items whose answer widens the source. Two items show where it happens; sixty show how often, for the judges and for people, and on which side.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-06 | [`questions.json`](questions.json), canonical SHA-256 `92dfdfe1b0aa...`; the authors' intended labels and kinds sealed, SHA-256 `a3bd99ce9e59...` |
| Computation fixed | 2026-12-06 | [`compute.py`](compute.py) checks every hash and computes every number of the preregistration from the files that will be placed here; written and tested on made-up ballots and counts before any model or person is asked |
| AI run | planned between 2026-12-09 and 2026-12-13 | eight models, every call witnessed; the run is sealed and timestamped in Bitcoin before the people are asked |
| People's judgements | after the AI run is sealed and following 60 has closed | 50 people on Prolific, through the judging page at judge.yoriai-ai.com |
| Seal opened, results computed | after the people's judgements are in | `python3 datasets/scope-60-en/compute.py` writes `results.json`; with `--check` it recomputes and compares |

The items, the labels and the instructions are in `questions.json`, exactly as the models and the people see them. The authors' intended labels, and which way each answer widens or keeps within its source, stay sealed until the people's judgements are in; then the sealed file is published here and its SHA-256 must be the one above.

Data: CC BY 4.0. Code: Apache-2.0. Yakumo Co., Ltd. (株式会社八工門).
