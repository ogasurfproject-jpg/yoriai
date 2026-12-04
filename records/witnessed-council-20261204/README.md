# A witnessed council, 2026-12-04

Four AI models, one from each of Anthropic, OpenAI, Google and xAI, answered three easy yes-or-no questions once each. Every call went through Reclaim Protocol's public attestor ([`WITNESS.md`](../../WITNESS.md), `yoriai-witness-v1`), so every counted reply is the provider's own TLS answer, signed by the attestor, with the model the provider names in it:

| agent | provider | asked for | the provider says it answered | votes |
|---|---|---|---|---|
| A1 | Anthropic | `claude-sonnet-5-5` | `claude-sonnet-5-5` | yes, no, yes |
| A2 | OpenAI | `gpt-5.5` | `gpt-5.5-2026-04-23` | yes, no, yes |
| A3 | Google | `models/gemini-3.1-pro-preview` | `gemini-3.1-pro-preview` | yes, no, yes |
| A4 | xAI | `grok-4.7` | `grok-4.7` | yes, no, yes |

The questions are there to show the record end to end, so the numbers say nothing about the models: the four agree on all three, and the council holds 1.000 independent judgement.

## Check it yourself

From the root of this repository, Python 3.9 or later, standard library only, no network:

```bash
python3 python/yoriai_verify.py records/witnessed-council-20261204/publish
```

It checks every signature of the record (the officer's on the result, the owner's on each agent, each agent's on its ballot), reads every vote again from the raw replies, recomputes every number, and, because the result says the run is witnessed, checks each counted reply against its witness record: the attestor's signature (against [`witness/attestors.json`](../../witness/attestors.json)), the provider's API, the whole request without the key, the whole response, and that the reply and the model in the record are the signed ones. It ends with `VERIFY_ALL_PASS`. The record's own copy of the verifier, `publish/yoriai_verify.py`, does the same with the record's copy of the attestor list, and says which list it used.

## The same votes at the measurement service

The four ballots' votes were sent with their witness records to `https://yoriai-ai.com/measure` with a receipt ([`log/witness-receipt/`](../../log/witness-receipt/)). The service found every record holding and every vote the one in a signed reply (`witnessed_voters` 4 of 4), and the receipt, entry 2 of YORIAI's measurement log, commits to the records and to that report:

```bash
python3 python/yoriai_log.py verify log/witness-receipt/answer.json --request log/witness-receipt/request.json
```

It ends with `RECEIPT_VERIFIED`, after `answer recomputed` and `witness recomputed`: the report computed again with the attestors this repository pins. With `--live https://yoriai-ai.com` it also finds the receipt's anchor in Bitcoin block 978741 (2026-12-04 10:53 UTC), so the log holding the entry existed by then; the completed OpenTimestamps proof is [`log/witness-receipt/proof.ots`](../../log/witness-receipt/proof.ots).
