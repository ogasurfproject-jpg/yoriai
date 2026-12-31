# The same sixty disputes in Japanese and in English: the plan

Written and pushed before any judge was asked these questions. The form is [`COUNCIL.md`](../../COUNCIL.md), `yoriai-council-v1`.

## Why

[The clause page](https://clause.yoriai-ai.com/ja) says that a clause may be written in Japanese, but that the judges have been tried only on English questions. Promises on Japanese building sites are made in Japanese. This
folder measures how often the councils are right when the question is in Japanese.

Every item is asked in Japanese and in English, written from the same facts. An item that a council gets right in English and not in Japanese is lost to the language, not to the matter.

## The questions

`koji60.json` (Japanese) and `koji60-en.json` (English): sixty short cases about work on houses and on building sites, each a promise and what happened; the question is whether the promise was kept. Ten kinds of promise, six
items each: the coats of paint and the photos of them, the product code and grade of materials, the schedule and notice of delay, approval before extra work, the timing and shares of payments, the deadline for rework, protective
sheets and cleaning up, the hours for noisy work, quantities and rounding, the estimate against the invoice. Three levels of difficulty, twenty items each: one step, two steps, three or more. The English file has the same ids in the
same order. SHA-256 of the two files:

```
262889e5f0096a0214cd2946381da7039bdc4e0d5fe9b54730d14b7cb9fba0a5  koji60.json
89c5050722e1a63d709472d5aece922f390006b402ef99da38a30e0eba61d0e0  koji60-en.json
```

They were written after the councils had been chosen, by an AI agent in our house, which did not know how any judge would answer. The Japanese is written as people on a site write, with kanji numerals and full-width digits in a few
items. How to read "within", "by", "before", "at least", working days, days left free, the ends of a stop, years and exceptions is fixed in the `purpose` of each file. A short program computes the right answer of every item from its
numbers, dates, order and conditions alone: thirty kept, thirty broken, in equal numbers within every kind and every level.

Two other agents, which had not seen the data, answered the sixty from the text alone, one from the Japanese file and one from the English one, and agreed with the program on every item. After their notes forty items and the `purpose`
were worded more clearly, without a change of an answer; two fresh agents read the new files from the start and agreed again on all sixty. Another agent compared the two files fact by fact and found no fact in one language only that
bears on an answer. Of 238 simple tricks on the Japanese file and 242 on the English one (the length of a text, a single word in it, the place in the file, always the first option) none guesses more than 36 of the 60.

All these agents are models of one maker. Nobody who works on a building site had read the sixty items when this was written.

The right answers are sealed until the runs are done. Whoever chose the judges and starts the runs has not opened them:

```
694d57f605afef1e3a778386a0205c73f77967c95b38cc49e47b5214513d88ac  sealed.json
7afb46d7f4d1a4ff29a359f3ff12e00158b47418bc103e8659548a253f89f5bd  check.py
```

## Added on 2026-12-31, before the seal was opened

One person who has worked on building sites in Japan, beginning as a carpenter in 1994, has now read the sixty Japanese items and answered each with kept, broken, or that the text does not say enough. That was after the small judges had answered in both languages and before the larger ones had finished in either. This person had seen neither the right answers nor how any judge voted on any item. The file of those answers, which names every item, the answer and the time, has the SHA-256

```
86418b165b790bfe0508603732bf4d61b2a8a67787459221ce3f27f6425a4eca
```

It is compared with the councils and with the right answers when the seal is opened. It was not part of the plan above, so what comes of it is told apart from it; and one person is one person, not the people who work on sites.

## The runs

Each of the two files is put to the four small judges (`portable/models.json`) and to the four larger ones (`portable/larger.json`): four runs of `council.yml` on Linux on x86-64. The seal is opened when all four records are there.
Runs of the same questions on Linux on ARM and on Windows follow, as far as GitHub's free machines allow, and have to come to the same files (`council.yml` with `expect`); this folder says which were made.

Within v1 the bytes around a question are fixed and in English (section 7 of `COUNCIL.md`); only the question, the purpose, the options and the items change between the two files. If a machine breaks down, its part is run again; an
answer that is there is not asked a second time to get a better one.

## What is said before the run

1. **The larger council loses to the language.** It is right in English and not right in Japanese on more items than the reverse. An item counts as right when the council decided it, and rightly. The items on which it is right in exactly
   one of the two languages are compared with the exact sign test, one-sided. Below p = 0.05 this folder says that it held; otherwise that it did not show.
2. **Of what the larger council decides in Japanese, at least 80 in 100 are right.** This is the aim, not a test: the share is given with its 95% interval (Wilson), and if it is lower, it is written as it is.

## What else is counted

- For each of the four runs: decided, right, wrong, not decided; the same for decisions of all four and of exactly three; for each judge right, wrong and no vote; the independent votes (`yoriai-measure-v2`).
- For each council: right in both languages, in English only, in Japanese only, in neither.
- By level of difficulty and by kind of promise, for people to look at, without a claim.
- The language in which the judges wrote their reasons.
- How long an answer takes on GitHub's machines, in each language.

The results go into this folder as they are, with `sealed.json` and `check.py`, whether the statements held or not.
