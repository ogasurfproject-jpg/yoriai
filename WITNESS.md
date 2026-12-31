# yoriai-witness-v1

Which model answered, checked against the provider's own TLS answer.

Model providers do not sign their replies. A record that says "this model answered yes" was, until now, only as good as whoever made the record: YORIAI could have typed the reply, changed it, or put another model's name on it, and nothing in the record would show it. A witness changes who has to be trusted. The call to the provider goes through an attestor, a third party that sits inside the TLS connection. The attestor relays the encrypted bytes and keeps its own copy, checks that the other end holds the provider's certificate, and at the end signs the request (without the API key, which it never sees) and the whole response body. With the record, anyone can check, without trusting YORIAI:

- that the provider's server, `api.anthropic.com` or another provider's API, sent this exact response body;
- that it answered this exact request: the model asked for, the system text and the question;
- which model the provider says answered, as the provider wrote it in that response;
- that the reply YORIAI reads from it is the one in the record, read the way the council reads it.

The protocol is Reclaim Protocol's [attestor-core](https://github.com/reclaimprotocol/attestor-core), version 5.2.0, and the attestor is Reclaim's public one. The record, the checks and the two checkers are YORIAI's.

Two reference checkers follow this document and share no code with the attestor or with each other: `python/yoriai_witness.py` (standard library only) and `js/witness.js` (no dependencies). Keccak-256, secp256k1 key recovery and canonical JSON are written out in both. `vectors/witness-v1.json` holds 234 checks: Keccak-256 hashes, signer recoveries and canonical JSON from outside oracles, 46 records with the verdict of every check, ten reports on witnessed votes (section 10; in the last, of 2026-12-28, a voter answers a question named `constructor` that no signed reply names, which `js/witness.js` called a differing vote and now calls missing, as the Python checker does), 20 records of calls to the measurement service itself (section 12), and, for attestors in an enclave (section 13), 51 SHA-2 hashes and 32 RSASSA-PSS answers from an outside oracle and 41 records. Eleven are real records signed by Reclaim's attestor: the first three (section 7), the four replies counted by the first witnessed council (section 9), and four from the full-size dry run of Issue 2's witnessed path, which name the Bitcoin block they were signed after (section 11). Nine were made against a test machine running attestor-core from source; the other twenty-six each change one thing, so that one check at a time fails, or show a change that must not matter. Two of the records of section 12 are real too: the first two of the live measurement service, signed by Reclaim's attestor. `vectors/check_python.py` and `vectors/check_js.mjs` run them.

Revision of 2026-12-07 (YORIAI 0.16.5): a voter's label and the signed label are compared after the trimming and lower-casing of `yoriai-measure-v2` section 1. Before, the two checkers trimmed different characters (Python also removed U+001C to U+001F and U+0085, JavaScript also U+FEFF). One report fixes this; the earlier vectors did not change.

Addition of 2026-12-07: section 12, records of calls to the measurement service itself, with 17 vectors and a caller that makes such a record. No earlier record or vector changed.

Addition of 2026-12-08: section 13, attestors in an enclave. A record may carry the attestation its attestor sent; its signer then holds when the attestation places that key in an enclave the attestors file lists, and a check named enclave attestation follows check 3. `python/yoriai_enclave.py` and `js/enclave.js` check it; 72 vectors. A record without an attestation is checked exactly as before, and no earlier record or vector changed.

Revision of 2026-12-09: the measurement service reads the listed enclaves from version 0.24.0 (sections 10 and 13), and so does the log's receipt check 10 (LOG.md). No record or vector of this document changed.

Addition of 2026-12-09: the first two real records of the live service, an answer and a refusal (section 12, [`witness/first-run-service/`](witness/first-run-service/)), appended to the vectors. No earlier record or vector changed.

Addition of 2026-12-10: the attestors file lists a second image of YORIAI's attestor, built from commit `3d75faa` of the fork (section 13). The first entry stays, so records signed under the first image hold as before. No record or vector of this document changed.

Addition of 2026-12-10: section 13 checks raw TDX evidence against Intel's root when a record carries it; sections 14 and 15, calls made by an enclave (`ENCLAVE_FETCH.md`) and a judge with attested weights (`ATTESTED_JUDGE.md`), with their checkers and vectors. Neither ran in production then; both have since, the first records being [`records/enclave-fetch-h980799-20261219_20261220/`](records/enclave-fetch-h980799-20261219_20261220/) (2026-12-19) and [`records/attested-judge-1/`](records/attested-judge-1/) (2026-12-24). No earlier record or vector changed.

Revision of 2026-12-09: check 8 (whole body) also asks that the body the attestor extracted is not empty. Before, a record whose extracted body was empty passed it, and failed only at reply read (section 3) or service reply read (section 12), as the record of section 13's earlier image did; no verdict changes. Two vectors were added for it. The checks of every earlier vector are the same, and the earlier checkers fail the two new ones only. The measurement service checks this from version 0.24.1.

Addition of 2026-12-28: a boot of the attested judge (section 15) can carry Intel Trust Authority's token in place of Google's, and its checkers read it under a policy that names Intel's root. No earlier record or vector changed.

Words: MUST and MUST NOT are normative. `keccak256` is Keccak-256 with the original Keccak padding (as Ethereum uses), not SHA3-256.

## 1. How a witness is made

1. The caller opens a WebSocket to the attestor and asks it to open a TCP connection to the provider's API host on port 443. Every byte both ways passes through the attestor, which keeps its own copy.
2. The caller runs TLS with the provider over that connection. The attestor cannot read the traffic.
3. The caller writes the HTTP request so that the attestor can later read all of it except the API key. With TLS 1.3, the caller changes the traffic keys (a TLS KeyUpdate) just before and just after the header that holds the key, and later gives the attestor only the other keys. With TLS 1.2, it proves in zero knowledge what the other parts of the request say.
4. When the response is complete, the caller gives the attestor the keys of the handshake and of the server's traffic, and its own account of the transcript. The attestor:
   - checks that the account matches the bytes it relayed itself, on the host and port it connected to;
   - checks the server's certificate chain for that host, and the handshake;
   - decrypts what it may read, and checks that the request is a `POST` with the URL's path, `Host` header and `Connection: close`, carrying the given body, and that the response status is 2xx;
   - runs the response pattern of the claim over the response; its named groups go into the claim's context;
   - signs the claim.
5. The caller writes the record (section 2), then checks it (section 3) before using it.

`witness/yoriai_witness.mjs` is the caller. It builds each request exactly as the council's `election.py` does, reads the API key where `election.py` reads it, and passes it to the attestor client only as a hidden header. It writes `{{` inside the request as `{\u007b`, which the provider reads as the same text, because the attestor treats `{{name}}` as a template slot.

## 2. The record

```json
{
  "witness": "yoriai-witness-v1",
  "provider": "anthropic",
  "attestor": "wss://attestor.reclaimprotocol.org/ws",
  "claim": {
    "provider": "http",
    "parameters": "<canonical JSON text: url, method, body, headers, responseMatches, responseRedactions>",
    "owner": "0x<address of the requester>",
    "timestampS": 1796375851,
    "context": "<JSON text: extractedParameters.body is the whole response body, and providerHash>",
    "identifier": "0x<keccak256 of provider, parameters and context>",
    "epoch": 1
  },
  "signature": "0x<65 bytes: r, s, v>",
  "signer": "0x<the attestor's address, for reading; checkers recover it themselves>"
}
```

`provider` is one of `anthropic`, `openai`, `gemini`, `xai`, `mistral`, `deepseek`. The claim is the attestor's, as it signed it; `parameters` and `context` MUST be kept byte for byte.

In `parameters`, `body` is the request body as sent, `headers` holds only the public headers, `responseMatches` is the one pattern `\r\n\r\n(?<body>.*)$` (`regex`; the attestor runs it case-insensitively, with `.` matching line ends), and `responseRedactions` is empty, so that the attestor reads the whole response and `body` is all of it, after the blank line that ends the headers. In `context`, `extractedParameters.body` is that body as text, de-chunked.

`owner` is the address of the key that signed the request to the attestor; the attestor checks that signature. YORIAI's requester address is `0x7242ac5cac3822f22e7d435288d59b99b63fcaad`.

## 3. Checking a record

A checker runs these checks in this order and reports each one. A record holds when every check passes.

