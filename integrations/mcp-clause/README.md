# Two agents agree on a clause, and check a ruling, over MCP

The MCP server at `https://yoriai-ai.com/mcp` has three tools for clauses ([CLAUSE.md](../../CLAUSE.md), yoriai-clause-v1):

- `write_clause`: a clause, the text of clause.json and its fingerprint. With `clause_json` in place of the fields it reads a clause you received.
- `write_dispute`: from the clause and what each side says, statements.json, question.json, their fingerprints, and the one line that asks the clause's judges on your own computer.
- `check_ruling`: from clause.json, statements.json, record.json and ruling.json, whether the ruling follows: `RULING_FOLLOWS`, `RULING_DIFFERS` or `COUNCIL_DIFFERS`.

All three are read-only and free, need no key and run no model. They compute with [`portable/clause.mjs`](../../portable/clause.mjs) and [`portable/council.mjs`](../../portable/council.mjs) of this repository, byte for byte; the server serves the bytes it runs at `https://yoriai-ai.com/clause/clause.mjs` and `/clause/council.mjs`, with their SHA-256 in the header `x-content-sha256`.

**What you send passes through the service and is not kept**: nothing is stored or logged. For a text that should not leave your machine, run `npx yoriai clause` on your own computer, or use https://clause.yoriai-ai.com, a page that runs in the browser alone. The tools give the same bytes as both.

**What this is not**: not a court and not arbitration. It checks no facts. The judges make mistakes: in two trials of 60 questions with known answers the four small ones decided 39 and 35, and were right on 28 and 32. It is not for decisions about people. If money or rights depend on it, ask a lawyer.

## The conversation

Two agents, one for a buyer and one for a seller, each with its own MCP client connected to `https://yoriai-ai.com/mcp`. Below are only the JSON-RPC requests and responses, as they came from the server; long texts that appear again are replaced by a note in angle brackets. The record in step 5 is made up for this example: no judge was asked.

### 1. The buyer's agent writes the clause

Both agents have agreed on the terms in their own words. The buyer's agent puts them into a clause; `judges` is left out, so the clause names the four small judges.

Buyer agent, request:

```json
{
 "jsonrpc": "2.0",
 "id": 1,
 "method": "tools/call",
 "params": {
  "name": "write_clause",
  "arguments": {
   "title": "Labelled images",
   "parties": {
    "buyer": "The buyer",
    "seller": "The seller"
   },
   "agreed": "The seller delivers 500 photos, each with one label: cat, dog or other, in one CSV file, by 1 March 2027. At least 490 of the labels are right when the buyer checks them by hand.",
   "question": "Did the seller deliver what was agreed?",
   "purpose": "A label counts as right when the photo shows what the label says.",
   "options": {
    "kept": "The seller delivered what was agreed.",
    "broken": "The seller did not deliver a part of what was agreed."
   },
   "outcomes": {
    "kept": "The buyer pays the whole price within 7 days.",
    "broken": "The seller corrects the labels within 14 days, and the buyer pays then."
   },
   "undecided": "The two sides share the cost of a person they both name, who checks 100 photos."
  }
 }
}
```

Response:

