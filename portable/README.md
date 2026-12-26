# The portable judge

One judge call made to give the same answer on any computer: the same words, and the same bits in every number the words
were chosen from.

## Why

A judge's vote is easy to publish and hard to repeat. The runs of [`ATTESTED_JUDGE.md`](../ATTESTED_JUDGE.md) can be repeated,
but with a catch written there: llama.cpp does not promise the same bits on every CPU and build. The image's own program gave
every text again on Intel and on AMD. A build of the same source for AVX2 gave 42 and 50 of 60. So to check an answer you
need our program and a processor that can run it, which leaves out phones, Macs and most laptops.

WebAssembly removes the catch. Its specification gives every arithmetic instruction one result, down to the last bit,
on every processor. What it leaves open is short: the bits inside a NaN, how much memory there is, the order in which threads
run, and the "relaxed SIMD" instructions. The modules here contain no relaxed instruction, and they take files, the clock and
random bytes from outside, but no arithmetic. llama.cpp gives each thread whole rows, so no sum depends on how many threads
there are or on which comes first.

So the same file of weights, the same module and the same question should give the same answer on a phone, in a browser, on a
server and inside an enclave. That is a claim that can fail, and `portable-judge.yml` tries to make it fail.

Before that workflow was written, a tiny model with random weights gave the same bits in every logit in nine settings: Node.js on
x86-64 with V8's optimizing compiler, with its baseline compiler and with every vector extension after SSE4.1 switched off; an
emulated ARM64 processor; Chrome 158 and Firefox 162, whose engines share no code; and one, two and four threads.

Its first two runs, on 2026-12-25, put 12 questions to each of the four models of `models.json`. All 48 had the same text and
the same bits in every logit on every machine that ran them: Linux on Intel, AMD and ARM, Windows, and for three of the models
Apple silicon ([`records/portable-judge-1/`](../records/portable-judge-1/)).

## What is here

| File | What |
|---|---|
| `yoriai_judge.cpp` | takes the request bytes of a judge call and gives the reply, its tokens and the SHA-256 of the bits of every logit a token was chosen from. It uses llama.cpp's own chat templates, tokenizer, grammar and sampler, at the commit of the judge's image |
| `build.sh`, `CMakeLists.txt`, `int64.h` | build it to WebAssembly, byte for byte |
| `toolchain.lock` | the compiler and tools, each file pinned by SHA-256 |
| `modules.sha256` | what the build has to give: `st32` runs on one thread anywhere, `mt32` uses threads, `mt64` also uses 64-bit memory for files of weights above about 3 GB |
| `modules/` | the modules themselves, as GitHub's machine built them |
| `judge.mjs` | runs a module in Node.js |
| `replay.mjs`, `weights.mjs` | asks an enclave's questions again, with the same file and module, on whatever computer it is started on, and compares with the signed answers |
| `repeat.mjs`, `signed_answers.json` | the same with one command and nothing to prepare: `npx yoriai replay` |
| [`../pieces/`](../pieces/) | one signed answer cut into pieces that can be done again one at a time, with modules this folder's `build.sh` makes |
| `serve.mjs` | a module behind the addresses of llama-server that the judge's enclave uses |
| `cross.mjs`, `models.json` | asks small open models from four makers the published questions, and compares reports from different machines |

The logits' hash is the strict test. For one answer of 40 words it covers several million numbers, and two
runs that agree on it had the same bits in all of them.

## Trying it

```
node portable/judge.mjs MODEL.gguf REQUESTS.jsonl [--module mt32 --threads 4]
portable/build.sh st32                     Linux on x86-64, about 3 GB in /tmp/yoriai-portable; ends with MODULE_SAME st32
```

## Repeating a signed answer

With one command, on any computer with Node.js 20 or later (24 for Gemma 4 E2B):

```
npx yoriai replay ministral F20          or, in a clone: node portable/repeat.mjs ministral F20
```

It checks the signed records, fetches what they name, asks again and compares. `signed_answers.json` pins every file it fetches.
The steps by hand follow.

An enclave can run the portable judge too ([`enclave/JUDGE_PLAN_4.md`](../enclave/JUDGE_PLAN_4.md)). Its record then names the module by its
SHA-256, and the bytes it signs carry the tokens and the logits' hash of every answer. On any computer with Node.js 24:

```
node portable/replay.mjs BUNDLE.json WEIGHTS.gguf [--every 15] [--threads 4]
```

It fetches the weights from the publisher the record names if `WEIGHTS.gguf` is not there, stops unless the file and the
module are the recorded ones, asks the recorded bytes again, and ends with `PORTABLE_REPLAY_SAME n of n` when the text, the
tokens and the bits of every logit are the signed ones. That the enclave signed them is what
`python/yoriai_attested_judge.py` checks.

## Building

`build.sh` holds two things still so that the bytes repeat: the folder, and the addresses in memory. The compiler orders some
exception blocks by the addresses its own data happens to have, and with address randomization on the same file came out in two
versions that do the same.

`.github/workflows/portable-judge.yml`, started by hand, rebuilds the three modules, says whether they are the ones in
`modules.sha256`, asks each model of `models.json` on Linux on x86-64, Linux on ARM, macOS on Apple silicon and Windows, and compares.

## What this does not show

- That an answer is right. A wrong answer repeats just as well.
- That the native program of the judge's image gives these bits. It does not: it adds the same numbers in another order. Its
  runs are repeated with that program, and a run of the portable judge with a module from here.
- Anything about a build with other flags or another compiler. The module is what is fixed, by its SHA-256.
