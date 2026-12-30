# The same judges, asked in other ways

`yoriai-council-ways-v0`. Everything here is [`COUNCIL.md`](../COUNCIL.md), `yoriai-council-v1`, with one change: the words of the request, its grammar and the room for the answer. The judges, the engine, the question, the purpose, the options, the item asked alone, the two orders of the options, the vote that must not turn with the order, and the decision by more than half of all judges are those of v1 and are not said again here. Where this page is silent, COUNCIL.md, section 7, holds.

A way is a list of one or two stages. A stage with options is asked twice for every item, once with the options as listed and once turned, as in v1. A stage without options is asked once for every item. Way w0 is v1 itself: its requests, its answers and its record are those of COUNCIL.md, byte for byte, and this page adds nothing to it.

| way | stages | room for the answer (`max_tokens`) |
|---|---|---|
| w0 | v1 as it is | 512 |
| w1 | one stage with options, one field `reason` of up to 1,500 characters | 1536 |
| w2 | one stage with options, three fields `promise` (600), `happened` (600), `working` (900) | 2048 |
| w3 | as w2, with a guide text before the tail | 2048 |
| w4 | first a stage without options, one field `work` (1,500); then the v1 stage, with that work shown | 1536, then 512 |
| w5 | one stage with options, one to six checks of `condition` (200), `happened` (200) and `met` | 2048 |

The SHA-256 that names a way in its record is a constant of the program that defined it, and stands for every word the way sends; it is not computed from this page:

```
w0 9b0c18c4fc7749a5e464f6bf3fd3acf455c41b3c648bd1f55bac73773d68d17a
w1 52bbef2d12c2bc7b9e17e861013d8a165227695f1fabee35aab0424da7b8e900
w2 11cc21e714bc8328678b8fff181cbb9ff20e389458c849d7c36ee68ea90f61cf
w3 daa1f98f21d8dbfbb132ae4f5c3cccf113c9e3543c22f9d9993c3ed9ca87d1f6
w4 7e5e179ec3f0fcc5d1d6d53e84c94f7240a27d932b1f3757d7a0cf19ad1a1b52
w5 1dca81b518fa189d575a092ea167635a4257bc3ec185e74cf539575124cef3af
```

## 1. The request

The request is the JSON of COUNCIL.md, section 7, with the same keys in the same order and the same values, except `grammar`, `max_tokens` and the user message, which this section gives for each stage. The system message is that of v1. In what follows, `ID` is the item's id, `kept` and `broken` stand for the option ids in the order asked (as listed, or turned), and `<text>` is the item's text.

**The front.** Every user message begins as in v1: the question, an empty line, `Purpose: ` and the purpose with an empty line after it (left out when the purpose is empty), the block `Options (id: meaning):` with one line `  id: meaning` for each option in the order asked and an empty line after it, then `Items:`, a line break, `[ID] <text>`, and an empty line. At a stage without options the `Options` block and its empty line are left out, so `Items:` follows the purpose's empty line.

**The tail.** After the front, each stage has its tail: text that ends with a line break, then one line of example JSON, and no line break after it. In the tails below, `(kept, broken)` stands for the option ids in the order asked, joined by a comma and a space.

w1, the tail:

```
Reply with JSON of the following form only, the reason before the vote. Do not write anything before or after it.
The reason says in at most 1,000 characters what decides the matter. The vote is one option id (kept, broken).
{"item": "ID", "reason": "<reason>", "vote": "<id>"}
```

w2 and w3, the tail:

```
Reply with JSON of the following form only, the three notes before the vote. Do not write anything before or after it.
First write what the promise requires: each condition, with its dates, times and amounts (at most 400 characters). Then write what happened, with its dates, times and amounts (at most 400 characters). Then work out, step by step, each date, count and amount the promise turns on, and compare each with what was required (at most 600 characters). The vote is one option id (kept, broken).
{"item": "ID", "promise": "<what the promise requires>", "happened": "<what happened>", "working": "<the working>", "vote": "<id>"}
```

