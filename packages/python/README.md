# yoriai

When several AI judges agree, is that several opinions or one? `yoriai` measures how many independent judgements a panel of AI judges holds (yoriai-measure-v2), offline, with the same digits in every language.

```
pip install yoriai
```

```python
import yoriai

answer = yoriai.measure({"votes": {
    "judge-a": {"q1": "supported", "q2": "contradicted", "q3": "supported"},
    "judge-b": {"q1": "supported", "q2": "contradicted", "q3": "not_supported"},
    "judge-c": {"q1": "supported", "q2": "supported", "q3": "supported"},
}})
print(answer["effective_voters"], answer["reading"])
```

With the right answers (`"gold"`), the answer also gives each judge's accuracy, the majority's, the error correlation between judges, Kish's effective number of judges, and the questions every judge got wrong together. With how people answered the same questions (`"reference"`), it says how many independent people the judges are worth. [SPEC.md](https://github.com/ogasurfproject-jpg/yoriai/blob/main/SPEC.md) fixes every number.

From the command line, with one judgement per row (`voter,question,label`):

```
yoriai measure judgements.csv --gold gold.csv
```

## From the file your tools already write

```
yoriai measure results.json --from promptfoo      # promptfoo eval -o results.json
yoriai measure log.json --from inspect            # an Inspect AI eval log as JSON
yoriai measure test_run.json --from deepeval      # a DeepEval test run
yoriai measure telemetry.jsonl --from otel        # any program that records its evaluations with OpenTelemetry
```

No label is retyped and no verdict is changed. The last one reads the standard event `gen_ai.evaluation.result`, whichever library wrote it. How each file is read is fixed in [`CONVERT.md`](https://github.com/ogasurfproject-jpg/yoriai/blob/main/CONVERT.md), and [`integrations/`](https://github.com/ogasurfproject-jpg/yoriai/tree/main/integrations) shows how to write them.

## What one number can hide

```
yoriai measure judgements.csv --gold gold.csv --details
```

Three judges share ten mistakes on the hard cases: 1.199 independent judgements. The third one crashes on those cases, and the same panel reads 1.450. Nothing became more independent; a judge went missing. `--details` (`yoriai.details(...)`) reports who answered how much, the same numbers on the questions every judge answered, the missing answers filled in both ways (1.199 and 1.930 here), every pair of judges with the errors they share, and a 95% range from drawing the questions again. From a DeepEval or promptfoo run (`--from deepeval`, `--from promptfoo`) it also reads the failures, each judge's model and settings, and the pass rates of the checks no model made. When an answer is missing, `measure` says so on the error stream also without `--details`. The method is fixed in [`DETAILS.md`](https://github.com/ogasurfproject-jpg/yoriai/blob/main/DETAILS.md).

## Count a council's votes again

`npx yoriai council` (the npm package) puts a question to four open judges, and its record is the same file wherever the same question is asked. This package counts such a record with a program of its own, from the judges' answers alone: every vote, every decision, every byte ([`COUNCIL.md`](https://github.com/ogasurfproject-jpg/yoriai/blob/main/COUNCIL.md)).

```
yoriai council council-f8aac008475b7739.json    # ends with COUNCIL_COUNTED and the record's fingerprint, or says what does not fit
```

## Work out the ruling of a clause again

A clause (`yoriai-clause-v1`, [`CLAUSE.md`](https://github.com/ogasurfproject-jpg/yoriai/blob/main/CLAUSE.md)) is what two sides agree beforehand: what is asked if they fall out, which judges answer and what follows. `npx yoriai clause` asks the judges; this package reads the clause, makes the question, and works out the ruling from the record with a program of its own, to the same bytes.

```
yoriai clause read clause.json                                              # what follows from each answer, the judges, and CLAUSE with the fingerprint
yoriai clause ruling clause.json statements.json record.json --out ruling.json
yoriai clause --check ruling.json clause.json statements.json record.json   # RULING_FOLLOWS, or RULING_DIFFERS and exit status 1
```

It asks no judge again, so it never says RULING_CHECKED: the ruling follows from the record, and the answers in the record are the other side's word until `npx yoriai clause --check` asks them again.

## Nothing leaves your machine unless you ask

`yoriai.measure(...)` runs the reference implementation in the package. `yoriai.measure(..., receipt=True)` and `yoriai measure ... --receipt` send the input to https://yoriai-ai.com, which measures it with the same code, records salted hashes of the input and the answer in a public append-only log (yoriai-log-v1, a Merkle tree like Certificate Transparency, its heads timestamped in Bitcoin), and returns a signed receipt. The package then checks the receipt itself: the signature against the log key it pins, the inclusion proof, the input and answer the receipt commits to, and the answer computed again; when the input has witness records, also the service's report on them, computed again with the attestors and enclaves the package pins (WITNESS.md section 13). Anyone holding the receipt can check it later with `yoriai verify-receipt`.

## Check the package, not us

```
yoriai provenance   # the commit the files come from; every SHA-256 checked
yoriai selftest     # the repository's own conformance checkers: 123 measurement, 455 log, 234 witness, 56 select, 84 conversion, 95 details, 251 council and 156 clause vectors, and more
```

The files under `yoriai/_repo` are the repository's own, byte for byte: the reference implementation, the conformance vectors and their checkers, the pinned log key and attestor addresses, and the three specifications. The package adds only `yoriai/__init__.py` and `yoriai/__main__.py`.

Standard library only, Python 3.9 or later. Apache-2.0. By YORIAI (Yakumo Co., Ltd.). The JavaScript twin is `npm install yoriai`.
