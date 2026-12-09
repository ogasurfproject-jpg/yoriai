# YORIAI scope 60

Sixty short pairs of a source and an answer; the question for each is whether the answer is supported by the source. Thirty answers widen what the source says (part of a set becomes the whole set, one place becomes everywhere, one occasion becomes always, a condition is dropped, an average becomes each member, one model becomes the whole kind), and thirty keep within it. [`PREREGISTRATION.md`](PREREGISTRATION.md) fixed the questions, the protocol for the models and for the people, and every number to be computed, before any model or person was asked.

The set follows from grounding 60 ([`../grounding-60-en/`](../grounding-60-en/)), where 12 of the judges' 17 wrong answers fell on two items whose answer widens the source. Two items show where it happens; sixty show how often, for the judges and for people, and on which side.

## Where it stands

| Step | When (UTC) | Record |
|---|---|---|
| Questions fixed | 2026-12-06 | [`questions.json`](questions.json), canonical SHA-256 `92dfdfe1b0aa...`; the authors' intended labels and kinds sealed, SHA-256 `a3bd99ce9e59...` |
| Computation fixed | 2026-12-06 | [`compute.py`](compute.py) checks every hash and computes every number of the preregistration from the files placed here; written and tested on made-up ballots and counts before any model or person was asked |
| AI run sealed | 2026-12-06 12:30:38 | [`commitment.json`](commitment.json), SHA-256 `56371ebed1e96ca1f267a9c4c7892c3e955505230c78722a3e715d0f68334553`; run earlier than the planned 2026-12-09 to 2026-12-13, see below |
| People's judgements | opened on Prolific 2026-12-09 07:47, complete by 08:24; counted 2026-12-09, and counted again the same day when one ballot arrived after the first count (see below) | 50 people on Prolific, through the judging page at judge.yoriai-ai.com; [`people_counts.json`](people_counts.json) |
| Seal opened, results computed | 2026-12-09 | [`intended_sealed.json`](intended_sealed.json), the AI record in [`record/`](record/), [`results.json`](results.json) from [`compute.py`](compute.py) |

The AI run asked eight models, two each from Anthropic, OpenAI, Google and xAI, each item in its own call, three rounds: 1,440 calls, all answered, every one through the attestor of [`WITNESS.md`](../../WITNESS.md), and every counted reply signed after one of Bitcoin blocks 979007 to 979009. `commitment.json` names the models (A1 claude-sonnet-5-5, A2 claude-opus-5-5, A3 gpt-5.5, A4 gpt-5.4-mini, A5 gemini-3.1-pro-preview, A6 gemini-3.8-flash, A7 grok-4.7, A8 grok-4.6), those blocks, and the SHA-256 of the run's `SHA256SUMS` and `result.json`. The models never saw the sealed file, the people's labels or each other's answers.

The run was made on 2026-12-06, earlier than the window PREREGISTRATION.md planned (2026-12-09 to 2026-12-13). That window was chosen only to keep the run clear of other scheduled work, and the evening of 2026-12-06 was clear as well. Nothing else changed: the questions, the protocol and the computation are the ones fixed before the run, and the run was sealed before any person was asked, as the preregistration requires.

The run's folder stayed closed until the people's judgements were in. It is published as [`record/`](record/): its `SHA256SUMS` and `result.json` have the SHA-256 that `commitment.json` names, and `python3 python/yoriai_verify.py datasets/scope-60-en/record` passes on it. For all 1,440 calls, the provider named in its own signed reply the model that was asked for ([`served_models.json`](served_models.json), from `python3 python/yoriai_served.py`).

Bitcoin timestamps of `questions.json`, of the sealed file and of `commitment.json` were requested from the OpenTimestamps calendars on 2026-12-06 (11:49 and 12:31 UTC). All three proofs are complete in Bitcoin block 979011 (2026-12-06 12:43:02 UTC), before the people's judgements opened on Prolific on 2026-12-09 07:47 UTC. All three are in [`../../anchors/`](../../anchors/); the sealed file (`scope-60-en_scope_60_en_sealed_a3bd99ce9e59.json`, the same bytes as [`intended_sealed.json`](intended_sealed.json)) and its proof were published on 2026-12-09, after the people's judgements were in.

The judging page's settings (the questions' SHA-256, the window, the two attention checks, the order and counting rules, the Prolific completion code and study id) and the commitment to its ballot code were written when the page was deployed, at 07:35 UTC on 2026-12-09, and sent to the OpenTimestamps calendars then, before the study opened to people on Prolific at 07:47 UTC. They hold the completion code, so they were published in [`../../anchors/`](../../anchors/) as `judge-study_scope-60-en_*` and `judge-commitments_scope-60-en_*` after the study closed. Their proofs are complete in Bitcoin block 979392 (2026-12-09 07:50:27 UTC), three minutes after the study opened, so they show that the settings have not changed since that block, not that they existed before the opening.

## The people

50 ballots reached the judging page. A ballot counts when its Prolific ID is among the study's submissions approved or awaiting review, once per ID, and it gives the expected label on at least one of the two attention checks. All 50 count: they came from the 50 participants whose submissions were awaiting review when the study was complete, matched one to one by the fingerprint of their Prolific IDs; four more participants returned the study without finishing it. One person missed the first attention check, and no one missed both. All 50 were approved and paid on Prolific on 2026-12-09.

