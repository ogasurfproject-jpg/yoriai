# YORIAI (寄合)

**How many independent judgements does your AI panel really hold?**

Teams now ask several AI models the same question and trust the answer when they agree. YORIAI measures whether that agreement is worth anything: it turns the votes of any panel (AI models, judges, reviewers) into **effective voters**, the number of independent judgements the panel actually holds, and compares it with what the same voters would score if their choices were unrelated.

Identical voters count as 1. A panel of N voters reaches N only when their vote vectors are orthogonal: with two labels, when every pair agrees on exactly half of the questions both answered. Voters that answer independently usually count less, so read the number against its baselines, not against N.

> **Issue 1 of the AI Independence Index (2026-12):** 8 models from Anthropic, OpenAI, Google and xAI answered the same 24 questions, 3 rounds each, without seeing each other. They held **1.73** independent judgements. Two models from the same company agreed on 93% of the questions they both answered; two from different companies, on 89%.
>
> **Correction (2026-12-01):** we first wrote that, answering on their own, the same voters would hold about 6.18. That was wrong. 6.18 is what they would score if each kept its own mix of answers but answered without regard to the question. If each question keeps its own answers and they are dealt out among the eight models at random, the score is about **1.737** (95% range 1.712 to 1.755). The questions alone explain the 1.73, so Issue 1 does not show that the models depend on each other. The issue page and its `index.json` now carry this item baseline, and `check-live` under [Recompute Issue 1 yourself](#recompute-issue-1-yourself) recomputes it from the signed record.
>
> **Added (2026-12-02):** two checks from the same signed record. Redrawing the 24 questions with replacement (1,000 draws) puts the effective voters between 1.292 and 2.346 (95%), so one issue's number moves a lot with its questions. Dealing the company labels out again over the eight models in all 40,320 ways, a same-company minus other-company agreement as large as the real one (0.932 against 0.885, a gap of 0.046) comes up in 1.9% of the deals (p = 0.019): models of one company do agree with each other more than chance, though not by enough to move the panel's number outside the item baseline.
>
> [yoriai-ai.com/index/2026-12](https://yoriai-ai.com/index/2026-12) · the full signed record is in [`index/2026-12/`](index/2026-12/)

## Use it

**From promptfoo or Inspect AI:** a panel you already run there is measured from the file the run leaves: `python -m yoriai measure results.json --from promptfoo`, or `--from inspect` for an Inspect AI eval log; every model-graded assertion, and every grader of a panel, is a judge ([`integrations/`](integrations/), [`CONVERT.md`](CONVERT.md)). From 0.16.4, `--from deepeval` reads a DeepEval test run the same way: each metric and classifier that names its model is a judge. From 0.16.18, `--from otel` reads any program that records its evaluations with OpenTelemetry, as the standard event `gen_ai.evaluation.result` ([`integrations/otel/`](integrations/otel/)). To measure your judges against 50 people, run them on the 60 answers of grounding 60 with the config and task in [`integrations/grounding-60/`](integrations/grounding-60/).

**In a browser:** paste your judges' labels at [yoriai-ai.com/try](https://yoriai-ai.com/try), from a spreadsheet, as CSV or as JSON. The page computes the numbers in your browser with the file the service runs, served at [yoriai-ai.com/js/measure.js](https://yoriai-ai.com/js/measure.js), byte for byte [`js/measure.js`](js/measure.js) of this repository. Nothing is sent unless you ask for a receipt.

**As a council of your own:** `npx yoriai council question.json` puts your question to four open judges from four makers on your computer. The record it writes is the same file, byte for byte, wherever the same question is asked, so whoever a decision is about can count the votes again, without believing the person who asked ([`COUNCIL.md`](COUNCIL.md)). Without a computer that holds the models, [open an issue with the form "Ask the council"](https://github.com/ogasurfproject-jpg/yoriai/issues/new?template=council.yml), and GitHub's machines ask them. The first one is in [`records/council-1/`](records/council-1/): twelve disputes, seven decided, six of them rightly. Of sixty harder items, whether an answer keeps to a rule, it decided 39, and 28 of them rightly: a council can be counted again by anybody, and it can still be wrong. `--judges larger` asks four larger open models, and their record, too, is the same file on every kind of machine it was tried on. In a GitHub workflow, [`council/`](council/) does it in one step, and the other side of a pull request can count again. Two sides can also agree beforehand how a dispute between them would be decided, and each work out the ruling alone: `npx yoriai clause`, from version 0.16.25 on ([`CLAUSE.md`](CLAUSE.md)). [`integrations/erc-8183/`](integrations/erc-8183/) puts such a ruling into the evaluator's seat of an ERC-8183 job between agents, as a working example.

**MCP** (any MCP client, Streamable HTTP, no key):

```
https://yoriai-ai.com/mcp
```

Eleven tools, all read-only but `measure_with_receipt`:

- `measure_effective_voters`: one panel. The same numbers as `POST /measure` below.
- `measure_with_receipt`: the same measurement, also written to YORIAI's public measurement log, with a signed receipt (below). With `publish: true` the answer is also published, with a badge for a README (below).
- `compare_panels`: two to five panels side by side, for example the same questions put to two sets of AI judges, or one set before and after a change of prompt. `panels` maps each panel's name to the arguments of `measure_effective_voters`. Each panel gets its own baselines and its position against its item baseline (below, within or above).
- `select_panel`: which judges to keep. With the correct answers to some questions, every sub-panel of up to 12 judges is scored; the answer gives the best sub-panel of every size, what removing each judge changes, and a held-out check ([below](#which-judges-to-keep)).
- `get_ai_independence_index`: the published monthly index, with the links to its signed record and the command that checks it. Leave out `issue` for the latest one.
- `verify_index_record`: rechecks a published issue against its signed record on YORIAI's server: the SHA-256 of every file, every Ed25519 signature, each ballot against the hash of the model's raw reply, and the effective voters, mean agreement and baselines recomputed from the signed ballots. It shows the record is consistent with itself and with the published numbers, not that the server is honest; for that, run the Python command it returns on your own machine.
- `verify_receipt`: checks a receipt of `measure_with_receipt` against the measurement log on YORIAI's server: its signatures, the entry's hash, the proof that the entry is in the receipt's head, that the log still holds the entry and has only grown since (a consistency proof), and, given what was sent and the answer, both commitments and the answer computed again. It gives the log's signed head now, to keep. It shows the log it serves agrees with the receipt, not that the server is honest; `python/yoriai_log.py verify` checks the same on your own machine and completes the Bitcoin anchor.
- `read_measurement_log`: reads the measurement log itself: its signed head now, one entry with the Merkle proof that it is in a signed head, a consistency proof between two sizes, and the published answers. Entries hold only salted commitments, never the votes or the numbers. The proofs are the ones `python/yoriai_log.py` checks against the pinned key.
- `write_clause`: a clause (`yoriai-clause-v1`, [`CLAUSE.md`](CLAUSE.md)): two sides agree beforehand which question decides a dispute between them, what follows from each answer, what happens when there is no decision, and which pinned open models judge it. Gives the text of `clause.json` and its fingerprint, the same bytes as `npx yoriai clause` and the clause page make.
- `write_dispute`: from the clause and what each side says, the one question the council is asked, the same bytes as `npx yoriai clause question`, so that either side can ask the judges alone and both get the same record.
- `check_ruling`: whether a ruling follows from a record of that question, as `npx yoriai clause ruling` works it out. None of the three asks a judge; [`integrations/mcp-clause/`](integrations/mcp-clause/) shows two agents using them.

Official MCP registry name: `com.yoriai-ai/yoriai`. Glama lists it as a connector, where its tools and their quality score can be browsed and tried:

[![YORIAI MCP connector](https://glama.ai/mcp/connectors/com.yoriai-ai/yoriai/badges/score.svg)](https://glama.ai/mcp/connectors/com.yoriai-ai/yoriai)

**HTTP**:

```bash
curl -s https://yoriai-ai.com/measure -H 'content-type: application/json' -d '{
  "votes": {
    "model-a": {"q1": "yes", "q2": "no",  "q3": "yes"},
    "model-b": {"q1": "yes", "q2": "no",  "q3": "yes"},
    "model-c": {"q1": "no",  "q2": "yes", "q3": "no"}
  }
}'
```

**Offline**, Python 3.9+ standard library only:

```bash
python3 python/yoriai_measure.py votes.json
```

**JavaScript** (Node 18+, browsers, Workers, no dependencies):

```js
import { measure } from "./js/measure.js";
measure({ votes: { a: { q1: "yes", q2: "no" }, b: { q1: "yes", q2: "no" }, c: { q1: "no", q2: "no" } } });
```

**Packages** ([PyPI](https://pypi.org/project/yoriai/) and [npm](https://www.npmjs.com/package/yoriai)), the files of this repository byte for byte, with a thin interface:

```bash
pip install yoriai     # Python 3.9+, standard library only
npm install yoriai     # Node 20+, no dependencies
yoriai provenance      # or: npx yoriai provenance ; the commit the files come from, every SHA-256 checked
```

How they are built and released: [`packages/`](packages/).

**In CI** (GitHub Actions), with one judgement per row (`voter,question,label`, CSV or JSON Lines) or the JSON above:

```yaml
- uses: ogasurfproject-jpg/yoriai@v0.16.6
  with:
    votes: judgements.csv
    gold: gold.csv                  # optional, question,label
    min-effective-voters: "2.0"     # fail the job below this
```

The step runs the reference implementation in this repository, writes the answer to `yoriai-answer.json` and a table to the job summary, and sets the outputs `effective-voters`, `kish-effective-voters` and `majority-accuracy`. With `receipt: "true"` it also records the measurement in the public log and checks the receipt ([`action.yml`](action.yml)). It is listed on the GitHub Marketplace as [YORIAI effective judges](https://github.com/marketplace/actions/yoriai-effective-judges).

**Every month.** A panel drifts: a model is replaced, a prompt changes, a provider updates its weights. The same step can measure the panel on a schedule, put the answer beside last month's, fail when the number of independent judges falls by more than you allow, and keep a badge in your README that points to a publication anyone can check:

```yaml
# .github/workflows/yoriai-monthly.yml
name: YORIAI monthly
on:
  schedule:
    - cron: "17 3 1 * *"              # 03:17 UTC on the first of every month
  workflow_dispatch:
permissions:
  contents: write
jobs:
  panel:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - id: yoriai
        uses: ogasurfproject-jpg/yoriai@v0.16.6
        with:
          votes: evals/judgements.csv   # this month's labels: voter,question,label
          gold: evals/gold.csv          # optional
          previous: yoriai/latest.json  # last month's answer, kept in the repository
          out: yoriai/latest.json
          max-drop: "0.25"              # fail when effective judges fall by more than this
          publish: "true"               # optional: publish the answer with a badge
          readme: README.md             # the badge goes between <!-- yoriai-badge --> and <!-- /yoriai-badge -->
      - if: always()
        run: |
          if [ -f yoriai/latest.json ]; then cp yoriai/latest.json "yoriai/$(date -u +%Y-%m).json"; fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -A yoriai README.md
          git commit -m "YORIAI: ${{ steps.yoriai.outputs.effective-voters }} of ${{ steps.yoriai.outputs.voters }} effective judges" || true
          git push
```

The job summary shows both months side by side: effective judges, where they stand against the item baseline, and with gold, the majority's accuracy, Kish's number and the questions all judges got wrong. The outputs `change` and `previous-effective-voters` carry the comparison; `published-page` and `badge-markdown` the publication. Without `publish` (and `receipt`) everything runs on the runner and the judgements go nowhere; the comparison and the guard work the same. With `publish`, the judgements go to yoriai-ai.com and the answer, never the judgements, is published; the receipt's salt becomes public with it, so a small table of judgements could be found by trying every table ([LOG.md](LOG.md), section 9). `python -m yoriai compare BEFORE.json AFTER.json` prints the same comparison anywhere.

Nothing is stored unless you ask for a receipt. Every request is computed and forgotten.

**With known answers.** Add `"gold": {"q1": "yes", ...}` and the same call also returns each voter's accuracy, the majority's accuracy, and the Kish effective number of voters from correlated errors, the estimate used in [Kohli 2026](https://arxiv.org/abs/2605.29800). The label-free numbers do not change. One number tells you how much the panel moves together; the other, how much it is wrong together.

It also returns `joint_errors`: on how many questions every voter was wrong, and how many voter pairs the error correlation could actually use. Where the voters are wrong on nearly every question, a voter that is always wrong drops out of the correlation, and the Kish number can even come out above the number of voters; `all_wrong` shows that case plainly. To find a blind spot of this kind, measure each category of question as its own panel with `compare_panels` ([spec, section 6b](SPEC.md#6b-joint-errors-with-gold)).

**Against people.** A high error correlation can mean judges that copy each other, or only questions that are hard for everyone; the judges' votes alone cannot tell which. Add `"reference": {"q1": {"yes": 61, "no": 39}, ...}`, how many people gave each answer, and the call also returns `reference`: how many independent persons drawn from those people the panel is worth (`people_equivalent`), and with `gold`, how much of the panel's shared error the difficulty of each question for people explains (`beyond_difficulty`: each judge's errors are shuffled among questions about as hard for people) and whether people also give the panel's wrong answers (`human_support`). On ChaosNLI the eight judges are worth about 2.5 persons, and the difficulty for people explains a mean error correlation of about 0.02 of the observed 0.498 ([spec, section 6c](SPEC.md#6c-against-people-optional-reference)).

**With a receipt.** Add `"receipt": true` (or call `measure_with_receipt`) when a measurement will be cited, audited or compared later. The numbers are the same; the answer also carries a receipt signed by YORIAI's measurement log: the log entry, its position, the proof that the entry is in a signed head of the log (a Merkle tree as in Certificate Transparency, RFC 9162), and that head's anchor in Bitcoin (OpenTimestamps). The log keeps only salted SHA-256 commitments to your request and to the answer, the method, the version and the time: never the votes or the numbers, and the salt is only in your receipt. Keep the answer and what you sent, and anyone can check, without trusting YORIAI: that this exact measurement was made by YORIAI; that the answer is the right one for the request, to the last digit (it is computed again with the reference implementation); that it was made after one Bitcoin block and before another; and that the log has only grown since:

```bash
python3 python/yoriai_log.py verify answer.json --request request.json --live https://yoriai-ai.com   # RECEIPT_VERIFIED
```

The log is at [yoriai-ai.com/log](https://yoriai-ai.com/log), its key is pinned in [`log/key.json`](log/key.json), and [`LOG.md`](LOG.md) specifies it (`yoriai-log-v1`). From version 0.25.0 of the service, the log also asks witnesses of the witness network (staging) to cosign its checkpoints, and since 2026-12-20 six of them do; it cannot show different people different logs without a witness breaking its own rule; `verify --live` then also says whether the receipt is witnessed, by which witnesses and how many, and `--save-witnessed` keeps that proof with the receipt ([`LOG.md`](LOG.md), section 11; the witnesses are pinned in [`log/witnesses.json`](log/witnesses.json)). Its first entry is the receipt in [`log/first-receipt/`](log/first-receipt/), taken by the deploy's own check on 2026-12-04; the command above, with `log/first-receipt/answer.json` and `log/first-receipt/request.json`, checks it against the live log. That entry has no anchor of its own, since anchors came with 0.15.0; the first anchored head that holds it is the head of size 2, from entry 1 in [`log/first-anchor/`](log/first-anchor/). Entry 1 names Bitcoin block 978731 (2026-12-04 08:03 UTC) and its head is in block 978741 (10:53 UTC), so both entries existed by then; `log/first-anchor/proof.ots` is the completed proof.

**With witness records.** Add `"witnesses": {"<voter>": [<record>, ...]}`, the records of the calls that gave the votes ([`WITNESS.md`](WITNESS.md)), and the answer also says, voter by voter, whether every record is a reply its provider sent, signed by a pinned attestor, and whether every vote is the one in that signed reply (`witness`). With a receipt, the records and that report are committed too. The receipt in [`log/witness-receipt/`](log/witness-receipt/) is the first: the four votes of a witnessed council of Anthropic, OpenAI, Google and xAI models, all four witnessed.

**A badge for your README.** Add `"publish": true` (or call `measure_with_receipt` with `publish: true`, or later POST the answer you kept, its receipt included, to `https://yoriai-ai.com/log/publish`), and the answer, never the votes, is published at `https://yoriai-ai.com/log/published/<index>` with a badge:

[![YORIAI: 1.092 of 8 effective voters](https://yoriai-ai.com/badge/3.svg)](https://yoriai-ai.com/log/published/3)

This one is round 1 of [grounding 60](#grounding-60-with-people): eight models from four companies hold 1.092 voters' worth of independent judgement. Anyone can check a publication against the log, without trusting YORIAI:

```bash
python3 python/yoriai_log.py published 3 --live https://yoriai-ai.com      # PUBLICATION_VERIFIED
```

A publication shows that YORIAI made this answer, at that position in the log, within the time Bitcoin bounds. It does not show that the answer is right for any votes you can see; whoever holds the receipt can show that with the votes. For this one the votes are public, and [`log/badge-example/`](log/badge-example/) holds the request and the answer with its receipt, so `verify` computes the answer again. Since version 0.23.0 of the service, a publication shows only a second salt drawn for publishing, so the votes stay as hidden as they were; publishing an entry made before it shows the receipt's salt, and with the counts in the answer the vote table could often be found by trying the few tables they allow. A publication cannot be undone ([`LOG.md`](LOG.md), section 9).

**From a table of labels.** Judge outputs usually arrive one row per judgement. Fold the rows into `votes` (from the repository root):

```python
import sys; sys.path.insert(0, "python")
from yoriai_measure import measure

rows = [("judge-a", "i1", "yes"), ("judge-a", "i2", "no"), ("judge-a", "i3", "yes"),
        ("judge-b", "i1", "yes"), ("judge-b", "i2", "no"), ("judge-b", "i3", "no"),
        ("judge-c", "i1", "no"),  ("judge-c", "i2", "no")]
votes = {}
for judge, item, label in rows:
    votes.setdefault(judge, {})[item] = label
print(measure({"votes": votes})["reading"])
```

With pandas, loop over `df[["judge", "item", "label"]].itertuples(index=False)` instead. A judge with no row for an item counts as an abstention on that item.

## Which model answered

Model providers do not sign their replies, so a council record alone cannot prove which model produced a reply. YORIAI now asks through an attestor that sits inside the TLS connection to the provider ([`WITNESS.md`](WITNESS.md), `yoriai-witness-v1`). The attestor relays the encrypted bytes and keeps its own copy, checks the provider's certificate, and signs the request (the API key stays hidden from it) and the whole response body, in which the provider names the model that answered. Anyone can then check a reply against the provider's own TLS answer, without trusting YORIAI:

```bash
python3 python/yoriai_witness.py check witness/first-run/witness_anthropic.json --request witness/first-run/request_anthropic.json
# WITNESS_VERIFIED anthropic said model claude-haiku-5-5 (reply msg_011ChgSAVuvqUEHBTczFBnjm)
```

The first three records, from Anthropic, OpenAI and xAI on 2026-12-04, are in [`witness/first-run/`](witness/first-run/). They were signed by Reclaim Protocol's public attestor, whose address is pinned in [`witness/attestors.json`](witness/attestors.json), and Reclaim's own code agrees on every signature. What remains to be trusted is that the attestor does not side with YORIAI, and the provider's own word for which model it ran; section 8 of WITNESS.md lists everything a witness rests on. An attestor run in Google Confidential Space can replace the first of these with trust in an image anyone can rebuild, in the hardware it runs on and in Google: a record may carry the token Google signs for it, naming the key it signs with, and the checkers accept that key when the token places it in an image the attestors file lists (WITNESS.md, section 13). On Intel TDX an entry can also name Intel Trust Authority's root; a record then needs Intel's token about the same boot as well, so Google alone cannot vouch for a key. One is listed since 2026-12-08: YORIAI's own attestor on Intel TDX, whose image is rebuilt bit for bit from a public commit; the record its entry was made from is in [`witness/first-run-enclave/`](witness/first-run-enclave/). The measurement service checks such records from version 0.24.0. A council can be run with every call witnessed; its signed record then says so, and `python/yoriai_verify.py` checks every counted reply against its witness (WITNESS.md, section 9). The first, with one model each from Anthropic, OpenAI, Google and xAI, is in [`records/witnessed-council-20261204/`](records/witnessed-council-20261204/).

The time of a witnessed call no longer rests on the caller's clock. Each record now names the newest Bitcoin block when it was made, inside the context the attestor signs, so it was signed after that block; in a witnessed council every ballot names the SHA-256 of the records it counts, so a Bitcoin timestamp of the signed result bounds them from above (WITNESS.md, section 11). Issue 2 runs this way. The measurement service takes the records with the votes, as `witnesses`, and reports for each voter whether every record holds and every vote is the one in a signed reply; with a receipt, that report is committed in the log and computed again by `python/yoriai_log.py` (WITNESS.md, section 10).

## A run whose measurer chose neither the questions nor the answers

A benchmark asks its reader to trust the person who ran it: that the questions were not picked after a look at the answers, that no run was repeated until it came out well, that the answers were not edited. On 2026-12-23 YORIAI published a run in which each of those can be checked instead ([`records/enclave-fetch-h981144-20261223_133544/`](records/enclave-fetch-h981144-20261223_133544/)).

- **The questions.** The plan, which names the SHA-256 of a set of 60 questions, was put in a public log, and six outside witnesses cosigned it 7 hours 44 minutes before a Bitcoin block was mined. The hash of that block, which nobody could know in advance, selected the 20 questions to ask.
- **The calls.** A program in Google Confidential Space called Anthropic, OpenAI, Google and xAI itself. It signed all 164 calls into one chain, with every byte the providers sent back, and its image can be rebuilt byte for byte from this repository.
- **The runs.** The start of each run was in the log, cosigned, before its first call. A run that is stopped, repeated or left out shows there.

All 164 calls were answered, and all 8 bundles check as `WHOLE_RUN_VERIFIED`. Checking one needs no network, no account and no API key:

```bash
python3 python/yoriai_enclave_fetch.py check records/enclave-fetch-h981144-20261223_133544/publish/bundle_openai.json records/enclave-fetch-h981144-20261223_133544/publish/check_policy.json
# the last line: WHOLE_RUN_VERIFIED
```

Or open one file. [`offline/enclave-h981144.html`](offline/enclave-h981144.html), also at [offline.yoriai-ai.com](https://offline.yoriai-ai.com), is a page of less than 1 MB that holds all 8 bundles, byte for byte, and the JavaScript checker of this repository. Save it, go offline and press the button: it draws the 20 questions from the block's hash, checks all 8 bundles with the cosignatures of all six witnesses, reads the 160 votes out of the providers' bytes and measures them. Then it lets you try to cheat: change an answer, leave out a call, swap a question or change one random character, and sign everything again with a key of your own if you like, and see which checks notice ([`offline/README.md`](offline/README.md)).

The policy there asks for the cosignatures of 3 of the 6 pinned witnesses. The bundles carry all six: set `min_cosigners` to 6 and every one still passes. More than half is what rules out two versions of the log shown to different witnesses ([`ENCLAVE_FETCH.md`](ENCLAVE_FETCH.md), section 8).

**What the eight models answered.** They held 1.096 voters' worth of independent judgement. These 20 questions were easy for them: seven of the eight were right on all 19 that have a people's label, and judges who are all right agree. Dealing each question's answers out among the models at random gives 1.102, so nearly all of the number comes from the questions. It says that eight judges added almost nothing to one here; it does not say that they copy each other. All 160 votes are the same as those the same models gave in the three rounds of grounding 60, asked by another route.

**It took three series.** [The first](records/enclave-fetch-h980799-20261219_20261220/) is published with its hole: one OpenAI run never ended, so OpenAI has no result there and was not asked again. By the rules fixed before it, a complete series then had to come between before another could count. That is [the second](records/enclave-fetch-h980948-20261221_103018/), and it is not counted. The third is the one above.

**What still has to be trusted.** Google, whose token says which image ran; no Intel evidence came with this boot. The providers, for which model really answered. And the 20 questions come from one public set, so the numbers are about this run, not about AI models in general.

## Two judges whose model can be checked

In the run above, which model really answered is still the providers' word: nobody outside can see the weights of Claude, GPT, Gemini or Grok. For a model whose weights are published it does not have to be. On 2026-12-24 Ministral 3 8B and Qwen3 8B answered the 60 questions of grounding 60 inside a program in Google Confidential Space ([`records/attested-judge-1/`](records/attested-judge-1/)). The program fetched each file from its publisher, checked its SHA-256, and signed every answer; Google's token names the image, and the questions, the plan and the settings are inside that image.

Each model ran twice, on two machines. Each gave the same 60 texts on its two machines, character for character. Sent again on GitHub's machines, with no enclave, the same requests gave the same 60 texts with the image's own program, on an Intel and on an AMD CPU. A build of the same source for other vector instructions gave 42 and 50 of the 60, with one vote changed.

Next to the people of grounding 60, on the 59 questions where their choice was not a tie, Ministral agreed on 49 and Qwen3 on 45; the eight models of that set's council agreed on 53 to 58. With the two added, the council's effective voters go from 1.092 to 1.307. The number counts disagreement, and these two differ from the people more often than any of the eight does.

```bash
python3 records/attested-judge-1/compute.py --check
# checks the four bundles and computes every number again; the last line: JUDGE_RESULTS_VERIFIED
```

### A whole council of them

On 2026-12-24 and 25 eight open-weights models from eight makers (Mistral AI, Alibaba, Google, IBM, Microsoft, Ai2, Shanghai AI Laboratory and TII) answered all 180 questions of the three sets the same way ([`records/attested-judge-2/`](records/attested-judge-2/)): 1,440 signed answers, and each can be asked for again by anyone who downloads the same file.

| | eight closed models, four companies | eight open models, eight makers |
|---|---|---|
| effective voters: grounding, following, scope | 1.092, 1.112, 1.272 | 2.355, 4.258, 1.957 |
| their majority is right on | 97%, 100%, 98% | 76%, 65%, 67% |

More makers gave more independent votes, and much of that independence is mistakes of their own. The open models are also far smaller, so this compares two councils, not open and closed models as such. One of them came close to the closed ones alone: Gemma 4 12B was right on 170 of the 179 questions.

### Answers any computer can repeat

Those 1,440 answers can be asked for again, but only with our program on a processor that can run it. On 2026-12-25 and 26 four small open-weights models (Ministral 3 3B, Granite 4.2 3B, Qwen3 4B and Gemma 4 E2B) answered the same 180 questions in the enclave with an engine built to give the same bits on any computer ([`portable/`](portable/), [`records/attested-judge-3/`](records/attested-judge-3/)). GitHub's machines then asked all 720 again under Linux, once on x86-64 (Intel or AMD) and once on ARM, and 48 of them under Windows too. All 1,488 replays gave the signed text, the signed tokens and the same bits in every number the words were chosen from.

Your own computer can ask one again too. [replay.yoriai-ai.com](https://replay.yoriai-ai.com) does it inside the browser: pick a signed answer, press the button, and the page fetches the model from its maker, hashes it and compares ([`replay/README.md`](replay/README.md)). From the command line, with Node.js 20 or later (24 for Gemma 4 E2B), it is one line; it checks the signed records, fetches the model once and asks again:

```bash
npx yoriai replay ministral F20
```

That takes a computer and gigabytes. One of these answers is also cut into 13,153 pieces, small enough for a phone's browser: the numbers between the steps of its calculation are written down, and [pieces.yoriai-ai.com](https://pieces.yoriai-ai.com) hands out one piece at a time to be done again and compared, bit for bit ([`pieces/README.md`](pieces/README.md)). A false number anywhere makes at least one piece fail, and that one piece is enough to show it to everybody. Four other machines (Linux on x86-64 and on ARM, macOS and Windows) have written the pieces again from the model's file and done all 13,153, with the same bits every time ([`records/pieces-1/`](records/pieces-1/)). From the command line, without the model:

```bash
npx yoriai pieces
```

That was one answer. All 240 answers behind the number of the next section are cut the same way, 3,519,349 pieces, and four kinds of machine did every one of them again on 29 December 2026, with the same bits ([`records/pieces-2/`](records/pieces-2/)). The numbers between the steps, 286 GB, lie in public files ([`yoriai-numbers`](https://github.com/ogasurfproject-jpg/yoriai-numbers)), so your device can draw a piece from any of the answers, on [pieces.yoriai-ai.com/all](https://pieces.yoriai-ai.com/all) or with `npx yoriai pieces 10 --any`.

What people have done is marked on a map everybody sees. A mark carries a result that nobody has without doing the work of a piece, so anybody can do a stranger's mark again and see whether the work was done. Pieces that people outside our company have done on their own devices and told us about: 3 so far ([`VERIFIED.md`](VERIFIED.md#pieces-done-on-other-peoples-devices)).

This is about whether an answer is the model's, not whether it is right. As a council these four are weak: they held 1.626, 2.067 and 1.951 voters' worth of independent judgement, and their majority was right on 59%, 53% and 57% of the questions.

For which program ran, none of these four judges rests on Google's word alone any more. On 2026-12-28 one image ran twice with Ministral, one boot vouched for by Google's service and one by Intel's ([`records/attested-judge-4/`](records/attested-judge-4/)), and then the other three ran under Intel's word too ([`records/attested-judge-5/`](records/attested-judge-5/)). All 720 answers are the ones given under Google's word, in every bit. Those two services look at the same kind of machine: a processor of Intel's in a data center of Google's. On 29 December all four ran a third time without either, in confidential containers of Microsoft Azure whose AMD processors sign the report themselves, and gave the same 720 answers, in every bit ([`records/attested-judge-6/`](records/attested-judge-6/)). For the larger models of the section above Google still has to be trusted, for its token. For all of them the hardware has to be, and the publisher, for what went into the file. How the records are made: [`ATTESTED_JUDGE.md`](ATTESTED_JUDGE.md).

### One number, followed to the bits

The parts above can also be followed as one line, from a published number down to single steps of a calculation. 2.067 is what those four judges hold on following 60. One command computes it from their 240 votes, checks that the public log committed to exactly these votes and this number, follows the log's head into a Bitcoin block, reads every vote again from the answers the enclaves signed, compares all of them with the answers the same judges gave in machines that Intel vouches for instead of Google, and in Microsoft's cloud on AMD's processors, does random pieces of any of those answers again, and does again the marks that people outside our company left:

```bash
npx yoriai chain
```

It fetches about 60 MB and no model. It ends with `CHAIN_WHOLE`, or names the link that does not hold. What a whole chain does not show is listed beside it ([`records/chain-1/`](records/chain-1/)): you draw a few pieces, not all of them, and every kind of locked machine rests on the maker of its processor.

## Recompute Issue 1 yourself

Two files, Python 3, no network after the download:

```bash
cd index/2026-12
python3 ../../python/yoriai_index.py verify bundle.json index.json
```

It checks every signature, re-reads every vote from the raw model replies, recomputes every number, and compares the result with the published index. It ends with `INDEX_VERIFIED`. The same command runs against the live site:

```bash
python3 python/yoriai_index.py check-live https://yoriai-ai.com/index/2026-12
```

The item baseline of the correction is not part of the sealed record. The issue computes it from the record's majority votes with the seed text `yoriai-index-v2|<election id>` (section 5a of [`SPEC.md`](SPEC.md)), so both commands above recompute it. On 2026-12-02 the issue was rebuilt from the same signed record to add it: in the bundle only `yoriai_index.py` changed, and the index gained `item_baseline`, `reading` and `abstain_rate`. Later that day it was rebuilt once more (`yoriai-index-v3`, section 9a of [`SPEC.md`](SPEC.md)) to add `question_bootstrap` and `company_test`, again with only `yoriai_index.py` changed in the bundle. The bundle keeps the code that built the issue; `python/yoriai_index.py` is the current tool, which also counts a missing majority vote as no answer (Issue 1 has none) and recomputes the same Issue 1.

## Side by side with Kohli 2026, on ChaosNLI

Kohli, *Nine Judges, Two Effective Votes* ([arXiv:2605.29800](https://arxiv.org/abs/2605.29800)), found that 9 frontier judges held about 2 independent votes on ChaosNLI-MNLI, from their correlated errors against human labels. We put 60 ChaosNLI-MNLI pairs to 8 judges from 4 companies following that protocol as closely as the providers allow (English, the three standard labels, no abstain option, one pair per call; default temperature, three rounds) and computed both numbers from the same signed ballots:

| Round 1 | This record (8 judges, 4 companies, 60 pairs) | Kohli (9 judges, 7 families, 1,000 pairs) |
|---|---|---|
| Mean error phi | 0.498 (95% 0.392 to 0.602) | 0.391 |
| Kish effective voters at nine judges | 1.804 (95% 1.547 to 2.177) | 2.18 |
| Label-free effective voters | 2.095 of 8 | |

The panel is wrong together at least as much as the paper's. Without the labels, YORIAI's number is also below what the pairs alone explain (2.112 to 2.141). The majority of the eight was right on 58.3% of the pairs with 4-4 ties counted as wrong, and on at most 65.0% if a tie that includes the right answer counts as right, below the best single judge (68.3%) either way. Eight people drawn from each pair's 100 human labels would hold about 4.2 label-free and 5.5 Kish effective voters. Split by the people's answer, the blind spot shows: on the 29 pairs that most people called entailment, the judges' majority was right on 11, and all eight judges were wrong together on 5, where eight people would be on about 0.02 (`records/compare-chaosnli-mnli-60-std/by_category.py`). Against the 100 people of each pair, the eight judges are worth about 2.5 independent persons, and the difficulty of a pair for people explains almost none of their shared error: shuffling each judge's errors among pairs about as hard for people gives a mean error correlation near 0.02, never 0.498, and about 0.03 pairs with all eight wrong, not 7. Their wrong answers are mostly ones a minority of people also gave, so the blind spot is a shared minority reading, not hard pairs (`records/compare-chaosnli-mnli-60-std/with_people.py`). Results, limits and the data license (CC BY-NC 4.0) are in [`records/compare-chaosnli-mnli-60-std/`](records/compare-chaosnli-mnli-60-std/), and one command recomputes all of it from the signed record:

```bash
python3 python/yoriai_compare.py check --out records/compare-chaosnli-mnli-60-std     # COMPARE_VERIFIED
```

## A joint replication with REMORA

REMORA (Stian Skogbrott, Luftfiber AS) published a preregistered round of 1,231 BoolQ and TruthfulQA items answered by three models, along with its negative results. YORIAI committed an analysis plan before downloading the data for the measurement, then measured it with that plan. On the 965 items all three models answered, they hold 1.221 voters' worth of independent judgement, and all three are wrong on the same 54 items, where errors independent at each model's own rate would give about 1.1. Every difference from REMORA's stored analysis is listed with its reason; all of them come from how a missing answer is counted. The data's author saw the results before they were published. Plan, script, results, the order of events and one command that recounts it all in GitHub Actions: [`replications/remora-sap-v3/`](replications/remora-sap-v3/). The data's author then asked for more, and addendum 1 ran REMORA's own code on the same data in GitHub Actions. Over all 1,231 items, with a missing answer counted as not correct, the best single model (0.871) is right more often than the majority (0.838), and the correlation SAP v3 built but never fed (`rho_bar`) would have averaged at most 0.794 instead of 0.0: [`replications/remora-sap-v3/addendum-1/`](replications/remora-sap-v3/addendum-1/README.md).

## Grounding 60, with people

[`datasets/grounding-60-en/`](datasets/grounding-60-en/) is YORIAI's own set of 60 source and answer pairs (CC BY 4.0): is the answer supported by the source, not supported, or contradicted? The questions, the protocol and every number were fixed before anyone was asked, the authors' intended labels were sealed, and the AI run and the seal were timestamped in Bitcoin before the people's judging page opened. Eight models from four providers answered every item three times, every call witnessed; 50 people on Prolific judged every item, and the label most of them chose is the gold.

In round 1 the eight hold 1.092 voters' worth of independent judgement, about as much as 1.191 persons drawn from the 50 (eight such persons would hold 2.296). Against the people's gold the best model is right on 0.983 of 59 items and the majority on 0.966, a tie counted as wrong. Their errors go together more than how hard each item was for people explains: an error correlation of 0.699, where the difficulty explains 0.588 to 0.643. Twelve of the 17 wrong answers are on items that widen the source's scope, where the people and the authors also part. `python3 datasets/grounding-60-en/compute.py --check` recomputes every number from the signed record.

The second set, [`datasets/following-60-en/`](datasets/following-60-en/), asks whether a response keeps the one rule it was given (no commas, an exact number of sentences, no capital letters, a word limit and six more kinds). Here no one decides the gold: a short program checks each rule, and it was sealed until the people's judgements were in. The questions, the protocol and every number were fixed in its [PREREGISTRATION.md](datasets/following-60-en/PREREGISTRATION.md) before any model or person was asked.

On this set the judges are almost never wrong. In round 1 seven of the eight are right on all 60 items and the eighth, gpt-5.4-mini, on 52; the majority is right on all 60, and so is the majority of the 50 people, each of whom is right on 0.897 of the items on average. The eight hold 1.112 voters' worth of independent judgement, about as much as 1.290 persons drawn from the 50 (eight such persons would hold 1.951). With no item wrong for two models, their error correlation cannot be computed here. `python3 datasets/following-60-en/compute.py --check` recomputes every number from the signed record and the sealed program.

The third set, [`datasets/scope-60-en/`](datasets/scope-60-en/), follows up the twelve wrong answers of grounding 60: thirty answers that widen what their source says (part of a set becomes the whole set, one occasion becomes always, a condition is dropped, an average becomes each member, and two more ways) beside thirty that keep within it, with the instructions and two of the labels of grounding 60. It measures how often the judges and the people accept each side, and on which side they part. The questions, the protocol and every number are fixed in its [PREREGISTRATION.md](datasets/scope-60-en/PREREGISTRATION.md), and the authors' intended labels are sealed, before any model or person is asked. 50 people judged it on 2026-12-09, and the seal is open (they were counted twice, because one ballot arrived after the first count; the numbers here are from the second): on these sixty items the judges call a widening answer supported less often than people do (16 of 240 answers, 0.067, against 0.225 of the people's labels), and they part from people on the other side, saying supported more often than people to answers that keep within the source (0.983 against 0.888). The eight hold 1.272 voters' worth of independent judgement against 2.740 for eight people, and their mistakes coincide beyond what item difficulty explains (0.545 against 0.160 to 0.346). The numbers are in its [README](datasets/scope-60-en/README.md).

How the three sets will be read together is fixed in [`datasets/people-sets/PREREGISTRATION.md`](datasets/people-sets/PREREGISTRATION.md) before the people of the second and third sets are counted: the pattern is said to hold only if, in every set, the eight judges hold fewer independent judgements than eight people from the same pool and their mistakes coincide beyond what item difficulty explains. All three are now counted: the first condition held in 3 of the measurable sets and the second in 2, since it cannot be measured in following 60, where no two models were wrong on the same item ([`datasets/people-sets/`](datasets/people-sets/README.md)). A panel of one judge chosen on two of the sets was right as often as the whole eight on the third, in each of the three ways to hold one out.

## Which judges to keep

With the correct answers to some questions, [`SELECT.md`](SELECT.md) (`yoriai-select-v1`) scores every sub-panel of up to 12 judges: how many questions its majority gets right, on how many all of its judges are wrong together, and the Kish number of their correlated errors. It lists the best sub-panel of every size and how many tie with it, what removing each judge changes, and a held-out check: a sub-panel chosen on half of the questions, counted on the other half. A smaller panel that loses accuracy there is one that only looked good on the questions that chose it.

```bash
python3 python/yoriai_select.py votes.json     # votes.json = {"votes": {...}, "gold": {...}}
```

On round 1 of grounding 60, chosen on either half, the best single model is right on the other half as often as the whole panel of eight (58 of 59 against 57): the eight add nothing on these questions, which is what 1.09 effective voters said. This was found after the fact and is not a preregistered number of the dataset. The same computation answers `POST https://yoriai-ai.com/select` and the MCP tool `select_panel`.

## Implement it

[`SPEC.md`](SPEC.md) fixes the computation (`yoriai-measure-v2`) so every language gets the same digits: left-to-right sums, a SHA-256 counter-mode random stream for the two baselines, and exact three-decimal formatting. [`vectors/measure-v2.json`](vectors/measure-v2.json) holds 123 conformance vectors, 45 with known answers, 17 with a reference group, two that fix how choices with spaces compare (exactly as written), two that fix how a majority is scored when a real label is spelled `split` or `abstain`, and seven that fix the input checks and the trimming of section 1 (SPEC.md, the two revisions of 2026-12-07). On 2026-12-04 both reference implementations gave the same output as the live service on all 111 (YORIAI 0.15.0, and again after YORIAI 0.16.0 went live; the service runs `js/measure.js` itself), the reading included; the six inputs the service refuses come back as HTTP 400 with the same error.

```bash
python3 vectors/check_python.py     # VECTORS_PASS
node vectors/check_js.mjs           # VECTORS_PASS
```

[`LOG.md`](LOG.md) fixes the receipts and the measurement log (`yoriai-log-v1`) the same way. [`vectors/log-v1.json`](vectors/log-v1.json) holds its 455 checks, and the same two commands run them: canonical bytes, commitments, every tree, inclusion and consistency proof up to 13 entries, 27 receipts and 21 published answers, valid and altered, with the verdict of each check, and OpenTimestamps proofs read, joined and completed. [`vectors/log-witness-v1.json`](vectors/log-witness-v1.json) holds 37 more for the checkpoints and witness cosignatures of section 11, made with test keys: verifier keys, signed checkpoints and cosignatures byte for byte, and the verdict on cosignatures over another root, a changed time, another key id, split views and checkpoints with no cosignature.

[`WITNESS.md`](WITNESS.md) fixes the witness records (`yoriai-witness-v1`). [`vectors/witness-v1.json`](vectors/witness-v1.json) holds 234 checks, also run by the same two commands: Keccak-256, signer recovery and canonical JSON against outside oracles, 46 records (eleven real ones signed by Reclaim's attestor, four of them naming the Bitcoin block they were signed after; nine made against a test attestor; twenty-six with one thing changed) with the verdict of every check, nine reports on witnessed votes, 20 records of calls to the measurement service itself (two of them the first real records of the live service, in [`witness/first-run-service/`](witness/first-run-service/)), and, for attestors in an enclave, 51 SHA-2 hashes and 32 RSASSA-PSS answers from an outside oracle and 41 records, 19 of them carrying a token shaped like Intel Trust Authority's beside Google's (WITNESS.md, section 13). `vectors/check_python.py` also checks the witnessed council record of [`records/witnessed-council-20261204/`](records/witnessed-council-20261204/) from end to end.

[`SELECT.md`](SELECT.md) fixes the choice of a panel (`yoriai-select-v1`). [`vectors/select-v1.json`](vectors/select-v1.json) holds 56 inputs, 14 of them errors, one of them round 1 of grounding 60, and the same two commands run them.

[`CONVERT.md`](CONVERT.md) fixes how the votes are read from a promptfoo results file, an Inspect AI eval log, a DeepEval test run or OpenTelemetry data (`yoriai-convert-v1`). [`vectors/convert-v1.json`](vectors/convert-v1.json) holds 84 cases, 28 of them errors, built from real runs of promptfoo 0.127.0, inspect-ai 0.3.295, deepeval 4.3.7 and four packages that emit OpenTelemetry evaluation results ([`integrations/`](integrations/) holds what made them) and from edits of them, and the same two commands run them.

[`DETAILS.md`](DETAILS.md) fixes what stands beside the number (`yoriai-details-v1`): coverage per judge and per question, the questions every judge answered, the missing answers filled in both ways, every pair of judges, a 95% range from drawing the questions again, a card per judge, and the rules that ran beside them. [`vectors/details-v1.json`](vectors/details-v1.json) holds 24 inputs, 8 of them errors, and 71 files of DeepEval, promptfoo and OpenTelemetry, and the same two commands run them.

[`COUNCIL.md`](COUNCIL.md) fixes the council anybody can count again (`yoriai-council-v1`): the question, the bytes every judge is sent, how a vote is read, and every byte of the record. [`vectors/council-v1.json`](vectors/council-v1.json) holds 253 cases, 155 questions, 47 sets of made-up answers and 51 files that say they are records, and the same two commands run them, on two programs of which the second was first written from the page alone.

For the council and the clause, [`conform/`](conform/) holds a program in any language to every case through seven commands on its command line, 483 cases in all.

If you write an implementation in another language and it passes the vectors, open an issue and we will list it. Sections 9a and 9b of the spec describe the index of an issue and the comparisons with known answers.

## Issue 2 is fixed before it runs

The 24 questions of Issue 2 (2027-01) are in [`index/2027-01/`](index/2027-01/) with their SHA-256, published before any model is asked. The record of Issue 2 must carry the same hash, so the questions cannot be swapped after seeing the answers. Four of them repeat Issue 1, to show change over time.

Issue 2 also runs in English on the same day. Its questions, each the English line already fixed in the Japanese set, are in [`index/2027-01-en/`](index/2027-01-en/), fixed on 2026-12-02. `python3 index/check_prereg.py` checks both hashes, and both files are timestamped in Bitcoin with OpenTimestamps in [`anchors/`](anchors/).

Before the people's ballot is counted, the same models also forecast how people will answer each English statement. [`index/2027-01-en-forecast/`](index/2027-01-en-forecast/) fixes the forecast's definition and how it will be scored: how close the models come, whether they miss together, and whether they expect people to side with them. The forecast ran and was sealed on 2026-12-04. It stays sealed until Issue 2; until then only its hashes are published, with a Bitcoin timestamp, and the scoring program is already here.

## Checked by others

[`VERIFIED.md`](VERIFIED.md) gives three checks that take about ten minutes and need no account or key, says how to report the result, and lists every independent check we know of. A failed check is as welcome as a passing one.

## For organizations

The measurement service is free. For teams that rely on several AI judges, Yakumo Co., Ltd. offers a panel audit, the panel against people, and monthly monitoring, with prices, at [yoriai-ai.com/services](https://yoriai-ai.com/services). The first three organizations get the panel audit free.

## Related work

Kohli, *Nine Judges, Two Effective Votes: Correlated Errors Undermine LLM Evaluation Panels* ([arXiv:2605.29800](https://arxiv.org/abs/2605.29800), 2026) found that 9 frontier judges held about 2 independent votes on ChaosNLI, using correlated errors against human labels. YORIAI reaches the same direction without labels, keeps signed records anyone can recompute, and publishes monthly. With `gold`, YORIAI also returns the label-based estimate, so both can be read from the same ballots, as in the [side-by-side run on ChaosNLI-MNLI](#side-by-side-with-kohli-2026-on-chaosnli) above.

## What is in this repository

| Path | What |
|---|---|
| `SPEC.md` | the measurement and the record format |
| `LOG.md` | receipts and the measurement log (`yoriai-log-v1`) |
| `SELECT.md`, `python/yoriai_select.py`, `js/select.js` | which judges to keep (`yoriai-select-v1`): every sub-panel scored, the best of each size, and a held-out check |
| `CONVERT.md`, `python/yoriai_convert.py`, `js/convert.js` | the votes of a panel read from a promptfoo results file or an Inspect AI eval log (`yoriai-convert-v1`) |
| `DETAILS.md`, `python/yoriai_details.py`, `js/details.js` | what stands beside the number (`yoriai-details-v1`): who answered how much, every pair of judges, a 95% range, and what missing answers can hide |
| `integrations/` | measuring a panel run in promptfoo or Inspect AI, and the runs the conversion's vectors come from |
| `python/yoriai_measure.py` | reference implementation (Python) |
| `js/measure.js` | reference implementation (JavaScript), the very file that serves yoriai-ai.com |
| `python/yoriai_log.py`, `js/log.js` | receipts: check a receipt, its inclusion, the log's consistency, its anchor in Bitcoin and the answer itself (Python); the log as yoriai-ai.com keeps it (JavaScript) |
| `log/key.json` | the measurement log's public key |
| `log/witnesses.json` | the witnesses whose cosignatures of the log's checkpoints the checkers accept, with where each key was read |
| `log/first-receipt/` | the log's first entry: the request, and the answer with its receipt |
| `log/first-anchor/` | entry 1, the first receipt with its own anchor: made after Bitcoin block 978731 and anchored in block 978741, with the completed proof |
| `log/witness-receipt/` | a receipt for witnessed votes: the request with its witness records, and the answer with the service's report on them |
| `log/badge-example/` | a published answer and its badge: round 1 of grounding 60, the request, the answer with its receipt, the publication and its inclusion proof as the service served them |
| `WITNESS.md` | witness records: which model answered, checked against the provider's own TLS answer (`yoriai-witness-v1`) |
| `python/yoriai_witness.py`, `js/witness.js` | check a witness record (Python standard library; JavaScript without dependencies) |
| `witness/` | the caller that asks a model through the attestor (`yoriai_witness.mjs`), the caller that calls the measurement service through it (`yoriai_service_witness.mjs`), the pinned attestors, and the first records |
| `ENCLAVE_FETCH.md` | calls made by an enclave: a whole run in which the measurer chose neither the questions nor the answers (`yoriai-enclave-fetch-v1`) |
| `python/yoriai_enclave_fetch.py`, `js/enclave_fetch.js` | check such a run from its bundle (`WHOLE_RUN_VERIFIED`), and read its votes |
| `ATTESTED_JUDGE.md` | answers of an open-weights model, signed inside an enclave that fetched and checked the file (`yoriai-attested-judge-v1`) |
| `python/yoriai_attested_judge.py`, `js/attested_judge.js`, `python/yoriai_judge_replay.py` | check such a bundle, and replay it on your own machine |
| `enclave/` | the programs that run in the enclave, and how their images are rebuilt byte for byte |
| `portable/` | one judge call made to give the same words and the same bits on any computer: llama.cpp as WebAssembly, rebuilt byte for byte, and the test that tries to break that on machines with nothing in common |
| `replay/` | a page that asks one of the signed answers again in the reader's own browser and compares every bit |
| `offline/` | one page that holds the counted enclave run and its checker, and works with no network; how it is built |
| `python/yoriai_verify.py` and its core | the verifier for signed council records |
| `python/yoriai_index.py` | verify an index issue from its two files, or against the live site |
| `python/yoriai_compare.py` | recompute and check a comparison with known answers |
| `python/yoriai_forecast.py` | score a sealed forecast of the people's answers, as its preregistration fixes |
| `vectors/` | conformance vectors and the two checkers |
| `cases/` | many cases of a clause put to the judges in one go, each with its record and its ruling; first the twelve clause templates and the attacks on them ([`records/clause-3/`](records/clause-3/), planned as version 1 and not run), then the twelve and four for small building work as the draft of version 2, 144 cases ([`records/clause-4/`](records/clause-4/), planned) |
| `ways/` | six ways of asking the same four small judges, with the form in words (`WAYS.md`) and two programs for it; to be tried on open practice questions before one of them meets a sealed set ([`records/council-5/`](records/council-5/)) |
| `conform/` | holds a program of your own, in any language, to the cases of the council and of the clause |
| `action.yml`, `action/run.py` | the GitHub Action: measure a panel in CI and fail the job below a threshold |
| `packages/` | how the `yoriai` packages for PyPI and npm are built from this repository, byte for byte (`build.py`), their thin interfaces, and the release workflows |
| `VERIFIED.md` | three checks anyone can run, and the independent checks so far |
| `index/2026-12/` | Issue 1: `index.json` (the numbers) and `bundle.json` (the whole signed record) |
| `index/2027-01/` | Issue 2, fixed in advance: the questions and their SHA-256 |
| `index/2027-01-en/` | Issue 2 in English, fixed in advance |
| `index/2027-01-en-forecast/` | Issue 2: the models' forecast of the people's answers, fixed in advance and sealed until Issue 2 |
| `index/check_prereg.py` | checks that every issue's questions still have their preregistered SHA-256 |
| `datasets/grounding-60-en/` | YORIAI's own set of 60 source and answer pairs (CC BY 4.0), fixed before any model or person was asked: the signed AI run, the counts of 50 people, the authors' intended labels (sealed until the people's judgements were in) and the computation |
| `datasets/following-60-en/` | the second set: 60 responses and the one rule each was given (CC BY 4.0), fixed before any model or person was asked: the signed AI run, the counts of 50 people, the program that decides the gold (sealed until the people's judgements were in) and the computation |
| `datasets/people-sets/` | how the three people sets are read together, fixed on 2026-12-06 before the people of following 60 and scope 60 are counted; `pooled.py` recomputes each set and prints the verdict (`pooled_results.json`), and `select_across.py` counts on each set the panel chosen on the other two (`select_across_results.json`) |
| `datasets/scope-60-en/` | the third set: 60 source and answer pairs, thirty of whose answers widen the source (CC BY 4.0), fixed on 2026-12-06 before any model or person is asked; the AI run sealed on 2026-12-06 (`commitment.json`); 50 people's counts (`people_counts.json`), the opened seal (`intended_sealed.json`), the AI record (`record/`) and every preregistered number (`results.json`, recomputed by `compute.py --check`), 2026-12-09 |
| `records/compare-chaosnli-mnli-60-std/` | the ChaosNLI-MNLI council record and its signed comparison with Kohli 2026 |
| `replications/remora-sap-v3/` | a joint replication with REMORA (SAP v3, 1,231 items, three models): the plan committed before the data was downloaded for the measurement, the script, the source of the recount workflow, the results and the order of events |
| `records/witnessed-council-20261204/` | the first witnessed council: four models from four companies, every counted reply checked against its provider's TLS answer |
| `records/enclave-fetch-h980799-20261219_20261220/` | the first series of enclave runs, closed without being complete: one OpenAI run never ended |
| `records/enclave-fetch-h980948-20261221_103018/` | the second series, the complete one that had to come between; not counted |
| `records/enclave-fetch-h981144-20261223_133544/` | the third series, which counts: 8 bundles, each `WHOLE_RUN_VERIFIED`, and the votes |
| `records/attested-judge-1/` | two open-weights judges on the 60 questions of grounding 60, each twice: 4 bundles, each `VERIFIED`, and the program that computes the numbers |
| `records/attested-judge-2/` | a council of eight open-weights judges from eight makers on all 180 questions of the three sets: 8 bundles, each `VERIFIED`, the boots that are not counted, the replays on other machines, and the programs that compute the numbers |
| `records/portable-judge-1/` | the portable judge on four kinds of machine: 48 pairs of question and model, the same bits everywhere |
| `records/attested-judge-3/` | four small open-weights judges on all 180 questions, with the engine that any computer can repeat: 4 bundles, each `VERIFIED`, 1,488 replays on other machines, and the programs that compute the numbers |
| `records/attested-judge-4/` | one of those judges in two boots of one image, one with Google's token and one with Intel's: 2 bundles, each `VERIFIED`, the same 180 answers in every bit |
| `records/attested-judge-5/` | the other three of those judges, each in a boot with Intel's token: 3 bundles, each `VERIFIED`, 540 answers the same in every bit as under Google's |
| `records/attested-judge-6/` | the same four judges on AMD's processors in Microsoft's cloud, with no company's token: 4 bundles, each `VERIFIED` against AMD's root, 720 answers the same in every bit |
| `records/pieces-2/` | all 240 answers behind that number in 3,519,349 pieces: the list that four kinds of machine wrote, each from the makers' files alone |
| `records/chain-1/` | one number about four judges followed to the bits: its entry in the public log, its 240 votes in the signed answers, the word of Google, Intel and AMD, and pieces done again |
| `anchors/` | OpenTimestamps proofs (Bitcoin) of Issue 1's keys, definition and result, of Issue 2's questions, the people's ballot settings and commitments, and the sealed forecast of the people's answers, and of the ChaosNLI record's keys and results |

The service that runs councils (choosing the models, putting the questions, collecting and signing the replies) is operated by Yakumo Co., Ltd. and is not part of this repository. Everything needed to check its output is.

## What it does not claim

- Effective voters measures independence, not correctness.
- Model providers do not sign their replies. A witness record shows which reply the provider's API sent and which model the provider names in it, on the word of an attestor that must not side with YORIAI; that the provider ran the model it names cannot be shown from outside ([WITNESS.md](WITNESS.md), section 8).
- The number depends on the questions, so each record fixes its questions.

## 日本語

寄合(YORIAI)は、AI を何台か並べて同じ問いを聞いたとき、その合議が本当は何人分の独立した判断を持っているか(実効票数)を測り、署名つきの記録として残す仕組みです。全員が同じなら 1 人分、全員が独立なら N 人分になります。

AI 独立性指数の第 1 号では、4 社 8 体の AI が持っていた判断は 1.73 人分でした。訂正(2026-12-01): 初めに「それぞれが自分で考えていたら約 6.18 人分」と書きましたが、誤りでした。6.18 は、各モデルが自分の答えの割合を保ったまま、問いと関係なく答えた場合の値です。問いごとの答えを保ったまま 8 体に配り直すと約 1.737 人分(95% の幅 1.712〜1.755)になり、1.73 は問いの性質だけで説明できます。第 1 号は、モデルどうしが互いに頼っていることを示していません。この基準は第 1 号のページと index.json に足してあり、上の check-live で署名つきの記録から計算し直せます。記録と計算のコードはこのリポジトリにあり、誰でも手元で計算し直せます。

第 1 号には、同じ記録から 2 つの確かめも足しました(2026-12-02)。問いを引き直すと、実効票数の 95% の幅は 1.292〜2.346 で、1 号の数字は問いの選び方で大きく動きます。会社の札を 8 体に配り直す全 40,320 通りと比べると、同じ会社どうしの一致の高さ(0.932 対 0.885、差 0.046)は p 0.019 で偶然とは言いにくいものの、全体の実効票数を問いの性質で説明できる幅の外へ動かす程ではありません。

ChaosNLI-MNLI の 60 組では、Kohli(2026)の聞き方にできるだけ合わせて(英語、標準の 3 ラベル、棄権なし、1 回に 1 組)4 社 8 体に答えさせ、同じ署名つきの票から両方の数字を出しました。誤りの相関は 0.498(95% 0.392〜0.602)で論文の 0.391 以上、9 人に換算した Kish の実効票数は 1.804 で論文の 2.18 より少なく、正解を使わない実効票数 2.095 も、問いの性質だけで説明できる幅(2.112〜2.141)より小さい値でした。8 体の多数決の正解率は、4 対 4 の同票を誤りと数えて 0.583、同票に正解が入っていれば正しいと数えても 0.650 で、いちばん良い 1 体(0.683)に届きませんでした。人の多数の答えで分けると盲点が見えます。人の多数が「含意」とした 29 組では、8 体の多数決が合っていたのは 11 組で、8 体がそろって外したのが 5 組ありました(100 人の票から 8 人を引いた場合の期待は約 0.02 組、`by_category.py` で計算し直せます)。各組の 100 人と比べると、8 体は独立した人の約 2.5 人分にあたります。誤りを、人にとっての難しさが同じくらいの組の中だけで入れ替えると、誤りの相関は 0.02 前後にしかならず、0.498 には一度も届きません。8 体がそろって外す組も 7 ではなく約 0.03 です。8 体の誤りの多くは少数の人も選んだ答えなので、盲点は「難しい組でつまずく」ことではなく「同じ少数派の読み方をそろって選ぶ」ことです(`with_people.py` で計算し直せます)。記録は `records/compare-chaosnli-mnli-60-std/` にあり、上のコマンド 1 つで計算し直せます。

測った側が、問いも答えも選べない形の回も公開しました(2026-12-23、[`records/enclave-fetch-h981144-20261223_133544/`](records/enclave-fetch-h981144-20261223_133544/))。60 問の組の SHA-256 を名指しした計画を先に公開の台帳に載せ、外の証人 6 者が副署し、その 7 時間 44 分後に掘られた Bitcoin のブロックのハッシュが、聞く 20 問を決めました。4 社(Anthropic、OpenAI、Google、xAI)への 164 回の呼び出しは、Google Confidential Space の中のプログラムが自分で行い、返ってきたバイトを全部、1 本の鎖に署名して残しています。途中でやめた回、やり直した回、出さなかった回は台帳に見えます。8 つの束はどれも `WHOLE_RUN_VERIFIED` で、上の英語の節のコマンドで、網も鍵も無しに誰でも確かめられます。8 体の独立した判断は 1.096 人分でした。ただし、この 20 問は AI には易しく、人の答えがある 19 問に 8 体のうち 7 体は全問正解しています。そろって正しければ数は 1 に近づくので、互いに写し合っている証拠ではありません。ここまでに 3 回かかりました。1 回目は OpenAI の 1 つの run が終わらず、欠けたまま公開しています。2 回目は、先に決めた規則で間に挟む回で、数えません。残る前提は、どの image が動いたかを言う Google の札と、どのモデルが答えたかについての提供会社の言葉です。

この回は、ファイル 1 つでも確かめられます。[`offline/enclave-h981144.html`](offline/enclave-h981144.html)([offline.yoriai-ai.com](https://offline.yoriai-ai.com) でも開けます)は、8 本の束と検算を 1 MB 足らずに収めたページです。保存して、網を切って、ボタンを押してください。答えの書き換えや問いの差し替えを自分で試し、どの照らしが気づくかも見られます。

重みが公開されている AI なら、「どの AI が答えたか」も提供会社の言葉でなく記録で確かめられます(2026-12-24、[`records/attested-judge-1/`](records/attested-judge-1/))。Google の隔離された機械の中のプログラムが、公開元から AI のファイルを取り、SHA-256 を照らし、grounding 60 の 60 問に答えさせ、答えに 1 つずつ署名しました。Ministral 3 8B と Qwen3 8B に 2 回ずつ答えさせ、どちらの AI も、別の機械で 60 の答えが 1 字も違いませんでした。隔離された機械を使わず、GitHub の Intel と AMD の機械で同じプログラムに同じ問いを送り直しても、60 の答えは 1 字も違いません。同じ元から別の CPU 命令向けに組み直したプログラムでは、同じ文は 60 問中 42 問と 50 問で、票が変わったのは 1 つでした。人の多数と同じだったのは、59 問中 Ministral が 49 問、Qwen3 が 45 問です。残る信頼は、Google の札と、公開元が書くファイルの中身です。

同じ形で、8 社の公開の AI だけの合議も組みました(2026-12-24 と 25、[`records/attested-judge-2/`](records/attested-judge-2/))。Mistral AI、Alibaba、Google、IBM、Microsoft、Ai2、上海 AI 研究所、TII の 8 体が、3 つの組の 180 問すべてに答えています。答え 1,440 個のどれも署名つきで、同じファイルを取れば、誰でも同じ問いを送り直して照らせます。独立した判断は、grounding、following、scope の順に 2.355、4.258、1.957 人分でした。4 社の閉じた 8 体は 1.092、1.112、1.272 人分です。ただし、多数決が正しかった割合は 76%、65%、67% で、閉じた 8 体の 97%、100%、98% よりずっと低く、増えた独立の多くは、それぞれ別の間違いです。作り手を増やせば票はばらけますが、それだけで良い合議にはなりません。公開の 8 体は閉じた 8 体よりずっと小さい AI なので、公開と非公開の優劣を比べた数でもありません。1 体だけなら、Gemma 4 12B は 179 問中 170 問に正解し、閉じた AI に近い所まで来ていました。

どの計算機でも同じ答えを出し直せる形も作りました(2026-12-25 と 26、[`records/attested-judge-3/`](records/attested-judge-3/))。小さい公開の AI 4 体(Ministral 3 3B、Granite 4.2 3B、Qwen3 4B、Gemma 4 E2B)が、WebAssembly で作った道具([`portable/`](portable/))を使って、隔離された機械の中で 180 問に答え、答えに 1 つずつ署名しています。GitHub の機械が、720 の答えを Linux の x86-64(Intel か AMD)と ARM で 1 回ずつ、うち 48 は Windows でも出し直し、1,488 回とも、文も、言葉を選んだ元の数字も、最後の 1 bit まで同じでした。[replay.yoriai-ai.com](https://replay.yoriai-ai.com) を開けば、自分のパソコンのブラウザーでも出し直せます。端末なら `npx yoriai replay ministral F20` の 1 行です。答えのうちの 1 つは、計算の途中の数まで書き取って 13,153 個の小さなかけらに切ってあり、[pieces.yoriai-ai.com](https://pieces.yoriai-ai.com) で、スマートフォンのブラウザーでも 1 つずつやり直して確かめられます([`pieces/`](pieces/))。種類の違う 4 台の機械(Linux の x86-64 と ARM、macOS、Windows)が、AI のファイルから書き取りをやり直し、13,153 個とも最後の 1 bit まで同じでした。端末なら `npx yoriai pieces` の 1 行で、AI のファイルなしに確かめられます。誰かがやり直したかけらには、みんなで見る地図に印が付きます。印には、かけら 1 つ分の計算をしないと出せない結果が入っていて、本当に計算したかを、ほかの誰でもやり直して確かめられます。会社の外の人が自分の端末で 1 つ確かめ、知らせてくれた数は、今は 3 件です([`VERIFIED.md`](VERIFIED.md#pieces-done-on-other-peoples-devices))。ここで分かるのは、その答えが本当にその AI の答えかどうかで、正しいかどうかではありません。この 4 体の多数決が正しかった割合は 59%、53%、57% でした。

「どのプログラムが動いたか」を、Google 1 社の言葉に頼らなくてよい答えも出しました(2026-12-28、[`records/attested-judge-4/`](records/attested-judge-4/))。同じ image を 2 回起こし、片方は Google の検証の口が、もう片方は Intel の検証の口が、それぞれの署名で保証しています。180 の答えは、文も、選ばれた元の数の最後の 1 bit まで、2 つとも同じでした。残りの 3 体も Intel の保証で答え直して同じでした([`records/attested-judge-5/`](records/attested-judge-5/))。この 2 つの保証は、どちらも Intel の処理装置と Google の機械の上に立っています。そこで 4 体とも、Microsoft の Azure で、AMD の処理装置が自分で署名する鍵のかかった機械の中でも答えさせました([`records/attested-judge-6/`](records/attested-judge-6/))。720 の答えは、最後の 1 bit まで同じでした。

これらを 1 本の線としてたどれるようにもしました([`records/chain-1/`](records/chain-1/))。following 60 で小さい公開の AI 4 体が持っていた独立した判断は 2.067 人分です。`npx yoriai chain` の 1 行で、この数字を 240 の票から計算し直し、公開の台帳の 69 番がこの票とこの数字を約束している事と、台帳の頭が Bitcoin のブロックに入っている事を確かめ、240 の票を署名つきの答えから 1 つずつ読み直し、4 体の 720 の答えを Google、Intel、AMD の 3 つの保証で比べ、240 の答えの全部のかけらから、その場で引いた物をやり直し、会社の外の人が自分の機械でやったかけらの印もやり直します。どこかが違えば、違った所を名指しして止まります。240 の答えは、全部かけらに切ってあります(12 月 29 日、[`records/pieces-2/`](records/pieces-2/))。3,519,349 個のどのかけらも、種類の違う 4 台の機械が最後の 1 bit まで同じにやり直しました。[pieces.yoriai-ai.com/all](https://pieces.yoriai-ai.com/all) を開けば、スマートフォンでもどれか 1 つを引いて確かめられます。ただし、1 人が確かめるのは引いた数個だけです。鍵のかかった機械は、どれも処理装置を作った会社の言葉の上に立っています。

自前の問い grounding 60(`datasets/grounding-60-en/`、CC BY 4.0)では、「答えは出典に支持されるか、支持されないか、矛盾するか」の 60 組について、問いと数え方を先に固定し、作り手の意図した答えを封じ、AI の回しと封を人の判定が始まる前に Bitcoin に刻んでから、4 社 8 体の AI(呼び出しはすべて証人つき)と Prolific の 50 人に答えさせました。1 回目で 8 体が持っていた独立した判断は 1.092 人分で、50 人から引いた人なら約 1.191 人分にあたります(8 人なら 2.296 人分)。人の多数の答えに対して、いちばん良い 1 体は 59 問中 0.983、8 体の多数決は 0.966(同票は誤りとして数えた値)でした。8 体の外し方は、問いが人にとってどれだけ難しかったかで説明できる以上にそろっていました(誤りの相関 0.699、難しさで説明できる幅は 0.588〜0.643)。誤り 17 個のうち 12 個は出典の範囲を広げた問いに集まり、そこは人と作り手の答えも分かれた所です。`python3 datasets/grounding-60-en/compute.py --check` で、署名つきの記録からすべての数字を計算し直せます。

2 組目の following 60(`datasets/following-60-en/`)は、答えが与えられた 1 つの決まり(コンマを使わない、文の数をちょうどにする、大文字を使わない、語数の上限など 10 種類)を守っているかを問います。ここでは正解を誰も決めません。決まりは短いプログラムが確かめ、そのプログラムは人の判定が集まるまで封じました。問い、手順、出す数字は、AI にも人にも聞く前に [PREREGISTRATION.md](datasets/following-60-en/PREREGISTRATION.md) で固定しました。

この組では審査役はほとんど外しませんでした。1 回目で 8 体のうち 7 体は 60 問すべて正解、残る gpt-5.4-mini は 52 問で、多数決は 60 問すべて正解です。50 人の多数も 60 問すべて正解で、1 人あたりの正答は平均 0.897 でした。8 体が持っていた独立した判断は 1.112 人分で、50 人から引いた人なら約 1.290 人分にあたります(8 人なら 1.951 人分)。2 体以上が同じ問いを外していないので、誤りの相関はこの組では計算できません。`python3 datasets/following-60-en/compute.py --check` で、署名つきの記録と封じたプログラムからすべての数字を計算し直せます。

3 組目の scope 60(`datasets/scope-60-en/`)は、grounding 60 の誤りが集まった「出典の範囲を広げた答え」を確かめます。範囲を広げる答え 30(一部を全体に、1 回を「いつも」に、条件を落とす、平均を一人一人に、などの 6 つの広げ方)と、広げない答え 30 を並べ、指示とラベルは grounding 60 と同じ(矛盾のラベルを除く 2 つ)にしました。AI と人がそれぞれどちらの答えをどれだけ受け入れるか、どちら側で分かれるかを数えます。問い、手順、出す数字は [PREREGISTRATION.md](datasets/scope-60-en/PREREGISTRATION.md) で、作り手の意図した答えの封とあわせて、AI にも人にも聞く前に固定しました。2026-12-09 に 50 人が判定し、封を開けました(1 人の票が最初に数えた後に届いたので、数え直しました。数は数え直した後のものです)。この 60 問では、範囲を広げる答えを AI が「支持される」と言う割合は人より低く(240 回中 16 回、0.067。人のラベルは 0.225)、人と分かれたのは反対の側で、範囲を広げない答えに AI は人より多く「支持される」と言いました(0.983 対 0.888)。8 体の独立した判断は 1.272 票分で、同じ人数の人は 2.740 票分、誤りのそろい方は問いの難しさで説明できる分(0.160〜0.346)を超えて 0.545 でした。数は [README](datasets/scope-60-en/README.md) にあります。

3 組をまとめてどう読むかも、2 組目と 3 組目の人の答えを数える前に [`datasets/people-sets/PREREGISTRATION.md`](datasets/people-sets/PREREGISTRATION.md) で固定しました。「同じ傾向」と言うのは、3 組すべてで、8 体の独立した判断が同じ人数の人より少なく、かつ誤りのそろい方が問いの難しさで説明できる分を超えた時だけです。3 組とも数え終わり、1 つ目の条件は測れる 3 組すべてで、2 つ目の条件は測れる 2 組で成り立ちました。following 60 では 2 体以上がそろって外した問いが無く、2 つ目の条件は測れません([`datasets/people-sets/`](datasets/people-sets/README.md))。2 組で選んだ 1 体の審査役は、残りの 1 組で 8 体全体と同じだけ正しく、3 通りの選び方のどれでもそうでした。

第 2 号では、人の票(Prolific の米国の組)が数えられる前に、同じ AI に「人がどう答えるか」を問いごとに予想させ、2026-12-04 に封をしました。予想の定義と採点の決め方(どれだけ当たるか、外れ方がそろうか、人も自分と同じ側だと見込むか)は `index/2027-01-en-forecast/` に先に固定し、採点の台本も `python/yoriai_forecast.py` に置きました。予想の中身は第 2 号の公開まで封をして、指紋(SHA-256)と Bitcoin の時刻の証明だけを出します。

どの審査役を残すかも測れます(2026-12-05、`SELECT.md`、`yoriai-select-v1`)。正解の分かっている問いで、12 体までの全ての組み合わせについて、多数決の正解の数、全員がそろって外した問いの数、誤りの相関(Kish の数)を出し、大きさごとに一番よい組と同点の組の数、1 体ずつ外した時の変化、問いの半分で選んで残り半分で数えた結果を返します。grounding 60 の 1 回目では、どちらの半分で選んでも、いちばん良い 1 体が残り半分で 8 体の合議と同じかそれ以上に当たりました(59 問中 58 対 57)。この問いでは 8 体を並べても足しになっていない、ということで、実効票数 1.09 が言っていた事と同じです。これは後から見つけた事で、grounding 60 の事前登録の数字ではありません。`python3 python/yoriai_select.py votes.json`、`POST https://yoriai-ai.com/select`、MCP の道具 `select_panel` で同じ計算が回ります。

promptfoo や Inspect AI で審査役を回しているなら、その結果のファイルのまま測れます(`python -m yoriai measure results.json --from promptfoo`、Inspect AI は `--from inspect`、DeepEval は `--from deepeval`、評価を OpenTelemetry で記録しているなら `--from otel`。`integrations/` と `CONVERT.md`)。

数字 1 つでは分からない事も、`--details` で横に出ます(2026-12-28、`DETAILS.md`、`yoriai-details-v1`)。審査役ごとの答えた数と落ちた数、全員が答えた問いだけの数、落ちた答えをほかの審査役と同じ・逆に埋めた時の数、2 体ずつの一致と「一緒に間違えた数」、問いを引き直した 95% の幅、審査役の名札、AI を使わない検査の合格率です。難しい問いで 1 体が動かなくなると、票が減っただけで独立して見える(作った例で 1.199 が 1.450)ので、答えが欠けている時は `--details` を付けなくても 1 行で知らせます。

ブラウザでも試せます: [yoriai-ai.com/try](https://yoriai-ai.com/try)(英語)。スプレッドシートから貼った表、CSV、JSON のどれでもよく、計算はブラウザの中で、口が回すのと同じ `js/measure.js` が行います。受領証を頼まない限り、票はどこにも送りません。

測る口: `https://yoriai-ai.com/mcp`(MCP)、`https://yoriai-ai.com/measure`(HTTP)、`https://yoriai-ai.com/select`(HTTP)。MCP の道具は 11 で、1 組を測る `measure_effective_voters`、同じく測って署名つきの受領証を台帳に残す `measure_with_receipt`、2 から 5 組を同じ物差しで並べる `compare_panels`、どの審査役を残すかを測る `select_panel`、毎月の指数を署名つきの記録の住所と一緒に引く `get_ai_independence_index`、その号の署名つきの記録をこのサーバーで確かめ直す `verify_index_record`、`measure_with_receipt` の受領証をこのサーバーの台帳と照らして確かめる `verify_receipt`、公開の測定台帳そのもの(今の署名つきの頭、1 件とその証明、一貫性の証明、公開された答え)を読む `read_measurement_log`、そして条項の 3 つ、条項を書いて指紋を出す `write_clause`、もめた時に両方の言い分から同じ問いを作る `write_dispute`、裁定が記録のとおりかを照らす `check_ruling` です(使い方の例は [`integrations/mcp-clause/`](integrations/mcp-clause/))。測っているのは独立性で、答えの正しさではありません。CI(GitHub Actions)では `uses: ogasurfproject-jpg/yoriai@v0.16.6` で同じ計算を回し、実効的な審査役の数が決めた値を下回ればジョブを止められます(`action.yml`)。GitHub Marketplace にも「YORIAI effective judges」として載っています(https://github.com/marketplace/actions/yoriai-effective-judges)。毎月決まった日に同じ組を測り、前の月の答えと並べ、実効票数が決めた幅より落ちたらジョブを止め、README のバッジをその月の公開に差し替えることもできます(上の英語の節「Every month」に雛形があります)。Python と JavaScript のパッケージもあります(`pip install yoriai`、`npm install yoriai`)。中身はこのリポジトリのファイルそのもので、`yoriai provenance` でどの commit のどのファイルかを確かめられます。

`"receipt": true` を付けて測ると(MCP では `measure_with_receipt`)、答えに受領証が付き、測った記録が公開の測定台帳([yoriai-ai.com/log](https://yoriai-ai.com/log)、`yoriai-log-v1`)に 1 件として載ります。台帳に残るのは、送った内容と答えの塩つきハッシュ、方式、版、時刻だけで、票も数字も残りません。受領証には、その 1 件が台帳の署名つきの頭(Certificate Transparency と同じ Merkle 木)に入っている証明と、その頭を Bitcoin に刻んだ錨(OpenTimestamps)が付きます。送った内容と答えと受領証があれば、誰でも、寄合を信じなくても、`python/yoriai_log.py` で次のことを確かめられます。その測定を寄合が行ったこと。答えが送った内容に対して仕様どおり 1 桁まで正しいこと(参照実装で計算し直します)。測ったのが、ある Bitcoin のブロックより後で、別のブロックより前であること。その後台帳が書き換えられていないこと。実例として、台帳の 1 番([`log/first-anchor/`](log/first-anchor/))は Bitcoin のブロック 978731(2026-12-04 08:03 UTC)より後に作られ、その頭は 978741(10:53 UTC)に刻まれました。決め方は [`LOG.md`](LOG.md)、台帳の公開鍵は [`log/key.json`](log/key.json) にあります。サービスの版 0.25.0 から、台帳は witness network(staging)の第三者の witness に、帳面の頭(checkpoint)への副署を頼みます。2026-12-20 からは、6 つの witness がこの台帳に副署しています。witness は前に副署した物に付け足しただけの頭にしか副署しないので、寄合が人ごとに違う帳面を見せるには、witness が自分の決まりを破る必要があります。`verify --live` は受領証が副署つきの頭に入っているか(どの witness が何人)も示し、`--save-witnessed` でその証明を受領証と一緒に残せます(LOG.md の 11 節、witness の鍵は [`log/witnesses.json`](log/witnesses.json))。

`"publish": true` を付けて測ると(MCP では `measure_with_receipt` に `publish: true`、後からなら受領証つきの答えを `https://yoriai-ai.com/log/publish` に送ると)、答え(票は出しません)が `https://yoriai-ai.com/log/published/番号` に公開され、README に貼れるバッジ `https://yoriai-ai.com/badge/番号.svg` が付きます。上の英語の節のバッジは grounding 60 の 1 回目(8 体で 1.092 票分)です。公開した答えは、誰でも寄合を信じずに `python3 python/yoriai_log.py published 番号 --live https://yoriai-ai.com` で台帳と照らして確かめられます。示せるのは寄合がその答えをその時に出した事までで、見えない票に対して正しい事ではありません。公開すると受領証の塩も出るので、小さな票の表は総当たりで当てられます。取り消しはできません(LOG.md の 9 節)。

「どの AI の返事か」も確かめられるようにしました(2026-12-04)。AI の提供会社は返事に署名しないので、これまでは合議の記録だけでは、どのモデルの返事かを証明できませんでした。寄合は、提供会社への問い合わせを、TLS の通信の中にいる第三者(attestor、今は Reclaim Protocol の公開のもの)を通して行えるようにしました。attestor は暗号化されたままの通信を中継して自分でも控え、相手が本物の提供会社であることを証明書で確かめ、問い(API の鍵は attestor にも見えません)と返事の全文に署名します。返事の中には、提供会社自身が書いた、答えたモデルの名前が入っています。記録があれば誰でも、寄合を信じなくても、`python/yoriai_witness.py` でその返事が提供会社の TLS の応答そのものであることを確かめられます。最初の 3 件(Anthropic、OpenAI、xAI)は `witness/first-run/` にあります。同じ日に、4 社(Anthropic、OpenAI、Google、xAI)から 1 体ずつの合議を、数えた返事をすべて attestor を通して行い、その署名つきの記録を `records/witnessed-council-20261204/` に置きました(`python/yoriai_verify.py` で確かめられます)。測る口も 0.16.0 から、票と一緒にその記録(`witnesses`)を受け取り、記録が本物か、票が署名された返事の中の票と同じかを、票を出した AI ごとに返します。受領証を付けると、記録とその判定も台帳に約束されます。その受領証の例が `log/witness-receipt/` です。記録の時刻も、呼ぶ側の時計に頼らなくなりました。記録ごとに、その時の最新の Bitcoin のブロックを attestor が署名する中身に入れるので、そのブロックより後に署名されたと示せます。証人つきの合議では、票がそれぞれの記録の SHA-256 を持つので、署名つきの結果を Bitcoin に刻めば、記録がその前にあったことも示せます(WITNESS.md の 11 節)。第 2 号はこの形で回します。残る前提は、attestor が寄合の側に付かないことと、提供会社が名乗ったモデルを実際に動かしたこと(外からは確かめられません)で、[`WITNESS.md`](WITNESS.md) の 8 節に書きました。12-08 からは、自前の attestor を Google Confidential Space(Intel TDX)で動かし、Google が発行する札で、署名の鍵が誰でも同じバイトに作り直せる image の中にあると示せる形も使えます。その attestor を `witness/attestors.json` に載せ、行を作った記録を `witness/first-run-enclave/` に置きました(WITNESS.md の 13 節)。測る口は 0.24.0 から、この形の記録も確かめます。

## License

Apache License 2.0. © 2026 Yakumo Co., Ltd. (株式会社八工門)

Cite as: Yakumo Co., Ltd., *YORIAI AI Independence Index, Issue 1 (2026-12)*, https://yoriai-ai.com/index/2026-12. See [`CITATION.cff`](CITATION.cff).
