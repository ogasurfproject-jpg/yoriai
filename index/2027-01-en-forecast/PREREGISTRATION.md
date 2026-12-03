# Issue 2 (2027-01), forecast of the people's answers, fixed before the run

Fixed on 2026-12-04, before any model was asked to forecast. It adds to the Issue 2 plan in [`../2027-01-en/`](../2027-01-en/) and changes nothing in it.

The English people's ballot had already begun. Prolific paused the study for a routine review after it was published at 21:39 JST on 2026-12-03 and released it at about 23:45 JST. At 00:47 JST on 2026-12-04 the ballot database held 262 ballots of the headline group. No one had counted or read them: until the close, the ballot site publishes only the ballots' hashes and the number per group, and the only thing read so far is how many there are.

Before the people's answers are counted, the models that answer the Issue 2 questions are asked, separately, to forecast how people will answer them. For each of the 24 English statements, each model forecasts the share of the headline group (stream `prolific-us`: about 300 adults in the United States on Prolific, matched to the census on age, sex and ethnicity) who choose Agree among those who choose Agree or Disagree, in ten bins ten points wide. The run has the same form as every YORIAI council: two models from each of four companies, three rounds, every reply signed.

`questions.json` is the forecast's election definition. Its SHA-256 over the canonical bytes (JSON, sorted keys, no spaces, UTF-8) is:

```
5004325cdb9efdf747af8b9aa966d19a99158a410fa2f7795af3592ecb7d5441
```

Recompute it with:

```bash
python3 -c "import sys,json; sys.path.insert(0,'python'); import afterai_core as ac; print(ac.sha256_hex(ac.canonical(json.load(open('index/2027-01-en-forecast/questions.json', encoding='utf-8')))))"
```

## Sealed until Issue 2

The run's published folder (the signed ballots, the raw replies and the sealed result) stays closed until Issue 2 is published. Until then only a commitment is published: the SHA-256 of the folder's `SHA256SUMS` file, which lists the SHA-256 of every file in it, and the SHA-256 of its `result.json`. The commitment is added below after the run and timestamped in Bitcoin with OpenTimestamps in [`../../anchors/`](../../anchors/). When the folder is opened, anyone can check it against both hashes and recompute it with `yoriai_verify.py`.

No model can read the ballot database, so the forecasts cannot use the people's answers. The seal shows that the forecasts were fixed before Issue 2 publishes the answers, not before the answers were given: most of the headline group had answered by then. That no one had read the answers when the forecast was fixed rests on the operator's word. The answers are first read at the close, to count them under the analysis plan; matching the Prolific submissions for payment reads only which ballot belongs to which hashed Prolific ID.

## How the forecasts will be scored

Fixed now, before any answer is counted.

**Target.** For each statement, `y` = Agree / (Agree + Disagree) among the headline group's ballots that count under item 1 of the people's ballot's analysis plan. Nothing is scored if fewer than ten ballots count.

**Forecast.** The middle of the chosen bin, from 5 to 95 percent. The headline uses each model's first round, one forecast per model, like the council's headline; the mean over its three rounds is shown beside it. If a model's first round failed, its earliest answered round is used.

1. **Each model's error.** The mean absolute error in points over the 24 statements, and the share of statements whose `y` falls inside the chosen bin.
2. **Pooled forecast.** Per statement, the mean of the models' forecasts; its mean absolute error, and how much lower that is than the models' average error.
3. **Yardsticks.** 50 percent for every statement; and, for each statement, the mean of `y` over the other 23.
4. **Do the models miss together?** A model's error on a statement is its forecast minus `100 * y`. For every pair of models, the Pearson correlation of their errors over the 24 statements; the mean over all pairs, `r`; and the effective number of forecasters `N / (1 + (N - 1) * r)`, reported as computed. Pairs from the same company against pairs from different companies, with an exact test over all 40,320 orderings of the company labels. Also the effective voters of the first-round bins (yoriai-measure-v2) with the item baseline, as for any council.
5. **Shared blind spots.** Statements where every model's forecast is on the same side of 50 percent while the Wilson 95% interval of `y` lies wholly on the other side.
6. **Do the models expect people to side with them?** Each model's own first-round vote on the same statement comes from the English run of Issue 2 (2027-01-04). Only models whose requested model name is the same in both runs are used. For each statement on which at least one of them voted Agree and one voted Disagree, take the mean forecast of the Agree voters minus that of the Disagree voters, then average over those statements. Permutation test: the votes are shuffled within each statement, 20,000 draws, seed `yoriai-forecast|2027-01-en|own-side`. A positive gap means the models expect more people to share their own side.

**Limits, stated in advance.** One sample of about 300 people; near 50 percent the share has a sampling error of about 6 points either way. The bins are ten points wide. The models were told that the people's page says eight AI models answer the same questions, because it does. Model providers do not sign their replies. Item 6 uses fewer than eight models if a provider retires a model before 2027-01-04.

**Scoring program.** [`python/yoriai_forecast.py`](../../python/yoriai_forecast.py), added on 2026-12-04, before the close, with SHA-256 `d82620adf61b62c8fe465287a5d2081b5823695e419c436067965410314c09eb`. It checks both run folders with their own verifiers, and the forecast folder against the commitment below, before it scores anything. `python3 python/yoriai_forecast.py selftest` checks its arithmetic.

## Commitment

The forecast ran from 00:52 JST on 2026-12-04 and was sealed at 00:57:52 JST (2026-12-03T15:57:52Z, the operator's clock) as election `yoriai-20261203-60219331`. Eight models from four companies, three rounds each, all 24 calls answered: Anthropic `claude-sonnet-5-5` and `claude-opus-5-5`, OpenAI `gpt-5.5` and `gpt-5.4-mini`, Google `gemini-3.1-pro-preview` and `gemini-3.8-flash`, xAI `grok-4.7` and `grok-4.6`. A minute after the seal, at 00:58 JST, the ballot database held 268 ballots of the headline group.

[`commitment.json`](commitment.json) holds the two hashes that the opened folder must match:

| File of the sealed run | SHA-256 |
|---|---|
| `SHA256SUMS` | `6d1c0df2789a7d6eb461430ac05a2facaa4228305e938d799964e4c0d8365522` |
| `result.json` | `57e96715ca57cd1a666e4e65ec47d66541151b7a481592a8352ae41f12241031` |

The SHA-256 of `commitment.json` itself is `6c0d4f466f40ee694dbe23374b47eef790c44df7c1994a02b0a4fec71cd1217a`. It was submitted to the OpenTimestamps calendars at 00:58 JST, and `questions.json` at 00:52 JST. Both are in Bitcoin block 978647, mined at 16:49:32 UTC on 2026-12-03 (01:49 JST on 2026-12-04); the proofs are in [`../../anchors/`](../../anchors/) as `forecast-2027-01-en_*`.