1. **format**: `witness` is `yoriai-witness-v1`; `provider`, `signature` and the claim's `provider`, `parameters`, `owner`, `context` and `identifier` are strings; `timestampS` and `epoch` are whole numbers from 0 to 2^53 - 1. If not, stop.
2. **identifier**: `keccak256(UTF-8(provider ‖ "\n" ‖ parameters ‖ "\n" ‖ C))` written as `0x` and 64 lowercase hex digits equals `identifier` (compared in lower case). `C` is the context parsed and written again in canonical JSON (RFC 8785: no white space, member names sorted by UTF-16 code units, strings escaped as `JSON.stringify` does); `C` is empty when `context` is. If not, stop.
3. **attestor signature**: let `D` be `I ‖ "\n" ‖ lowercase(owner) ‖ "\n" ‖ timestampS ‖ "\n" ‖ epoch`, where `I` is the identifier computed in check 2 (lower case) and the numbers are in decimal. The digest is `keccak256("\x19Ethereum Signed Message:\n" ‖ n ‖ D)`, where `n` is the length of `D` in UTF-8 bytes, in decimal. Recover the secp256k1 public key from the 65-byte signature (`r`, `s`, `v` of 27 or 28, or 0 or 1) and the digest; its address is the last 20 bytes of `keccak256` of the 64-byte public key. The address MUST be one in `witness/attestors.json`.
4. **parameters**: `parameters` is JSON with a string `url` and a string `method`. If not, stop.
5. **endpoint**: the claim's `provider` is `http`, `method` is `POST`, and `url` is the provider's API (section 4).
6. **no key in claim**: no public header is named `x-api-key`, `authorization`, `x-goog-api-key`, `cookie` or `proxy-authorization` (in any case).
7. **whole request**: `body` is a string with no `{{` in it, and the parameters hold no `paramValues`. The attestor lets hidden bytes stand in a request only where the signed body or URL has a `{{name}}` slot; with none, it read the whole request but the hidden header.
8. **whole body**: `responseMatches` is exactly the one pattern of section 2, not inverted, `responseRedactions` is empty, and the body the attestor extracted with that pattern (`extractedParameters.body` in the signed context) is not empty.
9. **reply read**: the signed body is JSON in the provider's reply shape and names a model (section 4). If not, stop.
10. **request matches**, only when checked against a record that says what was asked: the provider, the model asked for, the system text and the question are those of the signed request.
11. **reply matches**, only when checked against a record that says what was answered: the reply text and the reported model are those read from the signed body.
12. **after block**, only when the parsed context has a member `yoriai`: `yoriai.after_block` is an object whose `height` is a whole number from 0 to 2^53 - 1 and whose `hash` is 64 lowercase hex digits (section 11).

## 4. Providers

| `provider` | `url` | model asked for | model that answered | reply text |
|---|---|---|---|---|
| `anthropic` | `https://api.anthropic.com/v1/messages` | `model` in the request | `model` | the `text` of every `content` part of type `text`, joined |
| `openai` | `https://api.openai.com/v1/chat/completions` | `model` in the request | `model` | `choices[0].message.content` |
| `xai` | `https://api.x.ai/v1/chat/completions` | same | same | same |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` | same | same | same |
| `deepseek` | `https://api.deepseek.com/chat/completions` | same | same | same |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/models/<id>:generateContent`, `<id>` of letters, digits, `.`, `_`, `-` | `models/<id>` from the URL | `modelVersion` | the `text` of every part of the first candidate that is not a thought, joined |

The system text and the question are read from the request the same way: Anthropic's `system` and the first message's `content`; for the OpenAI shape the `system` and `user` messages; for Gemini the first part of `systemInstruction` and of the first entry of `contents`. The reply ID (`id`, or Gemini's `responseId`) is reported for reading.

## 5. Attestors

[`witness/attestors.json`](witness/attestors.json) pins the addresses a checker accepts, each with where and when it was read. On 2026-12-04 Reclaim Protocol listed three attestors at `https://api.reclaimprotocol.org/api/attestors` (read from YORIAI's operator's computer and again from a second network), and its public attestor at `wss://attestor.reclaimprotocol.org/ws` gave its own address at `/address`: `0x244897572368eadf65bfbc5aec98d8e5443a9072`, one of the three. The attestor needed no account.

Another attestor, from Reclaim or anyone else, is added by adding its address with where it was read. A record names its signer, so a reader who trusts only some attestors can count only theirs. An attestor that runs in an enclave and makes a new key at every boot has no address to pin; the file lists its image instead (section 13).

## 6. The caller

```sh
cd witness && npm ci --omit=optional
node yoriai_witness.mjs ask request.json witness.json     # ask once through the attestor
node yoriai_witness.mjs check witness.json request.json   # check again, here in JavaScript
python3 ../python/yoriai_witness.py check witness.json --request request.json   # and in Python
```

`request.json` is `{"provider", "model", "system", "user", "max_tokens"}`. The caller prints what it found: the model asked for and the model that answered, the reply, the signer, whether the signer is pinned and whether it is on Reclaim's list, the time, every check, and how long it took and how much memory it used. It never prints a key. With TLS 1.3 nothing is proved in zero knowledge; a call took 2.8 to 4.4 seconds and at most 215 MB on the operator's computer. Over TLS 1.2 a test call took 11 seconds and 310 MB.

## 7. The first records

[`witness/first-run/`](witness/first-run/) holds the first three, made on 2026-12-04 from YORIAI's operator's computer with the council's own model choice (the smallest of `election.py`'s picks) and the question "Is 7 a prime number?":

| provider | asked for | the provider says it answered | reply |
|---|---|---|---|
| Anthropic | `claude-haiku-5-5` | `claude-haiku-5-5` | `{"answer": "yes"}` |
| OpenAI | `gpt-5.4-mini` | `gpt-5.4-mini-2026-03-17` | `{"answer":"yes"}` |
| xAI | `grok-4.7` | `grok-4.7` | `{"answer": "yes"}` |

All three were signed by `0x244897572368eadf65bfbc5aec98d8e5443a9072`, no API key appears anywhere in them, and both checkers pass every check on each. Reclaim's own code (attestor-core's `assertValidClaimSignatures` and `getIdentifierFromClaimInfo`) agrees on all three signatures and identifiers. Google refused the Gemini request with HTTP 402 (payment required) before any reply. Once the account was paid, the same day, Gemini answered through the attestor in the witnessed council of section 9.

```sh
python3 python/yoriai_witness.py check witness/first-run/witness_anthropic.json --request witness/first-run/request_anthropic.json
```

## 8. What a valid witness proves, and what it rests on

It proves that an attestor pinned in `witness/attestors.json` signed this: through a connection it relayed itself, a server holding a valid certificate for the provider's API host answered this request, sent without the key shown, with this response body.

It rests on these, and on nothing YORIAI says:

- **The attestor does not side with the requester.** An attestor that did could sign anything. This is the trust that remains, moved from YORIAI to a named third party whose address is pinned. Adding attestors run by others narrows it. An attestor in an enclave (section 13) replaces it with trust in an image anyone can rebuild, in the hardware it runs on and in Google: its attestation service and, on AMD SEV without SNP, its hosts.
- **TLS and the public certificate system.** A certificate wrongly issued for the provider's host would mislead the attestor as it would mislead any client.
- **The path between the attestor and the provider.** The requester knows the session keys, so a requester who also controlled the network between the attestor and the provider could pass off its own bytes as the provider's. attestor-core watches public routing announcements (BGP) for this; the requester never chooses that path.
- **What the attestor reads of the request.** It checks the request line, `Host`, `Connection: close` and the whole body; the hidden part holds the key header and is not read. The model asked for, the system text and the question are all in the body.
- **The provider's word for the model.** The model that answered is the provider's statement, carried inside the provider's own TLS response, which the attestor signed. That the provider ran the weights it names cannot be shown from outside; it would take proofs of inference, or attested hardware, offered by the provider itself. `python/yoriai_served.py RECORD` checks, for every witnessed call of a record, that the model the provider names inside its signed reply is the model the request asked for: the same name, the model of Gemini's request path, or OpenAI's dated snapshot of the alias asked for (`gpt-5.5` answered as `gpt-5.5-2026-04-23`). In grounding 60 all 1,440 witnessed calls match (`datasets/grounding-60-en/served_models.json`).
- **The time.** `timestampS` is set by the caller, and the attestor only refuses one more than ten minutes ahead of its own clock; it is not evidence of when the call was made. OpenAI and xAI write their own `created` time inside the signed body. Section 11 gives a time anyone can check: after the Bitcoin block the record names, and before a Bitcoin timestamp of something that commits to the record.
- **What the attestor sees.** It reads the question and the whole answer, never the key. A question that must stay sealed MUST NOT go through an attestor before it may be read. In YORIAI's people sets the questions are published before the AI run; what stays sealed (the authors' intended labels, the program that decides the gold) never goes to a model or to an attestor.
- **One answer each.** A record covers one request and its one response. A retry is another record.

