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

## Nothing leaves your machine unless you ask

`yoriai.measure(...)` runs the reference implementation in the package. `yoriai.measure(..., receipt=True)` and `yoriai measure ... --receipt` send the input to https://yoriai-ai.com, which measures it with the same code, records salted hashes of the input and the answer in a public append-only log (yoriai-log-v1, a Merkle tree like Certificate Transparency, its heads timestamped in Bitcoin), and returns a signed receipt. The package then checks the receipt itself: the signature against the log key it pins, the inclusion proof, the input and answer the receipt commits to, and the answer computed again; when the input has witness records, also the service's report on them, computed again with the attestors and enclaves the package pins (WITNESS.md section 13). Anyone holding the receipt can check it later with `yoriai verify-receipt`.

## Check the package, not us

```
yoriai provenance   # the commit the files come from; every SHA-256 checked
yoriai selftest     # the repository's own conformance checkers: 120 measurement, 454 log, 213 witness, 54 select and 47 conversion vectors
```

The files under `yoriai/_repo` are the repository's own, byte for byte: the reference implementation, the conformance vectors and their checkers, the pinned log key and attestor addresses, and the three specifications. The package adds only `yoriai/__init__.py` and `yoriai/__main__.py`.

Standard library only, Python 3.9 or later. Apache-2.0. By YORIAI (Yakumo Co., Ltd.). The JavaScript twin is `npm install yoriai`.
