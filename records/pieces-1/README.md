# One signed answer in pieces

The first answer cut into pieces ([`pieces/`](../../pieces/)): record 81 of `records/attested-judge-3/bundle_ministral-3-3b-q4_k_m.json`, where
Ministral 3 3B says whether a response keeps the rule "Use exactly two sentences" (question F20). The enclave signed the request, the
answer, the tokens and the SHA-256 of all logits. On 2026-12-27 an Apple M3 Pro gave the answer again, the same to the last bit, and
wrote down the numbers between the steps.

| File | What |
|---|---|
| `plan.json` | the steps of the graph as llama.cpp built them, the tables that were kept, how wide a piece is, where each weight is in the model's file, and the tokens |
| `leaves.bin` | the SHA-256 of each of the 13,153 pieces, 32 bytes each, in the order of the tables |
| `answer.json` | which answer this is, the model's file, and the SHA-256 of `plan.json`, `leaves.bin` and the numbers |
| `words.json` | the text of the tokens and the question, for the page. Nothing is checked with it |
| `machines.json` | what other machines found, when it is there |

The numbers themselves, 1.13 GB, are not in this repository. The page hands them out, and `node pieces/trace.mjs` writes them again from the
model's file. 37 of the 38 tokens of the answer had the largest logit of all. One did not: the answer's grammar ruled the largest one out there.

```
node pieces/again.mjs records/pieces-1 work report.json
```

ends with `PIECES_AGAIN_SAME` when the list comes out the same and every piece does.