## 9. Witnessed councils

A council run with every call witnessed says so in its signed result (`"witness": "yoriai-witness-v1"`) and in its limits, and its published folder holds the records in `witness/`. In each raw reply record, every attempt that went through the attestor names its witness record (`witness`) and the SHA-256 of the exact question sent (`user_sha256`); a call that was asked again after a reply that did not parse has one record per attempt. Calls are made at most three at a time.

`python/yoriai_verify.py` checks, beside everything it checked before, every attempt that names a witness:

- the record passes the checks of section 3 against the attestors of `witness/attestors.json` (or `--attestors`), with the provider, the model asked for and the system text of the raw record;
- the signed question is the one in the record: its SHA-256 is the attempt's `user_sha256` and, for the first attempt, the record's `user_prompt_sha256`; a later attempt is that question followed by the council's fixed note asking for the format again;
- the signed reply has the attempt's `text_sha256`, and for the last attempt it is the reply the ballot counts, with the same reported model;
- in a witnessed run, every counted reply ends with a witnessed attempt that holds.

A folder checked with its own copy of the verifier uses the run's `witness/attestors.json` and names it; compare it with this repository's list, or pass `--attestors`.

The first witnessed council is in [`records/witnessed-council-20261204/`](records/witnessed-council-20261204/): four models, one each from Anthropic, OpenAI, Google and xAI, answered three easy questions on 2026-12-04, and each counted reply is a record signed by `0x244897572368eadf65bfbc5aec98d8e5443a9072`. Its four records are also among the vectors, with the reports on its votes.

```sh
python3 python/yoriai_verify.py records/witnessed-council-20261204/publish
```

## 10. Witnessed votes at the measurement service

Since YORIAI 0.16.0, `POST https://yoriai-ai.com/measure`, and the MCP tools `measure_effective_voters` and `measure_with_receipt`, take the records with the votes: `"witnesses": {"<voter>": [<record>, ...]}`, at most 360 records, 120 per voter and 64 KB each, for voters that are in `votes`. The numbers of the measurement do not change. The answer adds `witness`, the report that `witnessReport` in `js/witness.js` (and `witness_report` in `python/yoriai_witness.py`) gives for the request's `witnesses` and `votes` and the attestors of `witness/attestors.json` (from version 0.24.0, also the enclaves it lists; section 13):

```json
{
  "method": "yoriai-witness-v1",
  "witnessed_voters": 1,
  "voters_with_records": 2,
  "voters": {
    "<voter>": {
      "records": [{"provider": "anthropic", "held": true, "failed": [], "signer": "0x2448...",
                   "model_requested": "claude-haiku-5-5", "model_reported": "claude-haiku-5-5", "reply_id": "msg_..."}],
      "questions": 3, "matched": 3, "differ": [], "missing": [], "witnessed": true
    }
  }
}
```

For each voter, in the order of the voters' names by Unicode code points:

1. Each record is checked by checks 1 to 9 of section 3 (no record says what was asked, so checks 10 and 11 are not made). `held` is whether all passed, `failed` lists the ones that did not, and the models and the reply ID are read where the checks got that far.
2. The votes in the replies of the records that hold are read: the `votes` object of the JSON between the first `{` and the last `}` of each reply text, string values only. A question takes the label from the first record that has it.
3. Each question the voter voted on, in code point order, is `matched` when the signed label and the voter's label are both strings and the same after the trimming and lower-casing of `yoriai-measure-v2` section 1, in `differ` when they are not, and in `missing` when no signed reply has it.
4. The voter is `witnessed` when it has at least one record, every record holds, it voted on at least one question, and every question is matched.

With `"receipt": true`, the records are part of the committed request and the report part of the committed answer ([LOG.md](LOG.md), section 2), and check 10 of LOG.md section 5 computes the report again with the attestors the checker pins. `compare_panels` does not take records; send each panel to `measure_effective_voters` instead.

The votes of the witnessed council of section 9 were sent this way with its four records and a receipt, on the day YORIAI 0.16.0 went live: the service found all four voters witnessed, and the receipt, entry 2 of the log, is in [`log/witness-receipt/`](log/witness-receipt/).

```sh
python3 python/yoriai_log.py verify log/witness-receipt/answer.json --request log/witness-receipt/request.json
```

What the report shows rests on section 8, and also on this: a voter's labels are compared with the labels the model wrote, so a vote must be recorded as the model gave it (trimming and case aside), and a reply that gives its votes in another shape than a `votes` object leaves them missing.

## 11. When a witnessed call was made

`timestampS` is the caller's word (section 8). Two Bitcoin blocks bound a record from outside.

**After the block the record names.** Before each claim, the caller (`witness/yoriai_witness.mjs`) asks two public block explorers for the newest Bitcoin block, reads its height from the block whose hash it got, and gives the attestor this context:

```json
{"yoriai": {"after_block": {"height": 978738, "hash": "<64 lowercase hex digits>"}}}
```

The attestor keeps the member when it adds `extractedParameters` and `providerHash`, so the block is inside the context that the identifier hashes and the attestor signs (checks 2 and 3), and check 12 reads it. Nothing changes in the request the provider gets. A block's hash cannot be known before the block is mined, so the attestor signed the record after that block. A caller can name an older block, which only loosens the bound; it cannot name a later one. Check 12 does not ask whether the block exists, since anyone can look it up; `python3 python/yoriai_witness.py check <record> --live` asks two explorers whether the block at that height has that hash. A record with no `yoriai` member names no block, and its time stays the caller's word. The report of section 10 does not read the block: it stays with checks 1 to 9.

**Before a timestamp of what commits to it.** In a witnessed council made since YORIAI's council 0.9.3, each ballot also names `witness_sha256`: the SHA-256 of the bytes of the witness record of each call it counts, in the order of the calls. The agent signed the ballot, the result the officer signed holds the Merkle root of the ballots, and `python/yoriai_verify.py` checks every hash against the published record. So a Bitcoin timestamp of the result (OpenTimestamps, as `anchors/` keeps for the issues) shows every counted record existed before that block. At the measurement service, a receipt commits to the records sent with the votes (LOG.md, section 2), and the log's heads are anchored in Bitcoin (LOG.md, section 7).

A counted reply of a witnessed issue was therefore answered after the block its record names and before the block that holds the timestamp of the issue's result. `python/yoriai_verify.py` prints the blocks the counted replies name, and whether every ballot names its records' SHA-256.

## 12. The service witnessed

A receipt (LOG.md) shows what the measurement log recorded. It does not show what the service answered when it gave no receipt: a measurement asked without one, or a request it refused, for which LOG.md section 8 says no receipt is given. A record of this section shows that too. Its call goes to the measurement service itself, through an attestor, as a model provider's call does in section 1; the attestor signs the request and the service's whole answer. Anyone holding the record can then show, without trusting YORIAI, what `yoriai-ai.com` answered to that exact request, refusals included, and after which Bitcoin block (section 11).

The record is that of section 2 with `provider` `yoriai`. Its call is `POST https://yoriai-ai.com/mcp` with a JSON-RPC 2.0 `tools/call` of `measure_effective_voters` or `measure_with_receipt`, whose `arguments` are those of the tool. The service answers a call it refuses with `"isError": true` and the refusal in `structuredContent.error`, in an HTTP 200 answer that the attestor signs like any other. No key is sent: there is none. The attestor reads the votes, as it reads the question in section 8; send only votes that may be read.

A checker runs these checks in this order (`check_service_witness` in `python/yoriai_witness.py`, `checkServiceWitness` in `js/witness.js`):

