# yoriai-log-v1

Receipts for measurements, in a public append-only log.

A measurement asked with `"receipt": true` (`POST /measure`, or the MCP tool `measure_with_receipt`) is written to the measurement log of yoriai-ai.com. The answer then carries a receipt, signed with the log's key: the log entry, its position, and the proof that the entry is in a signed head of the log. The entry holds no request and no answer, only salted commitments to them, the method, the version and the time. Anyone holding the request, the answer and the receipt can show anyone else that this exact measurement was made by the service at that time, with that method and version, and that the log has only grown since: the service cannot remove, change or backdate the entry without the change showing against a receipt or a head someone kept. The tree and its proofs are those of Certificate Transparency ([RFC 9162](https://www.rfc-editor.org/rfc/rfc9162), section 2.1).

Two reference implementations follow this document: `python/yoriai_log.py` and `js/log.js`. The file `vectors/log-v1.json` holds 415 checks: canonical bytes, a commitment, the roots of the trees of every size from 0 to 13 with every inclusion and consistency proof in them, the same tree built from stored subtrees as the service keeps it, two signatures, and 13 receipts (valid ones and altered ones) with the verdict of each check. An implementation conforms when it gives the same bytes, hashes and verdicts for all of them. `vectors/check_python.py` and `vectors/check_js.mjs` run them.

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
  "measure_method": "yoriai-measure-v2",
  "version": "0.14.0"
}
```

- `issued_at` is the service's UTC clock, to the second.
- The salt is 16 bytes the service draws at random for each entry. It is written only into the receipt (as 32 lowercase hex digits), so the log cannot be searched for a known request or answer.
- `input_commitment` = SHA-256(salt ‖ canonical(normalized request)). The normalized request holds `votes`, and `options`, `abstain_labels`, `seed` and `gold` as sent when they are present and not `null`, and `reference` with each count cut to its whole part. Other members (`receipt` among them) are left out.
- `output_commitment` = SHA-256(salt ‖ canonical(answer)), where the answer is the measurement's answer without its members `tool` and `receipt`.

The leaf hash of an entry is SHA-256(0x00 ‖ canonical(entry)).

## 3. The tree

The log is the list of its entries' leaf hashes, D[0..n-1], in the order they were added. Its root is the Merkle tree hash of RFC 9162, section 2.1.1: MTH of no leaves is SHA-256 of no bytes; MTH of one leaf is that leaf hash; MTH(D[0..n-1]) is SHA-256(0x01 ‖ MTH(D[0..k-1]) ‖ MTH(D[k..n-1])) for the largest power of two k smaller than n. Inclusion proofs and consistency proofs are those of sections 2.1.3 and 2.1.4, and are verified by the algorithms of sections 2.1.3.2 and 2.1.4.2.

A service MAY keep the tree as its complete subtrees: the subtree of level l and number i covers leaves i·2^l to (i+1)·2^l − 1 and never changes once its last leaf is in. Every root and proof then reads O(log n) of them. `rangeHash`, `rootAt`, `inclusionPathAt`, `consistencyProofAt` and `appendedNodes` in `js/log.js` (and their Python twins) do this, and the vectors check that they give the same roots and proofs.

## 4. Signatures and heads

Signatures are Ed25519 over the canonical bytes of a payload, in the object used by the council records ([SPEC.md](SPEC.md), section 9): `{"alg": "Ed25519", "kid": "ed25519:<first 16 hex digits of SHA-256(public key)>", "public_key": "<base64>", "value": "<base64>"}`. The log's public key is pinned in [`log/key.json`](log/key.json). A log has one key; a new key would be a new log.

- The receipt payload is `{"log", "index", "body", "leaf_hash"}`: the log's name, the entry's position from 0, the entry, and its leaf hash.
- A head is `{"log", "size", "root", "issued_at", "sig"}`, and its payload is the head without `sig`. A head of size s says that the root of the first s entries is `root`. The service signs heads of the current size, and on request of any smaller size.

## 5. Receipts

```json
{
  "log": "yoriai-log-v1", "index": 41, "body": { "...": "the entry" }, "leaf_hash": "<hex>", "sig": { "...": "over the receipt payload" },
  "salt": "<32 hex digits>",
  "inclusion": { "size": 42, "path": ["<hex>"], "head": { "log": "yoriai-log-v1", "size": 42, "root": "<hex>", "issued_at": "...", "sig": { "...": "..." } } },
  "check": { "...": "text for people; nothing checks it" }
}
```

The service signs the receipt and the head of the log as it stands just after the entry is in, so `inclusion.size` is at least `index + 1`. A receipt is checked in this order; the names are the ones both reference implementations print:

1. **format**: `log` and `body.log` and `inclusion.head.log` are `yoriai-log-v1`; `index` is a whole number from 0; `inclusion.size` equals `inclusion.head.size` and is larger than `index`; `leaf_hash`, the head's `root` and every element of `path` are 64 lowercase hex digits; `salt` is 32.
2. **receipt signature**: the signature verifies over the receipt payload. With a pinned key, `sig.public_key` MUST be that key.
3. **leaf hash**: SHA-256(0x00 ‖ canonical(`body`)) equals `leaf_hash`.
4. **head signature**: the head's signature verifies over its payload, under the same rule for the key.
5. **inclusion**: `path` proves `leaf_hash` at `index` in the tree of `inclusion.size` leaves with the head's `root` (RFC 9162, section 2.1.3.2).
6. **input commitment**, when the request is at hand: section 2's `input_commitment` from the request and `salt` equals `body.input_commitment`.
7. **output commitment**, when the answer is at hand: likewise for `output_commitment`.

A receipt is valid when every check made passes. Without a pinned key, checks 2 and 4 only show that the receipt is signed by the key it names.

A valid receipt shows the entry was in the log when the receipt was signed. To show it is still there, get a consistency proof from `inclusion.size` to the current size and verify it against the receipt's head and the current signed head (RFC 9162, section 2.1.4.2): an entry of the older tree is in every tree consistent with it. `python3 python/yoriai_log.py verify answer.json --request request.json --live https://yoriai-ai.com` does all of this.

