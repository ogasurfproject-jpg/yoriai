# An answer in pieces

A signed answer of an open model, cut into pieces small enough for a phone. Anybody can take one piece, do it again and compare
the result to the last bit. Together the pieces are the whole answer.

The page is at [pieces.yoriai-ai.com](https://pieces.yoriai-ai.com).

## Why

[`portable/`](../portable/) made a model's answer come out the same on every computer, and [`replay/`](../replay/) lets a
reader ask a signed answer again in the browser. That still takes a computer, a download of two or three gigabytes and the
whole calculation. Most people who read an AI's answer hold a phone.

But a calculation with one possible result can be checked in parts. If the numbers between the steps are written down, each
step can be done again on its own, by somebody who never sees the rest. A false number anywhere makes at least one piece fail,
and showing that one piece is enough to settle the matter for everybody.

## What a piece is

`trace.mjs` lets the judge answer the recorded request once more, unchanged, and writes down the numbers that a later step reads
as whole rows: for every token and every layer, the queries, the keys and values, what attention gathered, the wide step, and the
sum that goes on to the next layer. It goes on only if the answer comes out as it was signed, down to the fingerprint of the logits.

A piece is one stretch of columns of one of these tables, for up to 64 tokens. To do it again takes the rows before it, which other
pieces answer for, and its own part of the model's weights, which come straight from the maker's file. `pieces.mjs` works out from
the recorded graph which rows and which weights those are, and hands them to `yoriai-piece.wasm`: llama.cpp's own steps
(ggml), compiled like the judge, so the bits are the judge's bits. A piece is right when the SHA-256 of its result is the
recorded one.

The answer in [`records/pieces-1/`](../records/pieces-1/) is one vote of the council in [`records/attested-judge-3/`](../records/attested-judge-3/): Ministral 3 3B
on question F20, 403 tokens read and 38 written. That gives 1.13 GB of numbers and 13,153 pieces, 1.36 trillion multiplications in all, about
100 million in a piece. Half of the pieces need less than 1.7 MB to be fetched, the largest 4.5 MB. On the computer that wrote them
down, an Apple M3 Pro, all 13,153 came out the same, in 41 seconds on 12 processes. Four machines of GitHub (Linux on x86-64 and on ARM, macOS,
Windows) then wrote everything down again from the model's file alone: the same list, the same numbers, and every piece the same.

## What ties the pieces together

- Every row a piece starts from is the result of another piece and is compared with that piece's fingerprint when it arrives.
- The first rows come from the tokens of the request. The signed record holds the SHA-256 of those tokens, and the tokens of the answer.
- The last rows are the logits. The signed record holds the SHA-256 of all of them, and each written token is their largest
  entry, or the largest that the answer's grammar allows.

So if all pieces come out, the signed answer follows from the signed request and the maker's weights, step by step.

## What a mark on the map shows

The page keeps one list that everybody sees: which pieces have been done. The recorded results are public, so sending one of them, or
only the number of a piece, would show nothing. A mark carries more (`marks.mjs`, `yoriai-pieces-mark-v1`):

1. The device draws a lot of 16 random bytes.
2. The lot, the list of pieces and the number of the piece give a key for each block of recorded numbers that the piece reads
   (SHA-256), and the key gives a stream of bits (AES-128 in counter mode). Where the bit is 1, the number changes its sign. That is about half of them.
3. The device does the piece with these numbers and the maker's weights. The mark holds the number of the piece, whether the recorded result
   came out, the lot, and the SHA-256 of what came out this time.

Nobody has that result before the lot is drawn, and we know of no shorter way to it than doing the piece. Anybody can do a mark again and
see whether it holds what the piece gives: the page does so when somebody has marked your piece before you, `npx yoriai pieces 20 --marks` for 20 marks
drawn at random, `npx yoriai pieces --mark NUMBER` for one of the list, and `node pieces/check.mjs MODEL OUT --marks FILE` for a list of them. A result that was made up does not pass, and a list that holds
the same lot twice is refused. A mark also has to say the truth about whether the recorded result comes out. Seven pieces, those of the first table, read no recorded numbers, so their marks show no work: they are not drawn, and one that is asked for by its number does not pass. The device does not matter: four machines of GitHub made a mark for each of the 13,153 pieces from the same lots, and all of them came out the same
([`records/pieces-1/README.md`](../records/pieces-1/README.md)).

The marks are lines of text, `PIECE same|different LOT RESULT`, at `https://pieces.yoriai-ai.com/marks/1`, a thousand from the number asked for. Each line is
chained to the one before by SHA-256, from a start that names the list of pieces. Whoever has kept a number and a head can see whether a line
before it was changed or taken out: `npx yoriai pieces 5 --marks --since 8777:HEAD`. No name, address or time is stored.

## What it does not show

- One person sees little. If a share *p* of the pieces were false, *n* random ones would miss all of them with probability
  (1 - *p*)^*n*: ten pieces find one false piece in ten about two times in three, and one false piece in ten thousand almost never. A single false
  number is found only by whoever draws its piece. That is what the shared map is for.
- A mark shows that somebody did the work of a piece. It does not show who, or how many people: one person can leave many. That the recorded result
  came out is what its sender says; somebody who did the work can still say it falsely, and doing the piece again settles it.
- The page does not check marks when they arrive. A false one looks like the others until somebody does it again.
- 7 of the 13,153 pieces, the ones that turn the words into numbers, read no recorded numbers. There a mark shows only that its sender had the result.
- `plan.json`, the list of steps, was written by us. It is not signed by the enclave. Whoever has the model's file can write it again (below)
  and compare one fingerprint. A list that leaves out a step would not end in the signed logits, but a reader should not have to take that on trust.
- It says that the calculation was done right. It does not say that the judgement is right.
- The record here is one answer of one model. The test does the same with small models that have the steps of Ministral 3, Qwen3, Granite and
  Gemma 4. Other models may have steps that `pieces.mjs` does not know; it stops and says so. Some layers of
  Gemma 4 see only the nearest 512 tokens. Which ones is read from the model's file, and the plan of an answer that is longer names
  them (`near`).

## Do it yourself

With Node.js 20 or later and about 5 GB of free disk:

```
curl -L -o model.gguf https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512-GGUF/resolve/eb599d408350ea2bb60452cb86be7c7b2fc28227/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf
node pieces/trace.mjs model.gguf records/attested-judge-3/bundle_ministral-3-3b-q4_k_m.json 81 out
node pieces/check.mjs model.gguf out                 all pieces: PIECES_ALL_SAME
node pieces/check.mjs model.gguf out --from 1234     one piece
```

Without the model's file, `npx yoriai pieces` (in a clone, `node pieces/remote.mjs`) does five random pieces with the numbers from the page
and the weights from the maker's page. The pieces are drawn on your computer, so whoever hands out the numbers cannot know which ones you will look at. `node pieces/again.mjs records/pieces-1 work report.json` does everything on your own computer, and compares the list it wrote with the one in this repository.

The last line is `PIECES_SAME`, and the program ends with code 0. With files of your own instead of the signed record (`--record`, `--list`) it is
`PIECES_SAME_UNSIGNED` and code 3, since agreeing with a list says nothing about who made the list; a piece that differs gives code 1.

## All the answers behind one number

`records/pieces-1` is one answer. The number that [`records/chain-1/`](../records/chain-1/) follows is about 240 of them, sixty from each of four models of different makers. All 240
are cut the same way, and the page [pieces.yoriai-ai.com/all](https://pieces.yoriai-ai.com/all) draws a piece from any of them. From the command line:

```
npx yoriai pieces 10 --any               ten pieces, drawn on your computer from all pieces of all answers
npx yoriai pieces 5 --of granite/F07     five pieces of one answer
```

Three things make this possible, and each can be done again by somebody else:

1. **The list.** `council.mjs` gives each answer once more, down to the fingerprint the enclave signed, writes the numbers between the steps down, does every piece again, and keeps the
   fingerprints. Four kinds of machine did this for all 240 answers, each from the makers' files alone, and [`records/pieces-2/council.json`](../records/pieces-2/) is what all of them wrote:
   `node pieces/council.mjs granite-4.2-3b-q4_k_m 7/60 work report.json` is the seventh answer of Granite, every piece of it.
2. **The numbers.** They are too many for a repository. `numbers.mjs` writes them again, compares all of it with the list, and puts them into the public releases of
   [`yoriai-numbers`](https://github.com/ogasurfproject-jpg/yoriai-numbers). Nothing depends on who keeps them: every block that a reader fetches is compared with its fingerprint.
3. **The draw.** Your device draws the piece, after the list was published, from all pieces of all answers.

## Files

| File | What |
|---|---|
| `pieces.mjs` | which numbers are kept, how a piece is cut out of the graph, what it needs, how it is done again. The page, the tools and the test use this one file |
| `trace.cpp`, `trace.mjs` | the judge of `portable/yoriai_judge.cpp` with a recorder on the steps of its graph, and what is written |
| `piece.cpp` | runs a handful of ggml steps on the bytes it is given; it knows nothing about models |
| `modules/`, `modules.sha256` | both compiled to WebAssembly by `portable/build.sh piece trace trace64`, byte for byte; `trace64` is for files above 3 GB |
| `check.mjs`, `remote.mjs` | do pieces again on this computer: with the whole file, or with only the parts they need |
| `again.mjs`, `.github/workflows/pieces.yml` | writes the list again and does all pieces, on Linux, macOS and Windows machines |
| `page.html`, `work.mjs`, `_headers` | the page, in English and Japanese, and its work off the page's thread |
| `card.png`, `card-ja.png` | the picture a messenger or a feed shows with the address. `/ja` is the same page with a Japanese head |
| `marks.mjs` | what a mark on the map carries, and the chain of the list. The page, the server, the tools and the test use this one file |
| `visit.mjs`, `.github/workflows/first-visit.yml` | a first visit by a machine: is the button on the first screen, is the result, how long did it take. [On 2026-12-27](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52046778135) Safari, Chrome, Firefox and Edge got to the result, and so did `npx yoriai pieces` on Windows, macOS and Linux with Node.js 20 and 24 |
| `council.mjs`, `.github/workflows/council-pieces.yml` | the same for all 240 answers behind the number of [`records/chain-1/`](../records/chain-1/), on four kinds of machine, and whether their lists agree |
| `any.mjs`, `any_test.mjs` | pieces of any of the 240 answers on this computer, and its test: small models, a server that lies one bit at a time |
| `shelf.mjs`, `numbers.mjs` | where the lists and the numbers of the 240 answers are, and what puts them there |
| `all.html` | the page of all 240 answers, in English and Japanese. The page of each one is `page.html`, at an address like `/granite/F07/` |
| `host.mjs` | the server's part: hands out the numbers and keeps the lists of marks |
| `pack.mjs`, `build.mjs`, `serve.mjs` | from the recorder's files to what is published, and the page on your own computer |
| `tiny.mjs`, `test.mjs` | four small models with random weights: every piece of their answers is done again, and one-bit lies are told and have to be noticed |

## Related work

Settling a dispute about a long calculation by one small step is an old idea: refereed delegation (Canetti, Riva and Rothblum, 2011).
[opML](https://arxiv.org/abs/2401.17555) and [Verde](https://arxiv.org/abs/2502.19405) bring it to machine learning, Verde with operators
that give the same bits on different hardware. Here WebAssembly gives the same bits, the starting point is an answer an enclave
signed, and the checker is a reader with a phone.