1. **format**: as section 3, and `provider` is `yoriai`. If not, stop.
2. **identifier** and 3. **attestor signature**: as section 3. A failed identifier stops.
4. **parameters**: as section 3. If not, stop.
5. **endpoint**: the claim's `provider` is `http`, `method` is `POST`, and `url` is `https://yoriai-ai.com/mcp`.
6. **no key in claim**, 7. **whole request** and 8. **whole body**: as section 3.
9. **service reply read**: the signed request body is a JSON-RPC 2.0 `tools/call` of one of the two tools with an object `arguments`, and the signed response body is a JSON-RPC 2.0 response with the same `id` whose `result` has an object `structuredContent` and, when present, a boolean `isError`. If not, stop.
10. With the reference implementation of `yoriai-measure-v2` at hand, the arguments without `receipt` and `publish` are measured again. When the answer is not a refusal, **answer recomputed**: the measured answer equals `structuredContent`, member for member, `tool`, `receipt` and `witness` left out. When it is a refusal, **refusal read** passes and says whether the specification refuses those arguments too, or answers them: the service also refuses for its own limits (30 voters, 120 questions and 20 distinct choices per call, and 5,000 receipts a day in the log), which the specification does not set.
11. **after block**: as check 12 of section 3.

The checkers also say what the service did: answered as the specification answers; answered, not as the specification answers (check 10 fails); refused as the specification refuses; or refused where the specification answers. `python3 python/yoriai_witness.py service RECORD.json` prints the checks and that finding, and ends with `SERVICE_WITNESS_VERIFIED` when every check passes.

`witness/yoriai_service_witness.mjs` makes such a record with the attestor client of section 1:

```
cd witness && npm ci
node yoriai_service_witness.mjs call measure_effective_voters arguments.json record.json   # call once through the attestor
node yoriai_service_witness.mjs check record.json                                          # check again, here in JavaScript
```

`arguments.json` holds the tool's arguments as one JSON object. The caller names the newest Bitcoin block (section 11), writes the record, and checks it at once against the pinned attestors and Reclaim's own list. It asks `measure_with_receipt` once only, even after a failure, since a second try could write a second entry in the log.

It rests on what section 8 lists, but for the provider's word for the model: here the service is the one whose answer is signed. A record of a refusal shows that the service refused that request at that time; it does not show that the service would refuse it again. Of the 20 records of section 12 in `vectors/witness-v1.json`, 18 are signed with test keys and pinned by their addresses. Thirteen were made over the answers of the service's own code run in memory, so that each check can be seen to pass and, one record at a time, to fail. Four were made by `witness/yoriai_service_witness.mjs` through attestor-core run from source on a test machine, over the same code served there, and name that endpoint: an answer, two refusals, and a `measure_with_receipt` whose votes hold `{{`. Two are real (below). The last has the body of the first one's signed context made empty, so that whole body (check 8) fails.

The first real records of the live service are in [`witness/first-run-service/`](witness/first-run-service/). They were made on 2026-12-09 from YORIAI's operator's computer by `witness/yoriai_service_witness.mjs`, through Reclaim Protocol's public attestor, whose address is pinned in [`witness/attestors.json`](witness/attestors.json), against the service at version 0.23.0. Both call `measure_effective_voters`. With three judges and three questions with right answers (`arguments_answer.json`), the service answered as the specification answers; with one judge (`arguments_refusal.json`), it refused as the specification refuses ("votes needs two or more voters"). Both name Bitcoin block 979348 (section 11). They are among the records of section 12 in the vectors, so they are checked on every push:

```
python3 python/yoriai_witness.py service witness/first-run-service/witness_answer.json    # SERVICE_WITNESS_VERIFIED
python3 python/yoriai_witness.py service witness/first-run-service/witness_refusal.json   # SERVICE_WITNESS_VERIFIED
```

## 13. Attestors in an enclave

Section 8 names the trust that remains: the attestor does not side with the requester. A pinned address says who signed, not what program held the key. An attestor run in Google Confidential Space can say more. attestor-core's `tee-attestor` branch attaches to each claim answer a token signed by Google's attestation service (`signatures.claimAttestation`, an `AttestationReport` of type `gcp`): which container image runs, on which confidential hardware, whether debugging is on, and, among its nonces, `attestor_public_key:` and the address of the key the attestor signs with. As published, that branch loads a signing key its operator made, so a token shows where one copy of the key is, not that there is no other. YORIAI's attestor runs an image built from the fork `ogasurfproject-jpg/attestor-core`, branch `yoriai/ephemeral-signing-key`, which creates the key inside the enclave at every boot and never writes, sends or logs it. A token from that image that names a key shows that every signature by that key was made inside that image on that hardware, whenever it was made.

The record keeps the attestation as the attestor sent it, beside the claim it does not sign:

```json
"attestation": {"type": "gcp", "report": "<the token: a compact JWS, header.payload.signature>"}
```

`witness/attestors.json` holds, beside the pinned addresses, `enclaves`, each pinning an image rather than an address:

```json
{
  "kind": "gcp-confidential-space",
  "operator": "<who runs it>",
  "url": "wss://<the attestor>/ws",
  "source": "<the fork commit the image is built from>",
  "image_digests": ["sha256:<the image, rebuilt bit for bit from source>"],
  "audience": "https://reclaimprotocol.org",
  "hardware": ["<the hardware its tokens name, such as GCP_INTEL_TDX>"],
  "root": "confidential_space_root.crt",
  "root_sha256": "148b293821bb0c6a317f413c8ba475814091cb22d49b9e3c94198db8e8f86c39",
  "added": "<date>"
}
```

`root` names a file next to the attestors file: Google's Confidential Space root certificate as Google serves it, at the `root_ca_uri` of `https://confidentialcomputing.googleapis.com/.well-known/attestation-pki-root`. `witness/confidential_space_root.crt` was fetched on 2026-12-08 from YORIAI's operator's computer and from a GitHub runner, the same bytes both times. Its DER has SHA-256 `148b2938…6c39` and SHA-1 `b9512074…2321`, the fingerprint Google prints in its Confidential Space documentation; it is valid until 2034-01-16, and Google rotates it every ten years. An image digest is listed only once the image has been rebuilt bit for bit from the named commit (`deploy/build.sh --verify` in the fork). `witness/enclave_entry.mjs` makes an entry from one record whose token names its signer: it checks the token against the root at its `iat`, requires the given image digest, confidential hardware, debugging off since boot and the `STABLE` image, and prints the entry only if the entry then admits that record. It writes nothing. The entry's `hardware` is only the hardware that record's token names: a record of the same image on other hardware fails until that hardware is added by hand, so the list says what every record the entry admits ran on.

When a record carries `attestation`, check 3 holds if the signer is pinned or the attestation places it in a listed enclave, and a check named **enclave attestation** follows check 3. It must pass: a record whose attestation does not hold fails, even when its signer is pinned. The attestation holds for the signer when:

1. it is an object with a string `type` and a string `report`, and `type` is `gcp`;
2. the report is a compact JWS whose header and payload are JSON objects, with `alg` `RS256`;
3. its `iat` is a number from 0 to 253402300799. What follows is judged at that time, when Google says it issued the token, and not at `timestampS`, which is the caller's word (section 8). The key a token names never leaves the enclave, so a token shows where every signature by that key was made, whenever it was issued;
4. each certificate of the `x5c` header is issued and signed by the next one (its issuer name equal to the next subject name byte for byte, the key identifiers matching, the issuer allowed to sign certificates), with RSA PKCS#1 v1.5 over SHA-256, SHA-384 or SHA-512; the last one is the entry's root, or is issued and signed by it; the root signs itself; every certificate is valid at `iat`, every issuer is a CA and the first is not; every key is RSA of 2048 bits or more, within OpenSSL's limits; and the first certificate's key signs the token;
5. `exp` is present and not before `iat`, `nbf` is not after it, with 60 seconds of slack, and `iss` is `https://confidentialcomputing.googleapis.com`;
6. `aud` is the entry's audience; `eat_nonce` holds `attestor_public_key:` and the signer's address (letter case aside); `swname` is `CONFIDENTIAL_SPACE`; `dbgstat` is `disabled-since-boot`; `hwmodel` is one of the entry's hardware; `submods.confidential_space.support_attributes` holds `STABLE`, the production image; and `submods.container.image_digest` is one of the entry's image digests;
7. the root file is the certificate `root_sha256` names.

