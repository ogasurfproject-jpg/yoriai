# A published answer and its badge

[![YORIAI: 1.092 of 8 effective voters](https://yoriai-ai.com/badge/3.svg)](https://yoriai-ai.com/log/published/3)

Entry 3 of the measurement log: round 1 of [grounding 60](../../datasets/grounding-60-en/), the eight models' answers to the 60 items with the people's gold and the people's counts, measured at yoriai-ai.com with `"publish": true` on 2026-12-05 (YORIAI 0.18.0). The entry was made after Bitcoin block 978869. The numbers are those of the dataset's `results.json`: 1.092 of 8 effective voters, worth about 1.191 persons drawn from the 50 people.

| File | What it is |
|---|---|
| `request.json` | what was sent: round 1 of the dataset (votes, the three labels, the people's gold, the people's counts) |
| `answer.json` | the answer, with its receipt; `receipt.published` names the page and the badge |
| `publication.json` | what `GET https://yoriai-ai.com/log/published/3` served |
| `proof.json` | what `GET https://yoriai-ai.com/log/proof/3?size=4` served: the entry in the signed head of the log as it stood just after it |
| `badge.svg` | what `GET https://yoriai-ai.com/badge/3.svg` served |

Check the publication against the live log, as anyone can for a published answer (LOG.md, section 9):

```bash
python3 python/yoriai_log.py published 3 --live https://yoriai-ai.com            # PUBLICATION_VERIFIED
```

Here the votes are public too, so the receipt can also be checked with the request, and the answer is computed again:

```bash
python3 python/yoriai_log.py verify log/badge-example/answer.json --request log/badge-example/request.json --live https://yoriai-ai.com   # RECEIPT_VERIFIED
```
