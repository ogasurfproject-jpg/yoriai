# yoriai

When several AI judges agree, is that several opinions or one? `yoriai` measures how many independent judgements a panel of AI judges holds (yoriai-measure-v2), offline, with the same digits as the Python package and the live service.

```
npm install yoriai
```

```js
import { measure } from "yoriai";

const answer = measure({ votes: {
  "judge-a": { q1: "supported", q2: "contradicted", q3: "supported" },
  "judge-b": { q1: "supported", q2: "contradicted", q3: "not_supported" },
  "judge-c": { q1: "supported", q2: "supported", q3: "supported" },
} });
console.log(answer.effective_voters, answer.reading);
```

With the right answers (`gold`), the answer also gives each judge's accuracy, the majority's, the error correlation between judges, Kish's effective number of judges, and the questions every judge got wrong together. With how people answered the same questions (`reference`), it says how many independent people the judges are worth. [SPEC.md](https://github.com/ogasurfproject-jpg/yoriai/blob/main/SPEC.md) fixes every number.

From the command line, with one judgement per row (`voter,question,label`):

```
npx yoriai measure judgements.csv --gold gold.csv
```

## Ask a signed answer again

Four small open models (Ministral 3 3B, Granite 4.2 3B, Qwen3 4B, Gemma 4 E2B) answered 180 questions each inside a locked machine at Google, and the machine signed every answer. If an answer is real, your computer gives the same one, to the last bit of every number the words were chosen from:

```
npx yoriai replay                  # which models and questions there are
npx yoriai replay ministral F20    # check the signatures, fetch the model once (2.1 GB), ask again, compare
```

It ends with `PORTABLE_REPLAY_SAME 1 of 1` or says what differs. Every file it fetches has its SHA-256 in the package, and nothing is sent. It takes a few minutes and about 4 GB of free memory; Gemma 4 E2B needs Node 24. The same in a browser, with nothing to install: [replay.yoriai-ai.com](https://replay.yoriai-ai.com).

## Nothing leaves your machine unless you ask

`measure()` runs the reference implementation in the package, the very file that serves yoriai-ai.com. `measureWithReceipt()` and `yoriai measure ... --receipt` send the input to https://yoriai-ai.com, which records salted hashes of the input and the answer in a public append-only log (yoriai-log-v1, its heads timestamped in Bitcoin) and returns a signed receipt; the package checks the receipt itself, the answer computed again included, and with witness records the service's report on them, computed again with the attestors and enclaves the package pins (WITNESS.md section 13). `npx yoriai verify-receipt answer.json` checks one later.

## Check the package, not us

```
npx yoriai provenance   # the commit the files come from; every SHA-256 checked
npx yoriai selftest     # the repository's own conformance checkers: 120 measurement, 454 log, 213 witness, 54 select and 47 conversion vectors
```

The files under `ref/` are the repository's own, byte for byte. The package adds only `index.js` and `cli.js`. No dependencies, Node 20 or later. Apache-2.0. By YORIAI (Yakumo Co., Ltd.). The Python twin is `pip install yoriai`.