**Intel's token.** On Intel TDX the fork's attestor can ask Intel Trust Authority, through the launcher and with the same nonces, for a token about its boot, and serves its tokens at `https://<host>/tee/attestations` as `{"gcp": ..., "ita": ...}`. The Confidential Space launcher makes one verifier client per boot, Google's or, when the VM's metadata names Intel's region and key, Intel's: a real boot gives one of the two tokens, never both (seen on 2026-12-12: the boot with Intel's key served `gcp` null). The form below, both tokens in one record, is checked as written, but no real boot makes it; a boot with Intel's token alone is read under an entry of the Intel kind (below). Intel signs its tokens with a key whose certificate chain it serves as a JSON Web Key Set at `https://portal.trustauthority.intel.com/certs`; the token's header names the key by `kid`, the SHA-384 of the signing certificate in hex, a dot and the algorithm. The record keeps that token and that chain beside Google's token:

```json
"attestation": {"type": "gcp", "report": "<Google's token>",
                "ita": {"report": "<Intel's token>", "x5c": ["<signing certificate>", "<ATS Signing CA>", "<root>"]}}
```

An entry that names Intel's root,

```json
"ita": {"root": "intel_trust_authority_root.crt", "root_sha256": "7091e89e9a17b939edc01f0a87b0c3863f2242299bf3c0ffd5ee4a217ff74f5f", "issuer": "<the iss of Intel's tokens>"}
```

admits a record only if Google's token holds as above and Intel's token holds too, judged at the time Intel issued it (its own `iat`): `ita` is an object with a string `report` and a list `x5c`; the token is a compact JWS whose `alg` is `PS384` (RSASSA-PSS with SHA-384, MGF1 with SHA-384 and a salt of 48 bytes) or `RS256`; `x5c` is a chain to Intel's root under the rules of item 4; its first certificate signs the token, and `kid` is that certificate's SHA-384, a dot and `alg`; `exp`, `nbf` and the 60 seconds as in item 5, and `iss` the entry's `issuer`; the claims of item 6; and the root file is the certificate `root_sha256` names. Every reason it gives starts `ita_`. An entry without `ita` reads Google's token only, and a record's Intel token is then not checked.

`witness/intel_trust_authority_root.crt` is Intel Trust Authority Root CA, the last certificate of the chain Intel serves, written as PEM. Intel's key set was fetched on 2026-12-08 in YORIAI's operator's browser and from a GitHub runner (the lab, `ITA_ROOT_FETCHED`), the same 11,598 bytes both times (SHA-256 `eff21dd1…f269`); the root's DER has SHA-256 `7091e89e…4f5f`, RSA 3072, signed by itself with SHA-512, valid until 2049-12-30. Intel says its tokens for Confidential Space are compatible with Google's; this section holds them to Google's claims. The first real token from Intel, on 2026-12-12 (image `b6027a31`, a boot with Intel as its one verifier), holds against that root under both checkers: RS256, its `kid` in that key set, a chain of three certificates ending at the pinned root, `iss` `https://portal.trustauthority.intel.com`, and `exp` 300 seconds after `iat`. Its claims are Google's, with one difference: `hwmodel` is `INTEL_TDX` where Google's tokens say `GCP_INTEL_TDX` for the same machine. So an entry that names Intel's root and lists `GCP_INTEL_TDX` refuses a real Intel token with `ita_unknown_hardware`; the entry of the Intel kind lists `INTEL_TDX`. `witness/enclave_entry.mjs --ita-root witness/intel_trust_authority_root.crt` makes such an entry from a record that carries both tokens, taking `issuer` from Intel's token once it holds against the root. The witness's scripts keep Intel's token when the attestor serves one that names the record's signer, with the chain Intel serves for its `kid`.

**Intel's token alone.** A boot whose one verifier is Intel Trust Authority has no token from Google. Its records carry

```json
"attestation": {"type": "ita", "report": "<Intel's token>", "x5c": ["<signing certificate>", "<ATS Signing CA>", "<root>"]}
```

and only an entry of the kind `gcp-confidential-space-ita` admits them; that kind admits nothing else, and an entry of Google's kind, even one that names Intel's root, does not read a record of type `ita` (both give `no_enclave`). Such an entry is the entry above with Intel's root in place of Google's: `root` and `root_sha256` name Intel's root certificate, `issuer` the `iss` of Intel's tokens, `hardware` the `hwmodel` they give (`INTEL_TDX`, the default when the entry lists none), and `image_digests`, `audience`, `operator`, `url` and `source` as before. A record admits under it when Intel's token holds as the paragraph above says for Intel's token, and an `x5c` that is not a list is `attestation_shape`. Such a record rests on Intel Trust Authority, its root certificate and the hardware, in place of Google's service and root: not on both. `witness/enclave_entry.mjs` makes this entry from a record of type `ita` (`--root` names Intel's root, by default `witness/intel_trust_authority_root.crt`), and `witness/yoriai_witness.mjs` keeps Intel's token alone, with the certificates Intel serves for its `kid`, when the attestor is listed by its `url` under an entry of the Intel kind, sends no token with the claim and serves one at `/tee/attestations` that names the signer. An attestor not listed so is not asked for one.

