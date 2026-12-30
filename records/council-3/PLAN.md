# Four larger judges on sixty new disputes: the plan

Written and pushed before any judge was asked these questions. The form is [`COUNCIL.md`](../../COUNCIL.md), `yoriai-council-v1`.

## Why

The four judges of [`council-1`](../council-1/) are small, of 2 to 4 billion weights, and weak: on sixty items about rules they decided 39, 28 of them rightly. Larger open models can be run with the same bits on
every computer too ([`portable/larger.json`](../../portable/larger.json)): Gemma 4 12B (Google), Phi-4 14B (Microsoft), Ministral 3 8B (Mistral AI) and Qwen3 8B (Alibaba).

These four were chosen because of how eight open models answered the 180 questions of our three published sets ([`attested-judge-2`](../attested-judge-2/)): on the 179 with a right answer, three or more of these four agreed on
153 and were right on 136. **A choice made by results on some questions says nothing when it is tried on the same questions.** So here are sixty others.

## The questions

`disputes60.json`: sixty short cases, each a rule and what happened; the question is whether the rule was kept. SHA-256 of the file: `d68074e0f576441d041d8c9f98828560ea1d6415109fc1a53adf5ca9d3c95b9e`.

They were written after the four had been chosen, by another AI agent in our house, which did not know how any judge would answer. A short program computes the right answer of every item from its numbers, dates and conditions: thirty kept, thirty
broken, ten kinds of rule, three levels of difficulty. Another agent answered all sixty from the text alone and agreed with the program on every one; one item was then worded more clearly, without a change of its answer. Of 171 simple
tricks (the length of a text, a single word in it, always the first option) none guesses more than 36 of the 60.

The right answers are sealed until the runs are done. Whoever chose the judges and starts the runs has not opened them:

```
c5bbf82a262fbcd0c73d5cff28057803e498ed8ecc7eafe484085d70c93e23c3  sealed.json
c201526d013d5f2e8eddf91221a06916f16597366c907785e0feec921d27ec22  check.py
```

## The runs

The same question file is put to the four small judges and to the four larger ones (`council.yml`, once with `portable/models.json` and once with `portable/larger.json`), each on Linux on x86-64, Linux on ARM and Windows. If a machine
breaks down, its part is run again; an answer that is there is not asked a second time to get a better one.

Added on 2026-12-30, before either record was there: the larger council takes GitHub's machines about ten hours on each kind of machine. It is run on Linux on x86-64 first, and the seal is opened when both councils have a record
on that kind. The run on ARM and Windows follows and has to come to the same file (`council.yml` with `expect`); it cannot change a decision, only show that the record is not the same everywhere, which would be written here.

## What is said before the run

1. **The larger council is right on more of the sixty items than the small one.** An item counts as right when the council decided it, and rightly. The items on which only one of the two is right are compared with the exact sign test, one-sided. Below
   p = 0.05 this folder says that it held; otherwise that it did not show.
2. **Of what the larger council decides, at least 85 in 100 are right.** This is the aim, not a test: the share is given with its 95% interval (Wilson), and if it is lower, it is written as it is.

## What else is counted

- Is each record the same file, byte for byte, on the three kinds of machine?
- For each council: decided, right, wrong, not decided; the same for decisions of all four and of exactly three; for each judge right, wrong and no vote; the independent votes (`yoriai-measure-v2`).
- By level of difficulty and by kind of rule, for people to look at, without a claim.
- How long an answer takes on GitHub's machines.

The results go into this folder as they are, with `sealed.json` and `check.py`.