w3 puts this guide between the front and the tail, with an empty line after it (the guide's eight lines, the heading and its seven steps, each followed by a line break, and then one more line break):

```
How to work (the same for every item):
1. Write every date in full, as day, month and year. Where the promise names weekdays, write the weekday of each date.
2. A month has 31 days, except April, June, September and November, which have 30, and February, which has 28, or 29 in 2024 and 2028.
3. For a period, write the day it starts from and the number of days, then the day it ends, and say whether that day itself counts, as the purpose says.
4. For working days, write each day counted, one by one, and leave out Saturdays, Sundays and the public holidays the item names.
5. For money and counts, write each number, the sum or product, and its result; then compare the result with what was paid or done.
6. For an exception, say whether its condition happened, and which time limit or amount then applies.
7. Compare every thing the promise requires with what happened, one at a time.
```

w4, the first stage (no options), the tail:

```
Do not decide the item yet, and do not name an option. Reply with JSON of the following form only. Do not write anything before or after it.
In at most 1,000 characters, write what the promise requires and what happened, and work out, step by step, each date, count and amount the promise turns on.
{"item": "ID", "work": "<the working>"}
```

w4, the second stage: the user message of v1 (COUNCIL.md, section 7) with one block put between the item's empty line and `Reply with JSON`: the line

```
Notes on this item, written earlier by the same judge without the options; they may hold mistakes:
```

then the work of the first stage, then an empty line (that is, the work, a line break, and another line break). The work is the text of the `work` field of the same judge's answer at the first stage to the same item: the longest run of characters allowed by the grammar's `char` rule (any character but `"`, `\` and U+0000 to U+001F) that follows the prefix `{"item": "ID", "work": "`. This is the same rule whether the answer was ended or cut off: an ended answer's run stops at the closing `"`; a cut-off answer's run stops at the end of the content, or at a closing `"` when the cut came after it. When the content does not begin with the prefix, the work is the empty text. In the work, every `<` and `[` becomes `(` and every `>` and `]` becomes `)`, so that it cannot spell a mark that a chat template reads as a change of speaker. The grammar and `max_tokens` of this stage are those of v1.

w5, the tail:

```
Reply with JSON of the following form only, the checks before the vote. Do not write anything before or after it.
Write one check for each thing the promise requires, one to six checks. In each check, write the condition with its dates, times and amounts (at most 130 characters), what happened that bears on it, with any working (at most 130 characters), and whether the condition was met (yes or no). The vote is one option id (kept, broken).
{"item": "ID", "checks": [{"condition": "<condition>", "happened": "<what happened>", "met": "<yes or no>"}], "vote": "<id>"}
```

**The grammars.** Each is lines with a line break after each, the `option` line with the ids in the order asked, and the `char` line as in v1. `{0,N}` repeats `char` 0 to N times.

w1:

```
root ::= "{\"item\": \"ID\", \"reason\": \"" char{0,1500} "\", \"vote\": \"" option "\"}"
option ::= "kept" | "broken"
char ::= [^"\\\x00-\x1F]
```

w2 and w3:

```
root ::= "{\"item\": \"ID\", \"promise\": \"" char{0,600} "\", \"happened\": \"" char{0,600} "\", \"working\": \"" char{0,900} "\", \"vote\": \"" option "\"}"
option ::= "kept" | "broken"
char ::= [^"\\\x00-\x1F]
```

w4, first stage (no `option` line):

```
root ::= "{\"item\": \"ID\", \"work\": \"" char{0,1500} "\"}"
char ::= [^"\\\x00-\x1F]
```

w5:

```
root ::= "{\"item\": \"ID\", \"checks\": [" check (", " check){0,5} "], \"vote\": \"" option "\"}"
check ::= "{\"condition\": \"" char{0,200} "\", \"happened\": \"" char{0,200} "\", \"met\": \"" met "\"}"
met ::= "yes" | "no"
option ::= "kept" | "broken"
char ::= [^"\\\x00-\x1F]
```

## 2. Answers and votes

An answer has the parts of v1: `content`, `finish_reason`, `prompt_tokens`, `prompt_tokens_sha256`, `tokens`, `logits_sha256`. The grammar leaves an answer that its judge ended one form, character by character, with the item's own id: for w1 `{"item": "ID", "reason": "R", "vote": "V"}` with 0 to 1,500 characters for R; for w2 and w3 `{"item": "ID", "promise": "A", "happened": "B", "working": "C", "vote": "V"}` with at most 600, 600 and 900; for the first stage of w4 `{"item": "ID", "work": "W"}` with at most 1,500; for the second stage of w4 the form of v1; for w5 `{"item": "ID", "checks": [K], "vote": "V"}` where K is one to six of `{"condition": "A", "happened": "B", "met": "M"}` joined by `, `, with at most 200 characters for A and for B and `yes` or `no` for M. Characters are counted as code points, none of them `"`, `\` or below U+0020; V is an option id of the question.

An answer that was cut off has `finish_reason` `length` and exactly `max_tokens` of its stage in `tokens`, and gives no vote (at a stage without options it is still used: its work is what is shown at the next stage). Any other answer no judge can have given. No answer has more `tokens` than the `max_tokens` of its stage, and for every answer `prompt_tokens` plus that `max_tokens` is at most 4,096, because the engine refuses a request that does not fit; a record that holds an answer against either is refused.

A judge's vote on an item is the vote that both of its answers at the last stage give; when they differ, or one gives none, it is `null`. Decisions are those of v1.

## 3. The record

`{"format", "way", "question_sha256", "question", "judges", "context", "decisions", "votes", "answers"}`: `format` is `yoriai-council-ways-v0`, `way` is `{"name", "sha256"}` with the way's name and the SHA-256 above, and `context` is 4096. `question_sha256`, `question`, `judges`, `decisions` and `votes` are as in v1 (`votes` is an object keyed by judge name, in the order of `judges`, each holding an object keyed by item id, in the order of the question, each value an option id or `null`; `judges` are copied from the request as they stand, and a checker without the list of known judges can test only their form). With more than two options, `turned` means the whole list in the opposite order.

`answers`: judge by judge, item by item, stage by stage, and at a stage with options first `as listed`, then `turned`: `{"judge", "item", "stage", "options", "request_sha256", "content", "finish_reason", "prompt_tokens", "prompt_tokens_sha256", "tokens", "logits_sha256"}`. `stage` counts from 1; `options` is `null` at a stage without options. `request_sha256` is the SHA-256 of the request of section 1 for that judge's work at the stage before, where a stage shows work.

The file is the object as JSON in the layout of v1 (`JSON.stringify(record, null, 1)` and a line break), and its SHA-256 is the record's fingerprint. The record of w0 is the record of v1, with `format` `yoriai-council-v1` and no `way`; a v1 record with a `way` member or a `stage` in an answer, or a ways-v0 record whose way is w0, is refused.

A record is checked as in v1: it is refused unless it is, byte for byte, the record that its own answers make under this page, with every request's SHA-256 recomputed and every answer of a form a judge can have given.

## 4. Pinned requests

`pinned.json` names, for each way, the way's SHA-256 and the SHA-256 of all its requests for a question: the requests for each item in the order of the question, for each stage in order, with the options as listed and then turned at a stage with options and once at a stage without, each request's bytes as section 1 gives them, joined with a line break between them and none at the end. At a stage that shows work, the work used for this is the text `earlier work on ` followed by the item's id.