Certificates are read strictly: definite and minimal lengths, minimal integers, no extension twice. One that cannot be read so is not accepted. The two checkers are `python/yoriai_enclave.py` (standard library only) and `js/enclave.js` (no dependencies; SHA-2 and RSA written out), called by `check_witness`, `check_service_witness` and `witness_report` and their JavaScript twins, given the enclaves (`load_enclaves` reads them with their roots). The member `enclave` of `vectors/witness-v1.json` holds 51 SHA-2 hashes of NIST's messages and of every length around the padding boundaries, and 32 RSASSA-PSS answers (a 3072-bit key and a 2049-bit one, right and wrong), all from node's OpenSSL, and 56 records, made by `witness/make_enclave_vectors.mjs` with a throwaway certificate chain shaped like Google's, another shaped like Intel's (RSA 3072, certificates signed with SHA-512) and a throwaway attestor key: two records that already hold here (a model's reply and a call to the service), signed again with that key, and tokens that name it, or get one thing wrong each; 19 of them are checked against `enclave_ita`, an entry that names the Intel-shaped root, and 16 carry Intel's token alone or are refused by an entry of the Intel kind, 12 of them checked against `enclave_ita_only`, an entry of that kind. Both checkers must give the listed checks. The vectors keep only the checks, but the two checkers also give the same reasons for refusing, in the same order: on these records, and, when they were written, on 9,000 tokens and 3,000 attestations changed at random, and on 6,000 attestations whose Intel part, or whose entry's, was changed at random.

For a signer it places in an enclave, a record rests on these instead of the first item of section 8, and on the other items as before:

- **Google's attestation service, its root certificate, and the hardware the entry names.** When the entry names Intel's root, a record also needs Intel Trust Authority's token, so a false record needs both Google's service and Intel's to say so, not one of them; the hardware, Intel TDX, is still what both rest on. Intel TDX and AMD SEV-SNP keep the host from reading or changing the enclave's memory, short of flaws in the hardware or its firmware. AMD SEV (`GCP_AMD_SEV`, and `GCP_AMD_SEV_ES`, which also hides the processor's registers) encrypts the memory but does not keep the host from changing it, so an entry that names it also rests on Google's hosts not tampering with the enclave. Google's service reports what was measured at boot.
- **The image.** That the code at the listed commit creates the key inside and never lets it out, and that the listed digest was built from it. Anyone can read that code and rebuild the image.
- **Nothing is revoked here.** If an image were found to let its key out, removing its digest from the list makes every record of it fail, since a record's own time is the caller's word; a Bitcoin timestamp of a record (section 11) shows that it existed before the finding.

The lab on the branch `lab/tee-attestor` runs the fork with the witness's client and a stand-in token, and checks real tokens' shape against the pinned root.

**Evidence checked against Intel's root.** (Since 2026-12-10. Nothing below has been seen on a real record yet: the live attestor serves `evidence_error`, because Google has not turned the evidence on for its machine.)

Google's token says which image ran, on which hardware, with debugging off. Without more, that rests on Google's attestation service alone. On Intel TDX the Confidential Space launcher can also hand the workload its raw evidence: a TD quote signed by the processor's quoting enclave, the firmware's event log (CCEL) and the launcher's own event log (CEL). The fork's attestor asks for it at every refresh, with the same nonces as the tokens, and serves it at `https://<host>/tee/attestations` as `"evidence"`, the launcher's JSON of `VmAttestation`:

```json
"evidence": {"label": "<base64>", "challenge": "<base64>",
             "quote": {"tdxCcelQuote": {"ccelBootEventLog": "<base64>", "celLaunchEventLog": "<base64>", "tdQuote": "<base64>"}}}
```

The launcher serves it only when Google's experiment flag `EnableAttestationEvidence` is on for the VM; otherwise the attestor serves `"evidence_error"` and the tokens as before. The challenge is the UTF-8 of the token's nonces joined by a line feed. The quote's report data is `SHA-512("WORKLOAD_ATTESTATION" || SHA-512(challenge))`, as `computeNonce` in go-tpm-tools `agent/agent.go` (commit `2e7b0ba`) makes it.

`python/yoriai_tdx.py` (standard library only) and `js/yoriai_tdx.js` (no dependencies; SHA-2, ECDSA P-256 and DER written out) hold evidence for a token when:

1. the quote is a TDX quote, version 4 or 5, with an ECDSA P-256 attestation key and Intel's QE vendor ID; bytes after its signature data, if any, are zero;
2. its PCK certificate chain is three certificates, the last one byte for byte the pinned Intel SGX Root CA, each signed by the next with ECDSA P-256 over SHA-256, named as Intel names them (`Intel SGX PCK Certificate`, `Intel SGX PCK Platform CA`, `Intel SGX Root CA`), valid at the time of the check, the two issuers CAs and the PCK certificate not;
3. the root CA CRL is signed by the root and the PCK CRL by the chain's Platform CA, both current, and neither lists a certificate of the chain or of the TCB signing chain;
4. the TCB info and the QE identity, as Intel's PCS serves them, are signed (over their exact bytes) by `Intel SGX TCB Signing`, issued by the pinned root, both current; the TCB info is for the PCK certificate's FMSPC and PCE ID;
5. the attestation key signs the quote's header and TD body; the PCK certificate's key signs the quoting enclave's report, whose report data is the SHA-256 of the attestation key and the QE authentication data;
6. the quoting enclave matches Intel's QE identity (MRSIGNER, ISVPRODID, masked MISCSELECT and attributes) at an accepted TCB status, and the TD's TCB (the PCK certificate's SVNs and PCESVN, the quote's TEE TCB SVN, the TDX module's identity) is at an accepted TCB status in Intel's TCB info. By default only `UpToDate` is accepted;
7. the label is `WORKLOAD_ATTESTATION`, the challenge is the token's `eat_nonce` joined by a line feed, and the report data is the nonce made from it;
8. the TD is not a debug TD (TD_ATTRIBUTES bit 0);
9. the CCEL replays, with SHA-384, to the quote's RTMR0, RTMR1 and RTMR2, and holds no event for RTMR3;
10. the CEL replays to RTMR3, every record's content has the digest it states, it holds only Confidential Space events, none after the launch separator and no image digest twice, and its image digest is the token's `submods.container.image_digest`;
11. when the entry pins them, MRTD and RTMR0..2 are among the entry's values.

Items 1 to 6 follow google/go-tdx-guest `verify.TdxQuote` with collateral and revocation checks on; items 9 and 10 follow go-eventlog's replay and Confidential Space's `extract.ParseCOSCEL`. The checker is stricter than those in three places, each refusing where they accept: nonzero bytes after the quote's signature data, an RTMR with no events that is not zero, and an issuer chain in the PCS headers that is not Intel's under the pinned root.

The root is pinned by its DER's SHA-256, `44a0196b2b99f889b8e149e95b807a350e7424964399e885a7cbb8ccfab674d3`: Intel SGX Root CA, as served at `https://certificates.trustedservices.intel.com/Intel_SGX_Provisioning_Certification_RootCA.cer` on 2026-12-09 at 16:51:56 UTC, the same certificate google/go-tdx-guest embeds and the last one of the chains in the public sample quotes; ECDSA P-256, signed by itself, valid until 2049-12-31. The collateral comes from Intel's PCS without a subscription key: `https://api.trustedservices.intel.com/tdx/certification/v4/tcb?fmspc=<FMSPC>`, `.../tdx/certification/v4/qe/identity`, `.../sgx/certification/v4/pckcrl?ca=platform&encoding=der`, and the root CA CRL at `https://certificates.trustedservices.intel.com/IntelSGXRootCA.der`. A record keeps the collateral it was checked with, so the check can be run again later at the time it was made.

`vectors/tdx-evidence-v1.json` holds 34 cases. Real ones: public quotes from google/go-tdx-guest's test data against Intel's collateral of 2026-12-09 (one passes, one on a 2023 platform is `OutOfDate`), the same quotes changed by one byte, read too late, or against another root, and a 2023 Confidential VM quote with its own CCEL. Test ones: a throwaway root and keys (fixed seeds, for tests only) that re-sign Intel's real names, PCK extension, QE report, TD body, TCB info and QE identity, over a real Confidential Space CCEL and a launcher CEL; one passes and each other changes one thing (a byte of the quote, the nonce, the image, the CEL, the CCEL, the label, the debug bit, an old TCB, expired collateral, a revoked certificate, another root, another pinned firmware or kernel). Both checkers give the same reasons in the same order on these and on 9,000 cases changed at random; go-tdx-guest, go-eventlog and Confidential Space's code, run on the same cases, pass and refuse the same stages, apart from the three places above.

What it shows: that a TD on an Intel TDX processor, whose key Intel certified and whose TCB Intel lists as current at the time of the check, reported these measurements and this report data; that the report data is bound to the token's nonces, among them the signing key's address; and that the launcher's log, which replays to that TD's RTMR3, names the token's image. A false record then needs Google's service and Intel's hardware to agree on it, not Google's service alone.

What it rests on:

- **Intel's processor, its TDX module and quoting enclave, and Intel's root.** A flaw in the hardware, the microcode or the TDX module, or a leak of an attestation or PCK key, could produce a quote for anything. Intel's TCB info is how Intel says which platforms are still trusted; a platform found flawed after a record was checked is not caught by that check.
- **The freshness of Intel's TCB info and CRLs.** They say what Intel knew on the day they were issued. A check is as current as the collateral it used; `nextUpdate` bounds it.
- **The code that measures the image.** Intel's evidence says what was measured, not who measured it. RTMR3 holds the image only because Google's launcher (public source: google/go-tpm-tools, `launcher/`) extends it before it starts the container. Until an entry pins the firmware (MRTD) and the boot chain (RTMR0..2) of the Confidential Space image, a TD that is not Confidential Space could make evidence of the same shape on real Intel hardware, and that the TD is Confidential Space still rests on Google's token. MRTD and RTMR0..2 of each image version are taken from its first record that carries both Google's token and this evidence; the kernel command line the CCEL holds (with the image's dm-verity root hash) is shown beside them.
- **Nothing is checked about the host.** TDX keeps the host out of the TD's memory and registers; it does not keep the host from stopping the TD or refusing to serve it.

**The enclaves listed.** Since 2026-12-08, `witness/attestors.json` lists YORIAI's own attestor; since 2026-12-10 it lists two images of it, each as an entry of its own, because an entry names one source commit. The first entry: YORIAI's own attestor at `wss://attestor.yoriai-ai.com/ws`, operated by Yakumo Co., Ltd. on Google Confidential Space with Intel TDX. Its image, `sha256:ad5453d4bbe9fa2f1fa31ea7a426e69f102f1f866ffc60dbfd5f1045731987b0`, is built from commit `7d2cf6c77cdccc5e95da866a9a6ec6ffcc5c167f` of the fork `ogasurfproject-jpg/attestor-core` (branch `yoriai/ephemeral-signing-key`: upstream attestor-core 5.2.0 with the enclave mode, the signing key made at boot inside the enclave and never stored). The fork's workflow, run 48081205811, built it twice with the same bytes before copying it unchanged to `ghcr.io/ogasurfproject-jpg/attestor-core`. The entry was made by `witness/enclave_entry.mjs` from the record in [`witness/first-run-enclave/`](witness/first-run-enclave/): one question to Anthropic's smallest model, signed by the key the attestor made at that boot, with Google's token about the boot (hardware `GCP_INTEL_TDX`, debugging disabled since boot, issued 2026-12-08T14:38:44Z). The key changes at every boot; the entry pins the image, not a key. The entry does not name Intel's root yet: no token from Intel has been seen. The reference checkers, their command lines, `python/yoriai_verify.py`, `python/yoriai_served.py` and the packages (`verify_witness` and `verify_receipt` in Python, `listedEnclaves` and `verifyReceipt` in npm) read the listed enclaves. So does the log's recomputation of the service's reports (LOG.md section 5, check 10). The measurement service (section 10) reads them from version 0.24.0. Earlier versions read the pinned addresses only: there a record whose signer only an enclave admits fails check 3, and a receipt they gave for such a record fails the log's check 10 for a checker that pins the enclave.

The second entry, added on 2026-12-10, is the image `sha256:673f4170cdec75cab9194add5cc9b12dc2a1c2522120fe85da5d5fbd2a89487b`, built from commit `3d75faafb26d491761f5372d75ec78e19c2a8249` of the same branch, twice with the same bytes. It is the first entry's commit with one change: the attestor also asks the launcher for its raw attestation evidence (`POST /v1/evidence`, with a challenge made from the same nonces as the tokens) and serves it beside the tokens at `https://<host>/tee/attestations` as `evidence`, or, when the launcher gives none, `evidence_error` with the launcher's status and reason. The key, its use, the tokens and what a record carries are the same as in the first image, so a record of either image is checked the same way. The launcher answers that request only when Google turns on its attestation evidence for the machine; until then the live attestor serves `evidence_error` (status 500, `attestation evidence is disabled`), and no raw evidence has been seen from it. This entry was written from the first one with the source, the image digest and the date changed; `hardware` is the hardware Google's token names for the live attestor running this image (`GCP_INTEL_TDX`). No record signed under this image has been published yet, so `witness/enclave_entry.mjs` has not been run on one; when the first is, the entry it prints must equal this one.

```bash
python3 python/yoriai_witness.py check witness/first-run-enclave/witness_anthropic.json --request witness/first-run-enclave/request_anthropic.json
# WITNESS_VERIFIED anthropic said model claude-haiku-5-5 (reply msg_011ChpS1FeDY7FY36onYbpj3)
```

An earlier image of the same fork, `sha256:efa52a8a61f97ed5b603af1ab15dd50509e0209bbb50afa4f87fe1287df96fcf` (commit `765aa04`, built on upstream as of 2026-05-17), ran the same way and signed an empty body for the same question: the 5.2.0 client reveals the chunk framing of the reply and leaves it to the attestor to remove it (upstream #90), which that image did not do, so the body expression matched after the last blank line of the framed bytes. Its record fails **whole body** (from 2026-12-09) and **reply read**, and that image is not listed.

## 14. Calls made by an enclave

Status (2026-12-23): specified, and tested end to end on this repository's vectors and on made-up runs with throwaway keys. Its image is built: `ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:7074777adbf88d81b28e741b877cf0268fef1f008747bf1dc7e5888247dd3f22`, from commit `76864c5a1645ef7d5eb4b3bd0f94c69909c21105` of this repository, built twice with the same bytes by `.github/workflows/enclave-image.yml` (run 48802046773) and listed in `enclave/programs.json`. It is the program's fourth image, the first whose token a reader can check against the pinned root: it asks the Confidential Space launcher for a PKI token, which carries its certificate chain. Two earlier images were listed and taken out before any run: the second (`sha256:076c812bbe8c2b9e1da9f5bc0d7be47edfcf5ea38bc426ba3ec6b2e665479315`, commit `15cf505`) exposed no port, and Confidential Space lets a request in only on a port the image exposes; the third (`sha256:e27805134939ae1b5fac402ddd408188399380cbe562331593d8f05b8540dbba`, commit `0692edb`) asked for the launcher's OIDC token, which carries no chain. Three series of real runs have been made with it, all three published whole: [the first](records/enclave-fetch-h980799-20261219_20261220/) (2026-12-19 and 2026-12-20) closed without being complete, because one OpenAI run never ended; [the second](records/enclave-fetch-h980948-20261221_103018/) (2026-12-21) is the complete series that has to come between and does not count; [the third](records/enclave-fetch-h981144-20261223_133544/) (2026-12-23) counts, and each of its 8 bundles is `WHOLE_RUN_VERIFIED`.

Section 8 names four things a witness of sections 1 to 13 rests on besides the attestor: the path between the attestor and the provider, the public certificate system, the time, and one answer at a time. A record of this section removes the first, narrows the second and third, and replaces the fourth with a whole run.

The call is made by a program of YORIAI's in Google Confidential Space on Intel TDX, not relayed for the requester. At each boot the program makes its own signing key and its own key for sealed secrets, in memory only, and Google's token (and, when the launcher serves it, the raw TDX evidence of section 13) names both by the hash of the keyset. The requester checks that attestation, then seals the provider's API key to that boot and to one provider (HPKE, RFC 9180). The program opens it, connects to the provider over TLS itself, and keeps the TLS keys to itself: the requester never holds them. Before it sends the key, the program checks that the provider's certificate carries Signed Certificate Timestamps of at least two distinct Certificate Transparency logs of the list Chrome publishes, which the image carries. It then signs a record of the request without the key, every byte of the answer, the certificate chain the server sent, and the newest Bitcoin block two explorers agreed on. Each record names the hash of the record before it and a sequence number that counts from the boot, so a record cannot be removed, reordered or added later without the gap showing. A run begins with a record put in the log of LOG.md, and the program makes no call before it has checked a checkpoint, cosigned by a pinned witness (LOG.md section 11), that includes it. The run ends with a record put in the log the same way. The format and the checks are in `ENCLAVE_FETCH.md` (`yoriai-enclave-fetch-v1`).

**What a valid record shows**, to anyone holding the bundle and the policy, without trusting YORIAI:

- that the program of the listed image, on the hardware the token names, made the call itself, to the provider's host, over a TLS session whose keys the requester did not have;
- that the server presented a certificate for that host, signed link by link, valid at the time of the call's block, and publicly logged in two or more distinct CT logs;
- that the request, apart from the key, and the whole answer are the ones in the record;
- that the call was made after the Bitcoin block it names, and not after an earlier record named a later block;
- every call of the run, in order, including those that failed or were refused and those asked again: none can be left out without breaking the chain;
- that the run was in the log, cosigned by a third party, before the first call, so a run that was started and dropped stays visible as a start without an end;
- with a question bundle anchored in Bitcoin before a given block, that the questions asked were those that block selects (`yoriai-enclave-select-v1`), not ones the measurer chose.

**What it rests on:**

- **Google's attestation service and the hardware**, as in section 13, and, when the raw evidence is checked, Intel's root and the freshness of Intel's TCB information (section 13). A flaw in Intel TDX or in its firmware could let a host read the keys.
- **The image.** That the code at the listed commit makes the keys inside, never lets them out, does what this section says in this order, and that the listed digest was built from it. Anyone can read the code and rebuild the image.
- **TLS and the public certificate system, narrowed by CT.** A certificate wrongly issued for the provider's host would still mislead the program, but only one logged in two CT logs passes, so the provider, or anyone watching the logs, can see it. The SCTs show the certificate was logged; they do not show the logs are honest, and the list the image carries is the one of the day it was built.
- **The provider's word for the model**, as in section 8: the answer is the provider's, and which weights produced it is the provider's statement.
- **Bitcoin and two explorers.** A block's hash shows the record was made after that block. The two explorers must agree on the block; if both lied alike, the program would name a block that does not exist, which anyone can see later. The program has no trusted clock: the earliest time is the block, and the latest is when the log's witnesses cosigned the end.
- **The log and its witnesses.** That a run's start and end are in the log rests on the log's key and on at least one pinned witness (LOG.md section 11). A witness that sided with the log could hide a start from some readers.
- **The requester for what it does not run.** A requester can boot the program many times, or start runs and stop them; every start is in the log, and so is every question bundle registered for a series. What this section cannot show is a run made by another program, outside the image: a reader counts the runs in the log, not the ones the requester reports.

Related designs: Town Crier (Zhang et al., CCS 2016) had an SGX enclave call HTTPS sites itself and open sealed credentials inside; this section adds the per-boot chain, the CT check, the cosigned start and end, and the block-selected questions. DECO and TLSNotary prove a TLS session without an enclave; the attestor of sections 1 to 13 is of the proxy kind. Flashbots' attested TLS binds a TLS key made at boot to a TDX quote, as the keyset is bound here. Reclaim Protocol describes a TEE path of its own (https://trust.reclaimprotocol.org/section/tee): its attestor, and the parts that help with the TLS encryption, run in AMD SEV confidential VMs on Google Cloud. Here the program in the enclave is itself the TLS client and holds the session's keys alone.

## 15. Attested weights

Status (2026-12-24): specified, tested end to end on this repository's vectors, and run for the first time on real weights: two open models, each twice, on the 60 questions of grounding 60, by the plan in `enclave/JUDGE_PLAN_1.md` ([`records/attested-judge-1/`](records/attested-judge-1/)). The image is `ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:69613733e1cb3e2f2d890abe841454453a0dcea9f582d238171014cd1195fcf1` (commit `c856d61`, workflow run 51533559506); it holds the plan and the question file. An earlier image (`ghcr.io/ogasurfproject-jpg/yoriai-enclave-judge@sha256:f352e126c80f6d4b7ada119ecb1d611078625d8e3f006833eddfd95362b8f95b`, commit `c493c17`, workflow run 48449794137) was built twice with the same bytes and is not used: it asks the launcher for a token without a certificate chain, and it takes its questions from the operator.

Section 8 says which weights answered is the provider's word. For a model whose weights are published, YORIAI can run the model itself and show which weights answered. A record of this section does that. It does not reach closed models (Claude, GPT, Gemini): their weights cannot be shown from outside until their providers offer a proof of their own.

The model runs inside a program of YORIAI's in Google Confidential Space on Intel TDX (the machine of section 13, on a separate VM). The image holds no weights. It holds a pinned list: for each model, the publisher's URL at a fixed commit, the size, and the SHA-256 that the publisher's own repository states. At boot the program downloads the file, hashes it while writing it, and stops unless the size and the SHA-256 are the pinned ones; nothing else is made before that check passes. It then starts llama.cpp's server, built into the image at a pinned commit, on that file, on the loopback address only, with one slot, no prompt cache and no continuous batching. Only then does it make its keys and ask the launcher for Google's token (and, when the launcher serves it, the raw TDX evidence of section 13) over two values: the hash of its keyset, as in section 14, and `yoriai_weights:` followed by the weights' SHA-256.

Every answer is a record signed with the boot's key, in the per-boot chain of section 14 (sequence number and hash of the record before). The record holds the SHA-256 of the exact bytes sent to the server, of the exact bytes it answered, and of the answer's text, the weights' SHA-256, the hash of the generation setting, and the newest Bitcoin block two explorers agreed on. The generation setting is fixed by the image, not by the client: temperature 0, top-k 1, a fixed seed, a fixed number of threads, and the setting is named in the boot record. A client may send only the messages and a token limit; a request that tries to set anything else is refused. A batch run reads its questions as one file, held in the image and pinned in its policy, records the file's SHA-256, answers every item once in order, and closes with an end record that counts them. The format and the checks are in `ATTESTED_JUDGE.md` (`yoriai-attested-judge-v1`).

**What a valid record shows**, to anyone holding the bundle and the policy, without trusting YORIAI:

- that the program of a listed image, on the hardware Google's token names, held weights whose SHA-256 is the one in the token's nonce, in every answer record, and in the pinned list, so anyone can compare it with the SHA-256 the publisher states;
- that each answer came from the server that program started on that file, through the exact request bytes kept with the record, with the generation setting named in the boot record;
- that the request carried no sampling choice of the client's: what was sent is the fixed setting and the messages;
- every answer of the boot, in order: none can be left out, and in a batch run every item of the recorded question file has one answer;
- that each answer was made after the Bitcoin block it names.

**What it rests on:**

- **Google's attestation service and the hardware**, as in sections 13 and 14, and, when the raw evidence is checked, Intel's root and the freshness of Intel's TCB information, with MRTD and RTMR0 to RTMR2 pinned (section 13: Intel's root alone does not show the launcher was Google's). A boot whose one verifier was Intel Trust Authority carries Intel's token instead (section 13, Intel's token alone), and its records rest on Intel's service in place of Google's.
- **The image and its rebuild.** That the code at the listed commit checks the weights before anything else, starts the server only on the checked file, refuses client settings, and signs what it says; and that the listed digest was built from that code and from llama.cpp at the pinned commit. The image is built to be reproducible (`enclave/README.md`): anyone can rebuild it and compare the digest.
- **llama.cpp.** That the server at the pinned commit runs the model in the file as llama.cpp's public source says. A flaw in it would be a flaw in every answer.
- **The publisher for what the weights are.** The SHA-256 shows which file answered. That the file is the model the publisher describes, trained as it says, rests on the publisher. The file is not redistributed by YORIAI: anyone can fetch it from the publisher and hash it.
- **Repeatability, within limits.** Greedy decoding with a fixed seed, threads, batch sizes and build should give the same text for the same request on the same machine type. llama.cpp does not promise bit-identical results across batch sizes or builds; a different machine type or CPU may give a different text. The record shows what this run answered, not what every run would. Anyone can try: the record carries the bytes that were sent, and `python/yoriai_judge_replay.py` sends them to a server of the reader's own on the publisher's file and compares the texts (`ATTESTED_JUDGE.md`).
- **Bitcoin and two explorers**, as in section 14.
- **The runs YORIAI does not report.** A boot that is started and stopped, or a run on another image, is not in these records. Section 14's log of starts and ends is the way to count them; this section does not yet put the judge's runs in the log.

Related work: Attestable Audits (Schnabl, Hugenroth, Marino, Beresford, arXiv 2506.23706) runs a benchmark with Llama-3.1-8B inside AWS Nitro Enclaves and publishes attested results; this section uses the same idea for one judge of a council and adds the weights' hash in the attestation's nonce, the per-answer chain, the fixed generation setting checked from the bytes sent, and the Bitcoin block. ManaTEE (TikTok, on Intel TDX or AMD SEV) signs a model hash and evaluation script hash under attestation. Google DeepMind's 2026 pilot ran a closed model in Confidential Space so that neither side saw the other's secrets; its aim is confidentiality, not showing which weights answered.

## 16. A processor's own report

Status (2026-12-29): specified, and tested on this repository's vectors, among them a report, its certificates, its rules and Microsoft's statement from a real container of Azure (public test data of 2023), and real reports of three generations of AMD's processors. The first runs of YORIAI's are in `records/attested-judge-6/`: four judges on 29 December 2026, planned in `enclave/JUDGE_PLAN_7.md`.

In sections 13 to 15 a company's service looks at the machine and signs a token. This section has no such service. In a confidential container of Azure (AMD SEV-SNP) the program of section 15 asks the processor itself, over `/dev/sev-guest`, for a report of 1,184 bytes that the processor signs with a key of its own, and puts it in the bundle with three files that Azure lays beside the container:

- `report`: which virtual machine was started (`measurement`), the SHA-256 of the rules it was started under (`host_data`), whether debugging is allowed, the version of the firmware, the number of the chip, and 64 bytes the program chose (`report_data`). They are the SHA-512 of its nonces, one a line: the hash of its keyset (section 14), the SHA-256 of the weights (section 15), and `yoriai_block:` with the hash of the newest Bitcoin block, because a report carries no time;
- `host_certs`: the certificate of this processor's key, and AMD's two above it;
- `security_policy`: the rules, a text that names every layer of the image by its hash, the command, and the settings that may be given. The machine refuses to start anything else. `enclave/judge/aci/read_rules.py` says in words what a text allows;
- `reference_info`: a statement signed by Microsoft (COSE_Sign1) that this `measurement` is its virtual machine for containers, with the machine's version.

`js/yoriai_snp.js` and `python/yoriai_snp.py` check, without a package and without a network: that the certificates end in AMD's root of that generation of processors, whose SHA-256 the policy pins (Milan, Genoa, Turin: `witness/amd_sev_snp.json`), each signed by the next (RSASSA-PSS, 4096 bits); that the processor's key signed the report (ECDSA, P-384), and that its certificate names this chip and this firmware; that debugging and migration are off and that a guest, not the host, asked; that the nonces are the ones in the report; that the rules hash to `host_data` and are pinned; and that Microsoft's statement is signed by the pinned issuer, is not older than the policy allows, and names this `measurement`. `vectors/snp-v1.json` holds both to the same reasons in the same order.

**What it rests on:**

- **AMD's processor, its firmware, and AMD's root key.** A flaw in SEV-SNP, or a leaked key, could let a host read or change what the program does, or sign for a machine that is not there.
- **Microsoft, for one thing**: what is inside the virtual machine that enforces the rules. AMD's signature shows that the machine with this measurement was started with these rules. That this machine keeps them is Microsoft's word, and its code is public (hcsshim).
- **The rules and the image.** That these layers are those of the listed image, which anybody can compute again (`.github/workflows/aci-rules.yml`, or Microsoft's tool), and that the image was built from the listed commit, as in section 15.
- **Bitcoin and two explorers**, as in section 14: the block in the nonces says that the report is not older than that block.
- What section 15 says about llama.cpp, the publisher, and the runs YORIAI does not report.

It does not rest on Google, on Intel, or on an attestation service. A record of this section beside one of section 15 with the same answers leaves no single maker of processors and no single owner of data centers that both depend on.