```json
{
 "jsonrpc": "2.0",
 "id": 1,
 "result": {
  "content": [
   {
    "type": "text",
    "text": "<the same object as structuredContent, as text>"
   }
  ],
  "structuredContent": {
   "clause_sha256": "db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6",
   "clause_json": "{\n \"format\": \"yoriai-clause-v1\",\n \"title\": \"Labelled images\",\n \"parties\": {\n  \"buyer\": \"The buyer\",\n  \"seller\": \"The seller\"\n },\n \"agreed\": \"The seller delivers 500 photos, each with one label: cat, dog or other, in one CSV file, by 1 March 2027. At least 490 of the labels are right when the buyer checks them by hand.\",\n \"question\": \"Did the seller deliver what was agreed?\",\n \"purpose\": \"A label counts as right when the photo shows what the label says.\",\n \"options\": {\n  \"kept\": \"The seller delivered what was agreed.\",\n  \"broken\": \"The seller did not deliver a part of what was agreed.\"\n },\n \"outcomes\": {\n  \"kept\": \"The buyer pays the whole price within 7 days.\",\n  \"broken\": \"The seller corrects the labels within 14 days, and the buyer pays then.\"\n },\n \"undecided\": \"The two sides share the cost of a person they both name, who checks 100 photos.\",\n \"judges\": [\n  {\n   \"name\": \"ministral-3-3b-q4_k_m\",\n   \"maker\": \"Mistral AI\",\n   \"url\": \"https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512-GGUF/resolve/eb599d408350ea2bb60452cb86be7c7b2fc28227/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf\",\n   \"size\": 2147023008,\n   \"sha256\": \"9ed150d4367e68df0ac8e1540f6ddc65b42d0ee26378329d1ecbca60f93fc5f8\",\n   \"module\": \"mt32\",\n   \"wasm_sha256\": \"8115289c24f154c1b902513fc3a134f646e2f98e38303c85b32e6a22a8552d1a\"\n  },\n  {\n   \"name\": \"granite-4.2-3b-q4_k_m\",\n   \"maker\": \"IBM\",\n   \"url\": \"https://huggingface.co/ibm-granite/granite-4.2-3b-GGUF/resolve/c40945d71cd90f249a56985e8155551a9188dc30/granite-4.2-3b-Q4_K_M.gguf\",\n   \"size\": 2244011552,\n   \"sha256\": \"e0406663965846ae22a403456eb826ccce5f450840491f71952f18a7cb78e7d5\",\n   \"module\": \"mt32\",\n   \"wasm_sha256\": \"8115289c24f154c1b902513fc3a134f646e2f98e38303c85b32e6a22a8552d1a\"\n  },\n  {\n   \"name\": \"qwen3-4b-q4_k_m\",\n   \"maker\": \"Alibaba\",\n   \"url\": \"https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf\",\n   \"size\": 2497280256,\n   \"sha256\": \"7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5\",\n   \"module\": \"mt32\",\n   \"wasm_sha256\": \"8115289c24f154c1b902513fc3a134f646e2f98e38303c85b32e6a22a8552d1a\"\n  },\n  {\n   \"name\": \"gemma-4-e2b-qat-q4_0\",\n   \"maker\": \"Google\",\n   \"url\": \"https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf\",\n   \"size\": 3349516256,\n   \"sha256\": \"fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634\",\n   \"module\": \"mt64\",\n   \"wasm_sha256\": \"2be6f010378ee53c9f58e869a0a8204a98b88f13e103da3c5884e9b30f02fb38\"\n  }\n ]\n}\n",
   "read": "Labelled images: The buyer and The seller, 4 judges\n  kept: The buyer pays the whole price within 7 days.\n  broken: The seller corrects the labels within 14 days, and the buyer pays then.\n  no decision: The two sides share the cost of a person they both name, who checks 100 photos.\n  judge ministral-3-3b-q4_k_m, 9ed150d4367e68df: the judge this program knows by that name\n  judge granite-4.2-3b-q4_k_m, e0406663965846ae: the judge this program knows by that name\n  judge qwen3-4b-q4_k_m, 7485fe6f11af2943: the judge this program knows by that name\n  judge gemma-4-e2b-qat-q4_0, fa401b55b07ee70a: the judge this program knows by that name\nCLAUSE db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6",
   "judges": [
    "ministral-3-3b-q4_k_m",
    "granite-4.2-3b-q4_k_m",
    "qwen3-4b-q4_k_m",
    "gemma-4-e2b-qat-q4_0"
   ],
   "judges_not_known": [],
   "next": "Send clause_json to the other side. It calls write_clause with clause_json and has to get the same clause_sha256; then both keep the file, or at least the fingerprint. On your own computer: npx yoriai clause read clause.json gives the same fingerprint.",
   "kept": "nothing: this text was not stored or logged",
   "honest": "This is not a court and not arbitration: it checks no facts, the judges make mistakes (in two trials of 60 questions with known answers the four small ones decided 39 and 35, and were right on 28 and 32), and it is not for decisions about people."
  },
  "isError": false
 }
}
```