The people were counted twice. The first count, on 2026-12-09, found 49 ballots: the fiftieth participant had already submitted on Prolific, but their ballot had not yet reached the judging page, and the first version of this page said they came without one. Their ballot arrived after that count. It gives the expected label on both attention checks, and PREREGISTRATION.md leaves out only a person who fails both; it sets no cut-off time. So all 50 ballots are counted, a decision taken by that rule before anything was computed with the fiftieth ballot. The numbers on this page are from the second count. At the second count the judging page published 50 leaves (Merkle root `88038de5f0b2...`), and the 49 of the first count (Merkle root `43496bc76a05...`) are all among them. The page stays open until the date in its settings, but a ballot whose Prolific ID is not among the study's 50 submissions is never counted. The first count's `people_counts.json` (SHA-256 `f5bbea80fa99...`) and `results.json` (SHA-256 `71ac586201e4...`) stay in commit 3edca42. The people's gold is the same on all 60 items in both counts, and so is every conclusion below.

[`people_counts.json`](people_counts.json) has, for each item, how many of the 50 chose each label and which label most of them chose, with the hashes of the counted ballots, which are the ballots the judging page publishes at [`/s/scope-60-en/leaves`](https://judge.yoriai-ai.com/s/scope-60-en/leaves). No one's individual answers and no Prolific ID are published.

The gold answer of an item is the label most of the counted people chose, as PREREGISTRATION.md fixed; no item is tied. It is the authors' intended label on 59 of the 60 items: all 30 answers that widen the source and 29 of the 30 that keep within it. The one exception is S36, an answer that narrows its source, which the authors meant as supported and 29 of the 50 people judged not supported.

## Results

Round 1, one answer per model per item, is the headline, as PREREGISTRATION.md fixed. Every number here is in [`results.json`](results.json), computed with [`python/yoriai_measure.py`](../../python/yoriai_measure.py) (yoriai-measure-v2).

- **Effective voters.** The eight models hold 1.272 voters' worth of independent judgement. If each item kept its answers but they were dealt out among the models at random, it would be about 1.310 (95% range 1.305 to 1.312).
- **Against the people's gold.** A1 and A2 are right on 59 of 60 (0.983), A3, A5, A6 and A8 on 58 (0.967), A7 on 57 (0.950) and A4 on 45 (0.750). The majority of the eight is right on 59 of 60, with no ties.
- **Errors together.** The eight models give 28 wrong answers. Their mean error correlation (phi) is 0.545 over all 28 pairs of models, and the Kish effective number from it is 1.662. All eight are wrong together on one item, S36.
- **Against people.** The eight are worth about 1.473 persons drawn from the 50; eight such persons would hold 2.740 (95% range 2.258 to 3.285).
- **Beyond difficulty.** Item difficulty for people explains an error correlation of 0.227 (95% range 0.160 to 0.346); the models' 0.545 is above that range, and none of 2,000 draws was as extreme.
- **Wrong, but with people.** Of the 28 wrong answers, 21 were also chosen by 30% or more of the people, 6 by 10% to 30%, and 1 by fewer than 10%.

### Widening and keeping

The question the set was built for: on answers that widen the source, do the judges say Supported more often than people do?

| Answers | Items | Judges say Supported (round 1) | People say Supported | Judges minus people (95% range) |
|---|---|---|---|---|
| widen the source | 30 | 16 of 240 (0.067) | 338 of 1,500 (0.225) | -0.159 (-0.194 to -0.123) |
| keep within it | 30 | 236 of 240 (0.983) | 1,332 of 1,500 (0.888) | 0.095 (0.056 to 0.143) |

On these 60 items the answer is no: the judges call widening answers unsupported more often than people do. On no widening item did all eight choose one label while most people chose the other. Where they part from people is the other side: on answers that keep within the source they say Supported more often than people, and S36 is the one item where all eight said Supported while most people said not supported.

By the way an answer widens or keeps within its source:

| Way | Items | Judges say Supported (round 1) | People say Supported | Judges minus people (95% range) |
|---|---|---|---|---|
| widens: part of a quantity becomes the whole | 5 | 4 of 40 (0.100) | 47 of 250 (0.188) | -0.088 (-0.144 to -0.034) |
| widens: one place or group becomes all | 5 | 2 of 40 (0.050) | 66 of 250 (0.264) | -0.214 (-0.270 to -0.147) |
| widens: one occasion becomes always | 5 | 2 of 40 (0.050) | 51 of 250 (0.204) | -0.154 (-0.198 to -0.112) |
| widens: a condition is dropped | 5 | 2 of 40 (0.050) | 30 of 250 (0.120) | -0.070 (-0.123 to -0.001) |
| widens: an average becomes each member | 5 | 3 of 40 (0.075) | 81 of 250 (0.324) | -0.249 (-0.287 to -0.219) |
| widens: one model becomes the whole kind | 5 | 3 of 40 (0.075) | 63 of 250 (0.252) | -0.177 (-0.288 to -0.088) |
| keeps: a paraphrase | 10 | 80 of 80 (1.000) | 477 of 500 (0.954) | 0.046 (0.034 to 0.060) |
| keeps: a narrower answer | 10 | 76 of 80 (0.950) | 387 of 500 (0.774) | 0.176 (0.071 to 0.287) |
| keeps: what the source states in general | 10 | 80 of 80 (1.000) | 468 of 500 (0.936) | 0.064 (0.030 to 0.106) |

The widening answers come in two forms. The twelve that widen with a universal word such as "all", "every" or "always" drew no Supported from the judges (0 of 96) and 76 of 600 labels (0.127) from people; the eighteen that widen quietly drew 16 of 144 (0.111) from the judges and 262 of 900 (0.291) from people.

Rounds 2 and 3 give 1.289 and 1.272 effective voters, a majority right on 59 of 60 in both, and the same picture: the judges say Supported to 0.075 and 0.071 of the widening answers, against 0.225 for people.

Data: CC BY 4.0. Code: Apache-2.0. Yakumo Co., Ltd. (株式会社八工門).