## 6. The service

- `POST /measure` with `"receipt": true`, or the MCP tool `measure_with_receipt` (the arguments of `measure_effective_voters`): the numbers are the same as without a receipt, and the answer gains `receipt`. A refused request gets no receipt. When the log cannot take the entry, the answer still carries the numbers, and `receipt` holds only `error`. `measure_effective_voters` never writes to the log.
- `GET /log`: the size, the public key, a signed head of the current size, the heads kept (below), the limits and the endpoints.
- `GET /log/head`; `GET /log/entry/<index>`; `GET /log/proof/<index>?size=<size>` (inclusion, with a signed head of that size); `GET /log/consistency?first=<size>&second=<size>` (with a signed head of `second`, by default the current size).
- On each UTC day the log grows, its first receipt keeps a signed head of the log as it stood before (`kept_heads`, the last 30).
- At most 5,000 receipts a day (UTC) and 500,000 entries in this log.
- For each entry the service keeps the entry (section 2) and the tree's subtrees (section 3): no request, no answer, no salt, no address.

## 7. What it does not claim

- A receipt shows which measurement the service made and when it says it made it. It does not show the measurement is right; for that, recompute it from the request with [SPEC.md](SPEC.md).
- `issued_at` is the service's own clock. Heads anchored outside the service (for example with OpenTimestamps) would bound it from above; heads of this log are not anchored yet.
- Like every log of this kind, it shows a rewrite only to someone who kept an earlier receipt or head. Keep yours.
- The service could refuse to log a measurement. It cannot log one and later drop, change or backdate it without the change showing against a receipt or a head that someone kept.