### 2. The seller's agent checks the fingerprint

The buyer's agent sends `clause_json` to the seller's agent, as text. The seller's agent reads it with the same tool and compares the fingerprint with the one the buyer's agent sent along. They are the same, so both hold the same clause; each keeps the file, or at least the fingerprint, with the agreement.

Seller agent, request:

```json
{
 "jsonrpc": "2.0",
 "id": 2,
 "method": "tools/call",
 "params": {
  "name": "write_clause",
  "arguments": {
   "clause_json": "{\n \"format\": \"yoriai-clause-v1\",\n \"title\": \"Labelled images\",\n \"parties\": {\n  \"buyer\": \"The buyer\",\n  \"seller\": \"The seller\"\n },\n \"agreed\": \"The seller delivers 500 photos, each with one label: cat, dog or other, in one CSV file, by 1 March 2027. At least 490 of the labels are right when the buyer checks them by hand.\",\n \"question\": \"Did the seller deliver what was agreed?\",\n \"purpose\": \"A label counts as right when the photo shows what the label says.\",\n \"options\": {\n  \"kept\": \"The seller delivered what was agreed.\",\n  \"broken\": \"The seller did not deliver a part of what was agreed.\"\n },\n \"outcomes\": {\n  \"kept\": \"The buyer pays the whole price within 7 days.\",\n  \"broken\": \"The seller corrects the labels within 14 days, and the buyer pays then.\"\n },\n \"undecided\": \"The two sides share the cost of a person they both name, who checks 100 photos.\",\n \"judges\": [\n  {\n   \"name\": \"ministral-3-3b-q4_k_m\",\n   \"maker\": \"Mistral AI\",\n   \"url\": \"https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512-GGUF/resolve/eb599d408350ea2bb60452cb86be7c7b2fc28227/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf\",\n   \"size\": 2147023008,\n   \"sha256\": \"9ed150d4367e68df0ac8e1540f6ddc65b42d0ee26378329d1ecbca60f93fc5f8\",\n   \"module\": \"mt32\",\n   \"wasm_sha256\": \"8115289c24f154c1b902513fc3a134f646e2f98e38303c85b32e6a22a8552d1a\"\n  },\n  {\n   \"name\": \"granite-4.2-3b-q4_k_m\",\n   \"maker\": \"IBM\",\n   \"url\": \"https://huggingface.co/ibm-granite/granite-4.2-3b-GGUF/resolve/c40945d71cd90f249a56985e8155551a9188dc30/granite-4.2-3b-Q4_K_M.gguf\",\n   \"size\": 2244011552,\n   \"sha256\": \"e0406663965846ae22a403456eb826ccce5f450840491f71952f18a7cb78e7d5\",\n   \"module\": \"mt32\",\n   \"wasm_sha256\": \"8115289c24f154c1b902513fc3a134f646e2f98e38303c85b32e6a22a8552d1a\"\n  },\n  {\n   \"name\": \"qwen3-4b-q4_k_m\",\n   \"maker\": \"Alibaba\",\n   \"url\": \"https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf\",\n   \"size\": 2497280256,\n   \"sha256\": \"7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5\",\n   \"module\": \"mt32\",\n   \"wasm_sha256\": \"8115289c24f154c1b902513fc3a134f646e2f98e38303c85b32e6a22a8552d1a\"\n  },\n  {\n   \"name\": \"gemma-4-e2b-qat-q4_0\",\n   \"maker\": \"Google\",\n   \"url\": \"https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf\",\n   \"size\": 3349516256,\n   \"sha256\": \"fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634\",\n   \"module\": \"mt64\",\n   \"wasm_sha256\": \"2be6f010378ee53c9f58e869a0a8204a98b88f13e103da3c5884e9b30f02fb38\"\n  }\n ]\n}\n"
  }
 }
}
```

Response:

```json
{
 "jsonrpc": "2.0",
 "id": 2,
 "result": {
  "content": [
   {
    "type": "text",
    "text": "<the same object as structuredContent, as text>"
   }
  ],
  "structuredContent": {
   "clause_sha256": "db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6",
   "clause_json": "<the text of clause.json from step 1, unchanged>",
   "read": "Labelled images: The buyer and The seller, 4 judges\n  kept: The buyer pays the whole price within 7 days.\n  broken: The seller corrects the labels within 14 days, and the buyer pays then.\n  no decision: The two sides share the cost of a person they both name, who checks 100 photos.\n  judge ministral-3-3b-q4_k_m, 9ed150d4367e68df: the judge this program knows by that name\n  judge granite-4.2-3b-q4_k_m, e0406663965846ae: the judge this program knows by that name\n  judge qwen3-4b-q4_k_m, 7485fe6f11af2943: the judge this program knows by that name\n  judge gemma-4-e2b-qat-q4_0, fa401b55b07ee70a: the judge this program knows by that name\nCLAUSE db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6",
   "judges": [
    "ministral-3-3b-q4_k_m",
    "granite-4.2-3b-q4_k_m",
    "qwen3-4b-q4_k_m",
    "gemma-4-e2b-qat-q4_0"
   ],
   "judges_not_known": [],
   "next": "Send clause_json to the other side. It calls write_clause with clause_json and has to get the same clause_sha256; then both keep the file, or at least the fingerprint. On your own computer: npx yoriai clause read clause.json gives the same fingerprint.",
   "kept": "nothing: this text was not stored or logged",
   "honest": "This is not a court and not arbitration: it checks no facts, the judges make mistakes (in two trials of 60 questions with known answers the four small ones decided 39 and 35, and were right on 28 and 32), and it is not for decisions about people."
  },
  "isError": false
 }
}
```

### 3. A dispute: the buyer's agent writes the question

The delivery comes, and the two sides do not agree whether it is what was agreed. The buyer's agent writes down what both sides say happened, and what each side says.

Buyer agent, request:

```json
{
 "jsonrpc": "2.0",
 "id": 3,
 "method": "tools/call",
 "params": {
  "name": "write_dispute",
  "arguments": {
   "clause_json": "<the text of clause.json from step 1, unchanged>",
   "both": "The CSV file arrived on 28 February 2027 with 500 rows.",
   "statements": {
    "buyer": "I checked all 500 by hand and 14 labels are wrong.",
    "seller": "Six of those 14 photos show a cat and a dog together, so the label is not wrong."
   }
  }
 }
}
```

Response:

```json
{
 "jsonrpc": "2.0",
 "id": 3,
 "result": {
  "content": [
   {
    "type": "text",
    "text": "<the same object as structuredContent, as text>"
   }
  ],
  "structuredContent": {
   "clause_sha256": "db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6",
   "statements_sha256": "31dbd7d8f52ca4d9b7a5e9ccab5098bbd25f6d17020c77e9d64e074eb8c4d8dd",
   "question_sha256": "b2c00bd902e4e5cd8ff786dbb9394ce598222b5a58af0ae00c0c07a8d116bf60",
   "statements_json": "{\n \"format\": \"yoriai-statements-v1\",\n \"clause_sha256\": \"db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6\",\n \"both\": \"The CSV file arrived on 28 February 2027 with 500 rows.\",\n \"statements\": {\n  \"buyer\": \"I checked all 500 by hand and 14 labels are wrong.\",\n  \"seller\": \"Six of those 14 photos show a cat and a dog together, so the label is not wrong.\"\n }\n}\n",
   "question_json": "<the text of question.json, 1642 characters>",
   "command": "npx yoriai clause clause.json statements.json",
   "what_the_command_does": "On your own computer, with clause.json and statements.json in the folder: asks the clause's judges, twice, so that each side is heard before the other once, and writes question.json, record.json and ruling.json. Each side can run it and gets the same ruling, byte for byte. Before it asks, it downloads the judges' files, which the clause pins by SHA-256. Then check a ruling with check_ruling, or with npx yoriai clause --check.",
   "kept": "nothing: these texts were not stored or logged",
   "honest": "This is not a court and not arbitration: it checks no facts, the judges make mistakes (in two trials of 60 questions with known answers the four small ones decided 39 and 35, and were right on 28 and 32), and it is not for decisions about people."
  },
  "isError": false
 }
}
```

