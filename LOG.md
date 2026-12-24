# yoriai-log-v1

Receipts for measurements, in a public append-only log anchored in Bitcoin.

A measurement asked with `"receipt": true` (`POST /measure`, or the MCP tool `measure_with_receipt`) is written to the measurement log of yoriai-ai.com. The answer then carries a receipt, signed with the log's key. With the request, the answer and the receipt, anyone can show anyone else, without trusting YORIAI:

- that this exact measurement was made by the service, with that method and version, at that position in the log;
- that the answer is what the specification gives for the request, to the last digit (it is computed again);
- when it was made, from Bitcoin on both sides: after a block the entry names, and before the block that holds the anchor of its head;
- that the log has only grown since, so the entry was not removed, changed or backdated.

The entry holds no request and no answer, only salted commitments to them. The tree and its proofs are those of Certificate Transparency ([RFC 9162](https://www.rfc-editor.org/rfc/rfc9162), section 2.1); the anchors are OpenTimestamps proofs ([opentimestamps.org](https://opentimestamps.org)).

Two reference implementations follow this document: `python/yoriai_log.py` and `js/log.js`. The file `vectors/log-v1.json` holds 454 checks: canonical bytes, a commitment, the roots of the trees of every size from 0 to 13 with every inclusion and consistency proof in them, the same tree built from stored subtrees as the service keeps it, two signatures, 27 receipts (valid ones and altered ones, five of them with witness records, two of these signed by an attestor in a listed enclave, and nine with a publish commitment) with the verdict of each check, 21 published answers (section 9, valid ones and altered ones, seven of them with a publish commitment) with the verdict of each check, and OpenTimestamps proofs: two real ones from `anchors/`, the calendars' answers joined into one proof, and a proof completed with a calendar's answer. An implementation conforms when it gives the same bytes, hashes and verdicts for all of them. `vectors/check_python.py` and `vectors/check_js.mjs` run them.

Addition of 2026-12-24, in force from version 0.26.6 of the service: section 11 pins a seventh witness, by direct arrangement. It does not answer add-checkpoint; its cosignatures reach the log through `POST /log/cosignature`. The checkers of receipts in this repository count them from this date, the packages from the first release after 0.16.8. The enclave fetch program does not yet: `enclave/fetch/policy.json` and the image listed pin the six. Section 11 now also says that the witness network's staging list names the log and that its six witnesses cosign it, which is so since 2026-12-20. No key, check or vector of the log changes.

Addition of 2026-12-11, in force from version 0.26.4 of the service: `enclave/programs.json` lists the enclave fetch program's fourth image in place of its third, which asked the Confidential Space launcher for an OIDC token; that token carries no certificate chain, so it could not be checked against the pinned root. No measurement run was started with the third image; it was booted only to check that it starts. No key, check or vector of the log changes.

Addition of 2026-12-11, in force from version 0.26.3 of the service: `enclave/programs.json` lists the enclave fetch program's third image in place of its second, which exposed no inbound port and so could not be reached in Confidential Space. No measurement run was started with the second image; it was booted only to check that it starts. No key, check or vector changes.

Addition of 2026-12-10, in force from version 0.26.2 of the service: the service also sends its checkpoints to IPng Networks' witness, so it sends to all six pinned witnesses (section 11). Only the URL in `log/witnesses.json` changes; no key, name, check or vector does.

Addition of 2026-12-10, in force from version 0.26.0 of the service: section 12, entries the log takes besides receipts (the start and end of an enclave's run, and a question bundle's plan), in the same tree, so the witnesses' checkpoints cover them. No receipt, head, proof or vector changes.

Revision of 2026-12-10, in force from version 0.25.0 of the service: the log also signs its heads as C2SP checkpoints, with the same key, and asks witnesses of the witness network to cosign them (section 11). A receipt kept with a cosigned checkpoint gains check 12, **witnessed**. `vectors/log-witness-v1.json` holds 37 more checks, made with test keys only. Every earlier vector is unchanged.

Revision of 2026-12-09: receipt check 10 also reads the enclaves listed in the attestors file (WITNESS.md section 13), as the service does from version 0.24.0. A report on records that carry no attestation does not change. Earlier versions of the service read no enclaves, so a receipt one of them gave for a record that only a listed enclave admits fails this check where that enclave is pinned. Every earlier vector is unchanged; the 2 new ones follow them.

Revision of 2026-12-07 (YORIAI 0.16.5): an entry made since version 0.23.0 of the service also carries `publish_commitment`, under a publish salt drawn apart from the salt, and publishing such an entry shows the publish salt and never the salt (sections 2, 5, 8, 9 and 10; receipt check 11). Before, a publication showed the salt, which opened the entry's input commitment to guessing (section 9). Entries made before 0.23.0 are unchanged and publish as they did. Every earlier vector is unchanged; the 14 new ones follow them.

Words: MUST and MUST NOT are normative. Hashes are SHA-256, written as 64 lowercase hex digits. `‖` joins bytes.

## 1. Canonical bytes

The canonical bytes of a JSON value are its JSON text with no white space, object members sorted by the Unicode code points of their names, encoded in UTF-8. Strings are escaped as `JSON.stringify` and Python's `json.dumps(..., ensure_ascii=False)` both do: `"` and `\` with a backslash, U+0008, U+0009, U+000A, U+000C and U+000D as `\b`, `\t`, `\n`, `\f`, `\r`, other characters below U+0020 as `\u00xx` in lowercase hex, and nothing else.

Values MUST be strings without unpaired surrogates, whole numbers from -(2^53 - 1) to 2^53 - 1, `true`, `false`, `null`, arrays and objects. A number is a JSON number, as JavaScript reads it: `3.0` is 3 and `-0` is 0. A number with a fraction, or a larger one, has no canonical bytes, and a measurement that would need them gets no receipt.

This is RFC 8785 (JCS) for these values, except that JCS sorts member names by UTF-16 code units; the two orders differ only for names with characters beyond U+FFFF.

## 2. Entries

An entry is the object

```json
{
  "log": "yoriai-log-v1",
  "issued_at": "2026-12-04T09:17:00Z",
  "input_commitment": "<hex>",
  "output_commitment": "<hex>",
  "publish_commitment": "<hex>",
  "measure_method": "yoriai-measure-v2",
  "version": "0.15.0",
  "after_block": { "height": 978700, "hash": "<hex>" }
}
```

- `issued_at` is the service's UTC clock, to the second. Section 7 bounds it with Bitcoin.
- `after_block`, when present, is the newest Bitcoin block the service saw when it made the entry. A block hash cannot be known before the block is mined, so the entry was made after that block. Entries made when no explorer answered have no `after_block`.
- The salt is 16 bytes the service draws at random for each entry. It is written only into the receipt (as 32 lowercase hex digits), so the log cannot be searched for a known request or answer.
- `input_commitment` = SHA-256(salt ‖ canonical(normalized request)). The normalized request holds `votes`, and `options`, `abstain_labels`, `seed`, `gold` and `witnesses` as sent when they are present and not `null`, and `reference` with each count cut to its whole part. Other members (`receipt` among them) are left out.
- `output_commitment` = SHA-256(salt ‖ canonical(answer)), where the answer is the measurement's answer without its members `tool` and `receipt`. With witness records, the answer includes the service's report on them, `witness` ([WITNESS.md](WITNESS.md), section 10).
- `publish_commitment` = SHA-256(publish salt ‖ canonical(answer)), the answer taken as for `output_commitment`. The publish salt is 16 more bytes the service draws at random for the entry, apart from the salt, and like the salt it is written only into the receipt (`publish_salt`). Publishing the answer (section 9) shows the publish salt and never the salt, so after a publication the input commitment is as hidden as it was before. Entries made since version 0.23.0 of the service carry `publish_commitment`; older entries do not, and publishing one of them shows its salt (section 9).

The leaf hash of an entry is SHA-256(0x00 ‖ canonical(entry)).

## 3. The tree

The log is the list of its entries' leaf hashes, D[0..n-1], in the order they were added. Its root is the Merkle tree hash of RFC 9162, section 2.1.1: MTH of no leaves is SHA-256 of no bytes; MTH of one leaf is that leaf hash; MTH(D[0..n-1]) is SHA-256(0x01 ‖ MTH(D[0..k-1]) ‖ MTH(D[k..n-1])) for the largest power of two k smaller than n. Inclusion proofs and consistency proofs are those of sections 2.1.3 and 2.1.4, and are verified by the algorithms of sections 2.1.3.2 and 2.1.4.2.

A service MAY keep the tree as its complete subtrees: the subtree of level l and number i covers leaves i·2^l to (i+1)·2^l − 1 and never changes once its last leaf is in. Every root and proof then reads O(log n) of them. `rangeHash`, `rootAt`, `inclusionPathAt`, `consistencyProofAt` and `appendedNodes` in `js/log.js` (and their Python twins) do this, and the vectors check that they give the same roots and proofs.

## 4. Signatures and heads

Signatures are Ed25519 over the canonical bytes of a payload, in the object used by the council records ([SPEC.md](SPEC.md), section 9): `{"alg": "Ed25519", "kid": "ed25519:<first 16 hex digits of SHA-256(public key)>", "public_key": "<base64>", "value": "<base64>"}`. The log's public key is pinned in [`log/key.json`](log/key.json). A log has one key; a new key would be a new log. The same key also signs the log's checkpoints (section 11). It signs two kinds of bytes: the canonical JSON of a payload, which starts with `{`, and the text of a checkpoint, which starts with its origin line `yoriai-ai.com/log`. No sequence of bytes is both, so a signature of one kind cannot be taken for a signature of the other.

- The receipt payload is `{"log", "index", "body", "leaf_hash"}`: the log's name, the entry's position from 0, the entry, and its leaf hash.
- A head is `{"log", "size", "root", "issued_at", "sig"}`, and its payload is the head without `sig`. A head of size s says that the root of the first s entries is `root`. The service signs heads of the current size, and on request of any smaller size.

## 5. Receipts

```json
{
  "log": "yoriai-log-v1", "index": 41, "body": { "...": "the entry" }, "leaf_hash": "<hex>", "sig": { "...": "over the receipt payload" },
  "salt": "<32 hex digits>", "publish_salt": "<32 hex digits>",
  "inclusion": { "size": 42, "path": ["<hex>"], "head": { "log": "yoriai-log-v1", "size": 42, "root": "<hex>", "issued_at": "...", "sig": { "...": "..." } } },
  "anchor": { "digest": "<hex>", "ots": "<base64 of an OpenTimestamps proof>", "calendars": ["a.pool.opentimestamps.org", "..."] },
  "check": { "...": "text for people; nothing checks it" }
}
```

The service signs the receipt and the head of the log as it stands just after the entry is in, so `inclusion.size` is at least `index + 1`, and anchors that head (section 6). A receipt is checked in this order; the names are the ones both reference implementations print:

1. **format**: `log` and `body.log` and `inclusion.head.log` are `yoriai-log-v1`; `index` is a whole number from 0; `inclusion.size` equals `inclusion.head.size` and is larger than `index`; `leaf_hash`, the head's `root` and every element of `path` are 64 lowercase hex digits; `salt` is 32. When `body` has `publish_commitment`, it is 64 and `publish_salt` is 32; when it has none, the receipt has no `publish_salt`.
2. **receipt signature**: the signature verifies over the receipt payload. With a pinned key, `sig.public_key` MUST be that key.
3. **leaf hash**: SHA-256(0x00 ‖ canonical(`body`)) equals `leaf_hash`.
4. **head signature**: the head's signature verifies over its payload, under the same rule for the key.
5. **inclusion**: `path` proves `leaf_hash` at `index` in the tree of `inclusion.size` leaves with the head's `root` (RFC 9162, section 2.1.3.2).
6. **input commitment**, when the request is at hand: section 2's `input_commitment` from the request and `salt` equals `body.input_commitment`.
7. **output commitment**, when the answer is at hand: likewise for `output_commitment`.
8. **anchor**, when the receipt has one: `anchor.digest` is the anchor digest of `inclusion.head` (section 6), `anchor.ots` is an OpenTimestamps proof for that digest, and it holds at least one attestation.
9. **answer recomputed**, when both are at hand: the measurement computed again from the request by an implementation of [SPEC.md](SPEC.md) (`python/yoriai_measure.py`, `js/measure.js`) equals the answer, member for member, `tool`, `receipt` and `witness` left out. The specification fixes every digit, so this shows the answer is the right one for the request.
10. **witness recomputed**, when both are at hand and the request has `witnesses`: the report computed again from the request's `witnesses` and `votes` with the attestors and the enclaves the checker pins (`witness/attestors.json`, or `--attestors`; WITNESS.md section 13), by an implementation of WITNESS.md section 10 (`python/yoriai_witness.py`, `js/witness.js`), equals the answer's `witness`. A checker that pins other attestors or enclaves sees this check fail where its pinned ones and the service's differ. Versions of the service before 0.24.0 read no enclaves.
11. **publish commitment**, when the answer is at hand and `body` has `publish_commitment`: section 2's `publish_commitment` from the answer and `publish_salt` equals `body.publish_commitment`.
12. **witnessed**, when the receipt carries `witnessed` (a cosigned checkpoint and a consistency proof, kept with it; section 11) and the checker pins witnesses: section 11's check from the receipt's head. A check that finds no cosigned checkpoint large enough is pending, not failed.

A receipt is valid when every check made passes. Without a pinned key, checks 2 and 4 only show that the receipt is signed by the key it names.

With the service reachable (`python3 python/yoriai_log.py verify answer.json --request request.json --live https://yoriai-ai.com`), three more checks follow:

- **the log only grew**: a consistency proof from `inclusion.size` to the current size verifies against the receipt's head and the current signed head (RFC 9162, section 2.1.4.2). An entry of the older tree is in every tree consistent with it.
- **time anchor**: section 6, completed by asking the calendars and checked against Bitcoin by two block explorers, never by the service.
- **after block**: the block at `after_block.height` has `after_block.hash`.
- **witnessed**: section 11, against the log's newest cosigned checkpoint (`GET /log/checkpoint`) and a consistency proof from the receipt's head to it. `--save-witnessed OUT.json` writes the answer with both in `receipt.witnessed`, so that check 12 can be made later without the log.

## 6. Anchors in Bitcoin

The anchor digest of a head is SHA-256(canonical(head payload)). For every receipt, the service sends the anchor digest of the receipt's head to the public OpenTimestamps calendars (`a.pool.opentimestamps.org`, `b.pool.opentimestamps.org`, `a.pool.eternitywall.com`, `ots.btc.catallaxy.com`) and joins their answers into one OpenTimestamps proof for the digest, `anchor.ots`. Each calendar's answer leads from the digest to a pending attestation: the calendar's promise to put that commitment in a Bitcoin transaction, which it does within hours. The proof is written in the `.ots` format of opentimestamps.org, readable by its tools (`ots verify -d <digest> proof.ots`).

To complete a pending proof, ask the calendar named in each pending attestation for `<calendar>/timestamp/<commitment in hex>` and join its answer at that commitment. A complete proof leads to a Bitcoin block attestation: the message reached there, byte-reversed, is the merkle root of the block at that height. Ask two block explorers (or your own Bitcoin node) for the block at that height and compare. Only operations SHA-256, append and prepend occur; a verifier MUST refuse others, and MUST ask only calendars under `calendar.opentimestamps.org`, `calendar.eternitywall.com` or `calendar.catallaxy.com`.

The proof shows the head, and so every entry in it, existed before that block was mined. The calendars are only messengers: a wrong answer from one cannot lead to a merkle root the block has.

A receipt made while no calendar answered has no `anchor`. Its entry is anchored by any later anchored head: `GET /log/anchor?from=<size>` gives the first anchored head of that size or more, and a consistency proof from the receipt's head to it shows the entry is in it. The verifier does this by itself.

## 7. The time of a measurement

- Not before: the entry names `after_block`, a block it could not know before the block was mined.
- Not after: the anchor of the receipt's head, or of the first anchored head that contains the entry, is in a later block.

Between the two, `issued_at` is the service's word; outside them, nothing depends on it. A calendar puts commitments in Bitcoin within hours, so the window is usually a few hours wide.

## 8. The service

- `POST /measure` with `"receipt": true`, or the MCP tool `measure_with_receipt` (the arguments of `measure_effective_voters`): the numbers are the same as without a receipt, and the answer gains `receipt`. A refused request gets no receipt. When the log cannot take the entry, the answer still carries the numbers, and `receipt` holds only `error`. `measure_effective_voters` never writes to the log.
- `GET /log`: the size, the public key, a signed head of the current size, the heads kept (below), the limits and the endpoints.
- `GET /log/head`; `GET /log/entry/<index>`; `GET /log/proof/<index>?size=<size>` (inclusion, with a signed head of that size); `GET /log/consistency?first=<size>&second=<size>` (with a signed head of `second`, by default the current size).
- `GET /log/anchor/<size>`: the anchor of the head of that size as the calendars answered it; `GET /log/anchor?from=<size>`: the first anchored head of that size or more.
- The MCP tool `verify_receipt` (since 0.19.0) takes a receipt, and optionally the request and the answer, and runs the checks of section 5 on the service with the log's key, then checks that the log there still holds the entry and that its current size only grew from the receipt's head (section 3); it answers with that signed head. It keeps nothing of what it is sent. It shows that the log the service serves agrees with the receipt, not that the service is honest, and it does not complete the anchor: `python/yoriai_log.py verify --live` does both on the holder's own machine.
- The MCP tool `read_measurement_log` (since 0.20.0) gives what `GET /log`, `/log/entry/<index>`, `/log/proof/<index>`, `/log/consistency` and `/log/published` give: with no arguments the size, the key, a signed head of the current size, the newest kept heads and the published answers; with `index` the entry, its leaf hash, its inclusion proof and its publication; with `first` a consistency proof. It writes nothing.
- `GET /log/checkpoint`: the newest checkpoint cosigned by at least one witness (section 11), as `text/plain`; `?size=<size>` one of the newest 30 kept. `GET /log` names the origin, the vkey, the pinned witnesses and how often the service sends. The MCP tool `verify_receipt` also reports `witnessed`.
- On each UTC day the log grows, its first receipt keeps a signed head of the log as it stood before (`kept_heads`, the last 30).
- At most 5,000 receipts a day (UTC) and 500,000 entries in this log.
- For each entry the service keeps the entry (section 2), the tree's subtrees (section 3) and the anchor of its head as the calendars answered it: no request, no answer, no salt, no publish salt, no address. When the receipt's holder publishes the answer (section 9), it also keeps that answer, the salt the publication shows (the publish salt, for an entry with `publish_commitment`) and the time of the publication.

## 9. Publishing an answer

The holder of a receipt MAY publish the answer, to show it to others or to put a badge in a README. The request is never published.

- `POST /log/publish` with the answer as it was kept, `receipt` included (the `answer.json` of section 5). The service reads `receipt.index`. For an entry with `publish_commitment`, it reads `receipt.publish_salt` and publishes only when SHA-256(publish salt ‖ canonical(answer)) equals that `publish_commitment`; it neither reads nor keeps `receipt.salt`. For an older entry, it reads `receipt.salt` and publishes only when SHA-256(salt ‖ canonical(answer)) equals the entry's `output_commitment`. Either way the answer is taken without `tool` and `receipt` as in section 2. Publishing an entry again answers with the publication already made. `POST /measure` with `"publish": true` (which implies `"receipt": true`), or the MCP tool `measure_with_receipt` with `publish: true`, publishes the answer as it is made, and the receipt names the publication in `receipt.published`.
- `GET /log/published/<index>`: `{"log", "index", "published_at", "salt", "answer", "entry", "leaf_hash"}`, with `publish_salt` in place of `salt` for an entry with `publish_commitment`, and with the addresses of its page and its badge and the text to paste into a README; a browser gets the page. `GET /log/published`: the last 30 publications.
- `GET /badge/<index>.svg`: a badge that reads `effective_voters` and `voters` of the published answer, for example `YORIAI | 1.744 of 3 effective voters`. An entry that is not published reads `not published`.

A publication is checked against the log, with the inclusion proof that `GET /log/proof/<index>` gives, in this order; the names are the ones both reference implementations print:

1. **format**: `log`, `entry.log`, the proof's `log` and its head's `log` are `yoriai-log-v1`; `index` is a whole number from 0 and the proof's `index` is the same; the proof's `size` equals its head's `size` and is larger than `index`; `leaf_hash`, the head's `root` and every element of the proof's `path` are 64 lowercase hex digits; `answer` is an object. When `entry` has `publish_commitment`, it is 64, `publish_salt` is 32 and there is no `salt`; when it has none, `salt` is 32 and there is no `publish_salt`.
2. **leaf hash**: SHA-256(0x00 ‖ canonical(`entry`)) equals `leaf_hash`.
3. **head signature**: the proof's head verifies over its payload, under the rule of section 5 for the key.
4. **inclusion**: the proof's `path` proves `leaf_hash` at `index` in the tree of the proof's `size` leaves with its head's `root` (RFC 9162, section 2.1.3.2).
5. **output commitment**: SHA-256(`salt` ‖ canonical(`answer` without `tool` and `receipt`)) equals `entry.output_commitment`. For an entry with `publish_commitment` this check is **publish commitment**: SHA-256(`publish_salt` ‖ the same bytes) equals `entry.publish_commitment`.

`python3 python/yoriai_log.py published <index> --live https://yoriai-ai.com` asks for the proof against the head of size index + 1, makes these checks, and then the three checks of section 5 that need the service: the log only grew, the time anchor and the after block.

A valid publication shows that the service made this answer, at this position in the log, within the time section 7 bounds. It does not show that the answer is right for any request: the request is not published, so only the receipt's holder can compute the answer again (section 5, check 9). Publishing an entry made before 0.23.0 shows its salt, and the salt opens the entry's `input_commitment` to guessing: the answer gives each question's counts, so a vote table can often be found by trying the few tables those counts allow. Publish such an entry only when its votes may be found. An entry with `publish_commitment` shows only its publish salt, which tells nothing of the salt, so its input commitment stays as hidden as before. A publication cannot be withdrawn.

## 10. What a valid receipt proves, and what it rests on

| A valid receipt proves | It rests on |
|---|---|
| The service made this exact measurement (this request, this answer) | Ed25519 with the pinned key; SHA-256 |
| The answer is right for the request | [SPEC.md](SPEC.md), which fixes every digit, and an implementation of it run by the person checking |
| The entry is in the log at its position, and the log only grew since | RFC 9162 proofs against the live log |
| It was made after Bitcoin block `after_block` and before the block of its anchor | Bitcoin's chain, read from two independent explorers or one's own node |
| Its publication (an entry with `publish_commitment`) shows the answer and nothing more of the request than the answer itself tells | SHA-256; the salt and the publish salt drawn apart |
| With check 12: the log that holds the entry is the log the cosigning witnesses saw, so the service did not show this holder a log of its own | Section 11: that the witnesses keep their rule and do not act with the service |

A rewrite of the log shows against any receipt or head anyone kept, and every receipt carries its own anchor, so the person holding a receipt needs nothing else.

## 11. Witnesses

The proofs of section 5 show that the log only grew, as the service shows it to the person checking. They do not show that everyone is shown the same log. A service could keep two logs and show each person the one that agrees with their receipts (a split view); only people who compare their heads would see it. A witness closes this gap. It is a third party that keeps, for each log it follows, the newest checkpoint it has cosigned, and cosigns a new checkpoint only when a consistency proof shows that the new one extends it. A witness that keeps this rule cosigns at most one root for each size of the log, so two people who each hold a checkpoint cosigned by the same witness hold views of one log.

**Formats.** The service follows c2sp.org/tlog-checkpoint@v1.1.0, c2sp.org/signed-note@v1.1.0, c2sp.org/tlog-cosignature@v1.1.0 (Ed25519 checkpoint cosignatures, `cosignature/v1`) and the add-checkpoint call of c2sp.org/tlog-witness@v1.1.0. The request a log sends is the same in tlog-witness v0.1.0, v1.0.0 and v1.1.0; the one difference a log meets is that v0.1.0 and v1.0.0 answer 409 where v1.1.0 answers 422, to a checkpoint of the size already cosigned with another root. The service treats both as a refusal. Of the staging witnesses, TrustFabric's page names tlog-witness@v0.1.0 and the others name c2sp.org/tlog-witness without a version.

- The origin is `yoriai-ai.com/log`. It does not change.
- A checkpoint's text is the origin, the size and the base64 of the root, each on its own line, with no extension lines. The root and the size are those of section 3, so a checkpoint of size s has the root of every head of size s.
- The checkpoint is a signed note under the log's key of section 4, key type 0x01. Its verifier key is `yoriai-ai.com/log+8a8e0406+AexB7KzxgOTGxWx8yf/16o634s6Ose/kDsv6H32w757X`, computed from `log/key.json` (`python3 python/yoriai_log.py vkey`).
- A signature line starts with the character U+2014 and a space, as signed-note fixes.
- A witness's cosignature is a further signature line under the witness's name and key (type 0x04): the 4-byte key id, the time of the cosignature as 8 bytes (seconds since 1970, big-endian) and an Ed25519 signature over `cosignature/v1`, `time <seconds>` and the checkpoint's text. Cosignatures of other kinds (for example ML-DSA-44) are kept by no checker here and are ignored.

**Which witnesses.** The pinned witnesses are in [`log/witnesses.json`](log/witnesses.json): for each, its name, its verifier key, the URL its operator gives for add-checkpoint, and the page and the SHA-256 of the page the key and the URL were read from. They are the witnesses of the witness network's staging table (witness-network.org) that follow the list the log asked to be on, and one witness by direct arrangement (below). The witness network has no production table yet. The list changes only with this file; a witness's key is never changed in place.

**How many can cosign.** Seven witnesses are pinned: the six of the witness network's staging table, and one by direct arrangement that posts its cosignatures to the log. From version 0.26.2 of the service each of the six has an add-checkpoint URL, and the service sends to all six; before, IPng Networks' page named its witness `https://krabbel.ct.ipng.ch/` without the add-checkpoint path, and the service sent it nothing. The URL pinned now is that one with `add-checkpoint`, as tlog-witness puts it, and it answers a GET with 405 (it takes POST). The staging table (2026-12-10) names two lists: all six witnesses follow `log-list-10qps-4klogs.1`, and five of them, all but GDB Security's, also follow `log-list-100qps-40klogs.1`. So while the log is on the first list, at most six can cosign; on the second list alone, at most five. Each of the six cosigns only while its operator's list names the log. The first list has named it since 2026-12-18, the second does not, and all six cosign it: the records in `records/` carry lines of four of them from 2026-12-19 08:17 UTC on, and lines of all six from 2026-12-20 02:17 UTC on. The seventh follows no list.

**A witness by direct arrangement.** From 2026-12-24, a seventh witness is pinned: `sencor.ai/yoriai-witness`, verifier key `sencor.ai/yoriai-witness+8bba52b2+BAWptzGctzdbd4IWTlggxeqF3StZpHIXeo2fD9pl9KQT`, run by Sencor AI (https://sencor.ai; the same key line is published at https://sencor.ai/keys/yoriai-witness.vkey). It is not on the witness network's tables; its operator and the operator of this service agreed on it directly (2026-12-15). It does not answer add-checkpoint: it takes the request of `GET /log/witness-request`, checks and cosigns it with its operator's own automated system, and posts its line to `POST /log/cosignature` (below), when the operator of this service asks, and through the hours set for the day of a run. Its cosignatures therefore come later and less often than those of a witness that answers add-checkpoint, and none may come for a while. A checkpoint that carries its line is *Cosigned by [Sencor AI](https://sencor.ai)*, the words its operator chose. Its operator is also a trial user of this service and has held a copy for another test run by the operator of this service. In return, as agreed with its operator before it was pinned, the operator of this service takes on three things, none of them started yet: to recompute the operator's published test vectors each night on its public interop board, to monitor the operator's judge panel for twelve months free of charge, and to write up a run against the nine items of the operator's first review. No money is paid for the role. It is run by someone other than the service, but it is not without ties to it; a reader who wants only witnesses with no such tie can count the others, since the checker names every cosigner. One cosignature of a pinned witness is still enough for **witnessed**, as below; a reader may ask for more.

**What the service does.** Once an hour a scheduled run, apart from every request, signs a checkpoint of the log's current size and sends it to each pinned witness that has an add-checkpoint URL, with a consistency proof from the size that witness last cosigned. It sends to a witness only when the log has grown since that witness last cosigned it, and at most once an hour. While a witness answers 403 or 404 (it does not know the log yet), it tries that witness at most once a day. On 409 it makes a proof from the size the witness gives and sends once more. It keeps the cosignatures that verify under the pinned keys, merges those of one size into one note, and keeps the newest 30 checkpoints. Nothing in a measurement or a receipt waits for a witness or depends on its answer.

**Cosigning by hand.** A witness may also cosign without a server of its own. `python/yoriai_log_cosign.py` keeps the witness's state (the size and the root it last cosigned) in a file. Given what the log would send by add-checkpoint, it checks it as a witness must: the origin, the log's signature under the verifier key above, base64 in its canonical form, and the consistency proof from its state; it never cosigns a second root for a size it has cosigned. It then prints one cosignature line, signed by openssl or by any Ed25519 tool of the witness's own; the program never reads the key. It writes its new state before it signs, so a run that stops can be done again with the same request. From version 0.26.5 of the service, `GET /log/witness-request?old=<size>` gives that request (a checkpoint of the log's current size, signed when asked, with the consistency proof from the size given, empty when it is the current size), and `POST /log/cosignature?size=<size>` takes the line. A line counts only when it verifies under the key of a pinned witness for the checkpoint of that size; it is then merged into the kept checkpoint of that size, as an answer to add-checkpoint is, and nothing changes otherwise. A line whose time is more than 300 seconds after the service's clock, or before the time the service holds for the last entry of that size (to the second for a receipt, to the day otherwise), does not count. The service keeps one line of a witness for a size, the first that counted. A pinned witness that cosigns by hand has no add-checkpoint URL in `log/witnesses.json`, and the hourly run sends it nothing. The check below does not change: a cosignature is checked the same way however it reached the log.

**The check (receipt check 12, and `verify --live`).** Given a receipt's head (size s, root r), a checkpoint and a consistency proof, the receipt is:

- **witnessed** when the checkpoint's origin is `yoriai-ai.com/log`; the log's signature verifies under the verifier key above; every signature line that has the name and key id of a pinned witness verifies, and at least one does; its size n is at least s; and the proof shows that the tree of size s with root r extends to the checkpoint (RFC 9162, section 2.1.4.2). The checker prints the names of the witnesses that cosigned and their number.
- **pending** when there is no checkpoint of size s or more, or it has no cosignature of a pinned witness. This is like an anchor that Bitcoin has not taken yet: not a failure.
- **failed** when the origin differs, the log's signature is missing or does not verify, a line under a pinned witness's name and key id does not verify, or the consistency proof does not verify.

A signature line whose name or key id is not a pinned witness's is ignored, as signed-note says. A checker MUST reject base64 that is not in its canonical form (signed-note@v1.1.0); `golang.org/x/mod/sumdb/note` reads it leniently, and this is the one place where the vectors and that library differ.

**What a witnessed receipt shows, and what it rests on.**

- It shows that the witnesses named saw this log grow to the checkpoint's size, and that the receipt's entry is in it. If the service showed this holder a log of its own, each witness named would have had to cosign two different roots for one size, against its own rule.
- It rests on the witnesses: that each keeps its rule and its state, and that none of them works with the service against the people checking. The witnesses here are run by others than the service. The operators of the first six say on their own pages how they run them, and those six are on the witness network's staging table, which says its witnesses try to keep things stable but cannot promise much. How the seventh is run, and what ties its operator has to this service, is said above.
- The witnesses may stop, lose their state or change their keys. A checkpoint they cosigned before stays checkable with the keys pinned at the time.
- The time of a cosignature is the witness's clock. It says the witness had seen the checkpoint by then; Bitcoin (section 7) remains the bound that does not rest on any clock.
- One cosignature is enough for **witnessed**; the checker says how many there are, and a person may ask for more.
- It does not show that the entries are true, or anything about a measurement beyond sections 5 to 10.

## 12. Entries besides receipts

From version 0.26.0, the log also takes two kinds of entry that are not measurements. They go into the same tree as the receipts, so a checkpoint the witnesses cosign (section 11) covers them, and a reader can show that a run's start was in the log, cosigned by a third party, before the run's first call. Each has a member `kind`, which no receipt's entry has; the leaf hash is that of section 2, SHA-256(0x00 ‖ canonical(entry)). `vectors/log-entries-v1.json` holds one entry of each kind with its canonical bytes and leaf hash.

**enclave-fetch**: `{"log": "yoriai-log-v1", "kind": "enclave-fetch", "phase": "start" or "end", "boot", "seq", "record_sha256"}`, the start or the end of a run of the enclave fetch program (ENCLAVE_FETCH.md, section 4). `POST /log/enclave` takes `{entry, boot, record, attestation}`: the entry, the program's boot record, the `run_start` or `run_end` record the entry names, and the boot's attestation (Google's token, and the raw TDX evidence when the boot record names it). The service appends the entry only when:

1. the boot record is the boot's first record, its id is the hash of its keyset, and the record is a later record of that boot of the kind the phase names;
2. the entry is the one the record gives;
3. both records are signed by the boot's signing key;
4. the token is the one the boot record names, and it places the boot's keyset in an image of a program listed in `enclave/programs.json` (the checks of ENCLAVE_FETCH.md section 6, attestation: Google's root, the audience, the keyset's nonce, Confidential Space, debugging disabled since boot, the hardware, the stable image, the image digest);
5. when the boot record names raw evidence, the evidence is the one it names and holds for that token against Intel's root (`witness/intel_sgx_root_ca.der`; WITNESS.md section 13), with Intel's collateral read from Intel's public service at that time.

**question-plan**: `{"log": "yoriai-log-v1", "kind": "question-plan", "plan_sha256", "bundle_sha256", "selection", "signer"}`. `POST /log/plan` takes `{plan, sig}`, a plan `{"format": "yoriai-question-plan-v1", "bundle_sha256", "selection": {"method", "height", "k"}, "note"?}` and a signature of LOG.md's form over its canonical bytes by a key listed in `log/plan_keys.json`. A plan in the log before the run shows which question bundle and which selection a series of runs was fixed to, so a measurer cannot anchor several bundles and run only the one that suits it without the others showing. A plan counts for a run only when a checkpoint holding it was cosigned by the pinned witnesses at least two hours and ten minutes before the time of the selection block, its `note` names the run config that fixes the run's calls (`yoriai-run-plan-v1 sha256:<hex>`; the entry does not repeat the note, its `plan_sha256` covers it), and every earlier plan whose block has come belongs to that run config, was logged too late to be used, or belongs to an earlier series that was closed before the run config's first plan, the newest of them complete (ENCLAVE_FETCH.md section 6, plan_logged, earlier series, series and run_config). One log serves one series after another: a series is closed by running every plan of it on every provider to an end in the log, and two series cannot be open at once: a stamp alone shows nothing until it is published, and the witnesses' rule of one root for each size (section 11) is what makes every plan public in the one log before its block. The log keeps only its newest 30 cosigned checkpoints, so the measurer keeps the one that holds the plan, and the run's bundle carries it.

The same entry sent again answers with the index it already has. Entries of these two kinds count against their own limit, 200 a UTC day, not against the receipts'. `GET /log/inclusion?index=<i>&size=<size>` answers as `GET /log/proof/<i>?size=<size>`. `GET /log/entry/<i>` shows any entry. An entry of these kinds is not a measurement and is never published (section 9).

From version 0.26.1, `enclave/programs.json` lists an image of the enclave fetch program (its fourth image, added 2026-12-11; the second, listed from 0.26.1, was taken out in 0.26.3 and the third, listed from 0.26.3, in 0.26.4, each before any run), so the service takes that image's run starts and ends, and `log/plan_keys.json` names one plan key (added 2026-12-10), so the service takes plans signed by it.

What it rests on, beyond sections 10 and 11: that the service checks what it says before appending, which anyone can check again afterwards from the bundle (ENCLAVE_FETCH.md section 6); and Google's attestation service, Intel's root and the listed images, as in WITNESS.md sections 13 and 14. An entry shows that its record existed when the entry was appended; it says nothing about the run's other records, which the bundle carries. A run's end entry fixes every record of the run back to its start, since each record names the hash of the one before it; so the records of an earlier run of the same plan can be shown from its end entry alone (ENCLAVE_FETCH.md section 6, series).