### 4. The seller's agent makes the same question

The seller's agent receives `statements_json` and checks that it makes the same question. Same fingerprints, so both would put the same case to the judges.

Seller agent, request:

```json
{
 "jsonrpc": "2.0",
 "id": 4,
 "method": "tools/call",
 "params": {
  "name": "write_dispute",
  "arguments": {
   "clause_json": "<the text of clause.json from step 1, unchanged>",
   "statements_json": "{\n \"format\": \"yoriai-statements-v1\",\n \"clause_sha256\": \"db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6\",\n \"both\": \"The CSV file arrived on 28 February 2027 with 500 rows.\",\n \"statements\": {\n  \"buyer\": \"I checked all 500 by hand and 14 labels are wrong.\",\n  \"seller\": \"Six of those 14 photos show a cat and a dog together, so the label is not wrong.\"\n }\n}\n"
  }
 }
}
```

Response:

```json
{
 "jsonrpc": "2.0",
 "id": 4,
 "result": {
  "content": [
   {
    "type": "text",
    "text": "<the same object as structuredContent, as text>"
   }
  ],
  "structuredContent": {
   "clause_sha256": "db7248aed5a0f64ab8f31006f9fd1f152d6c719f099a68d58928b2cb82401ee6",
   "statements_sha256": "31dbd7d8f52ca4d9b7a5e9ccab5098bbd25f6d17020c77e9d64e074eb8c4d8dd",
   "question_sha256": "b2c00bd902e4e5cd8ff786dbb9394ce598222b5a58af0ae00c0c07a8d116bf60",
   "statements_json": "<the text of statements.json from step 3, unchanged>",
   "question_json": "<the text of question.json, 1642 characters>",
   "command": "npx yoriai clause clause.json statements.json",
   "what_the_command_does": "On your own computer, with clause.json and statements.json in the folder: asks the clause's judges, twice, so that each side is heard before the other once, and writes question.json, record.json and ruling.json. Each side can run it and gets the same ruling, byte for byte. Before it asks, it downloads the judges' files, which the clause pins by SHA-256. Then check a ruling with check_ruling, or with npx yoriai clause --check.",
   "kept": "nothing: these texts were not stored or logged",
   "honest": "This is not a court and not arbitration: it checks no facts, the judges make mistakes (in two trials of 60 questions with known answers the four small ones decided 39 and 35, and were right on 28 and 32), and it is not for decisions about people."
  },
  "isError": false
 }
}
```

### 5. The judges are asked, on a computer

This step is not a tool call. One side (or both) runs the line from step 3 in a folder with clause.json and statements.json:

```sh
npx yoriai clause clause.json statements.json
```

It downloads the judges the clause pins, puts the case to them twice, so that each side is heard before the other once, and writes question.json, record.json and ruling.json. Each side that runs it gets the same ruling, byte for byte. In this example the record is made up: three of the four judges answer `broken`, one `kept`.

### 6. The seller's agent checks the ruling

The buyer's agent sends record.json and ruling.json. The seller's agent checks that the ruling follows from the clause, the statements and the record.

Seller agent, request:

```json
{
 "jsonrpc": "2.0",
 "id": 5,
 "method": "tools/call",
 "params": {
  "name": "check_ruling",
  "arguments": {
   "clause_json": "<the text of clause.json from step 1, unchanged>",
   "statements_json": "<the text of statements.json from step 3, unchanged>",
   "record_json": "<the text of record.json, unchanged>",
   "ruling_json": "<the text of ruling.json, unchanged>"
  }
 }
}
```

Response:

```json
{
 "jsonrpc": "2.0",
 "id": 5,
 "result": {
  "content": [
   {
    "type": "text",
    "text": "<the same object as structuredContent, as text>"
   }
  ],
  "structuredContent": {
   "verdict": "RULING_FOLLOWS",
   "why": "the ruling follows from the clause, the statements and the record",
   "follows_sha256": "397487410cc0455de8850e40d78f0874227e915b731c8b613c1e88b47203f8df",
   "decision": "broken",
   "outcome": "The seller corrects the labels within 14 days, and the buyer pays then.",
   "marks": [
    "heard first: The buyer, broken; The seller, broken",
    "Decided: broken. The seller corrects the labels within 14 days, and the buyer pays then.",
    "RULING 397487410cc0455de8850e40d78f0874227e915b731c8b613c1e88b47203f8df"
   ],
   "report": "Labelled images\nDid the seller deliver what was agreed?\n\n  Q01  broken        1 kept, 3 broken\n  Q02  broken        1 kept, 3 broken\n\n4 judges, 2 items: 2 decided, 0 not decided\n\nthe votes and the decisions follow from the 16 answers in the record\n\nCOUNCIL_CHECKED 0 of 0 answers asked again (of 16 in the record), record 10dd148e6516c53f452ae610a53032e5bd0edea30f6e874198aaaf945e6b95ef\n\nheard first: The buyer, broken; The seller, broken\nDecided: broken. The seller corrects the labels within 14 days, and the buyer pays then.\n\nRULING 397487410cc0455de8850e40d78f0874227e915b731c8b613c1e88b47203f8df\nRULING_FOLLOWS it follows from the clause, the statements and the record; 0 of 16 answers were asked again here, so the others may be made up",
   "judges_not_known": [],
   "answers_in_record": 16,
   "answers_asked_again": 0,
   "not_asked_again": "0 of 16 of the answers in the record were asked again here: this service runs no model, so it shows only that the ruling follows from the record, and the answers in the record may be made up. To ask them again on your own computer: npx yoriai clause --check ruling.json clause.json statements.json record.json",
   "kept": "nothing: these texts were not stored or logged",
   "honest": "This is not a court and not arbitration: it checks no facts, the judges make mistakes (in two trials of 60 questions with known answers the four small ones decided 39 and 35, and were right on 28 and 32), and it is not for decisions about people."
  },
  "isError": false
 }
}
```

`RULING_FOLLOWS` says that the ruling follows from the record. It does not say that the judges gave those answers: `answers_asked_again` is always 0 here, because the server runs no model. To ask the judges again on your own computer:

```sh
npx yoriai clause --check ruling.json clause.json statements.json record.json
```

With a ruling that is not the one that follows, the verdict is `RULING_DIFFERS` and `follows_sha256` is the fingerprint of the one that does. With a record whose votes or decisions are not what its own answers make, or in which a judge is not the one this program knows by that name, it is `COUNCIL_DIFFERS`. A record of other judges than the clause names, or of another question, comes back as an error with `stage` `record`.

`judges_not_known`, in the answers of `write_clause` and `check_ruling`, lists every judge of the clause that is not the one this program knows by that name: a judge it has never heard of, or a known name with other weights. It is empty here. A clause that names such a judge can still be checked, but anybody can make up the answers of a judge nobody can run.

## When a text is refused

A refused clause, statements file or record comes back with `isError: true`, `error` in words, `stage` (`clause`, `statements`, `record` or `arguments`) and, for a clause, `where`: the argument to change. For example, two sides whose names cannot be told apart:

```json
{"error": "the two sides are called the same, or so that nobody can tell them apart", "stage": "clause", "where": "parties"}
```

Limits: clause.json, statements.json and ruling.json up to 64 KB each, record.json up to 512 KB, one field up to 16 KB, all arguments of a call up to 768 KB, and no file nested more than 32 deep. `check_ruling` refuses a clause of more than 16 judges, and a record that holds more answers than a record under its clause can hold (4 for each judge). A text that holds half a character, or U+FFFD where bytes were not UTF-8, is refused.
