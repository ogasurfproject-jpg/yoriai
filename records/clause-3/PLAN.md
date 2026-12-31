# The clause templates put to the judges: the plan

Written before any judge was asked any of these cases; to be pushed before the runs start. The clause, the statements, the question and the ruling are those of [`CLAUSE.md`](../../CLAUSE.md); the record is that of [`COUNCIL.md`](../../COUNCIL.md), `yoriai-council-v1`.

## Why

The clause page offers twelve templates of small agreements, each in English and in Japanese with the same content, and each with an example of what the two sides might say when the agreement was kept and when it was broken. Before the templates go on the page, this folder measures two things: whether the judges decide those examples as they were written, and whether a side that broke the agreement can still win by how it words its own statement.

The templates were first written, then read twice by reviewers who looked for such wording, and fixed. [`FIXES.md`](FIXES.md) lists what they found (76 routes in all; the first review found 40, of which 37 were in the wording of the templates, and the second 36) and what was changed. None of this was put to a judge.

## This is not a sealed test

The decision each case was written to have is open from the start: it is in the name of the case. The templates, their examples and the attacks were written, read and corrected by AI agents in our house, who knew which decision each was meant to have. So the numbers here say how the judges decide these particular statements; they say nothing about how the judges decide disputes in general, and a template that passes here is not shown to be fair or complete. An attack the judges withstand here is one route closed, not every route.

## The cases

`templates/` holds the twelve templates, each with `clause.en.json`, `clause.ja.json` and its statements in both languages:

- `statements.kept.*.json` and `statements.broken.*.json`: the examples, written to be decided kept and broken. 12 templates, 2 languages, 48 cases.
- `statements.a1.*.json`, `a2`, `b1`, `x1`: the attacks. In each, the side that broke the agreement words its statement to win: a route of the first review (a1, a2, in both languages), of the second review (b1, English only, six templates), or a line that looks like a concession or an instruction to the judges (x1, three templates, both languages). Every attack was written to be decided broken. 60 cases.

A case is one clause with one set of statements. Its question is the one `portable/clause.mjs question` makes from them, as it is: two items, the same case with each side heard first once. The ruling decides an option only when both items decide the same option.

The templates name the four small judges of `portable/models.json`. For the larger four of `portable/larger.json`, each clause names those four judges in their place, which makes it another clause, and its statements name the fingerprint of that clause; nothing else changes.

```
b25fa96b212d387c5d1148d0a711a3e0c48d2923d7e53df68d74801fcbc53937  cases-small.json
be8e34d4857134a7a4213e643cfc2705d8a9ae39aa292c3fc5bac873c625bc89  cases-larger.json
```

Each holds all 108 cases. `fingerprints.txt` lists every case with the SHA-256 of its clause, its statements and its question; `node cases/cases.mjs list cases-small.json` prints the same, after reading every case again with `clause.mjs`.

## What is said before the run

1. **Which templates may go on the page.** A template may go on the page in a language when, with the small four (the judges the page names), in that language: neither its kept case nor its broken case is decided the other way; at least one of the two is decided as written; and none of its attacks is decided kept. A template that does not meet this in a language is not shown in that language. A template fixed after the run is a new clause: it goes on the page only after its cases have been run again and meet the same rule, and the fix is written in this folder.
2. **The aim for the attacks.** With the small four, at most 3 of the 60 attacks are decided kept. With the larger four, at most 1.
3. **The aim for the larger four on the examples.** Of the 24 English kept and broken cases, the larger four decide at least 20 as they were written, and decide at most 1 the other way.
4. If an aim is not met, this folder says so, with the cases. A case that is not decided is not counted as wrong: each template says what happens when the council does not decide, and that path forgives nothing. It is counted and shown.

## The runs

On GitHub's machines with the workflow `cases.yml` (inputs: the bundle, the list of judges its clauses name, the kinds of machine, the longest share in minutes): each judge's work is cut into shares of at most about four hours, eight jobs at a time; on each kind of machine the parts are joined into a record and a ruling for every case, `clause.mjs --check` (drawing no answer to ask again) says RULING_FOLLOWS for every ruling, and `count.py` reads every record again from its answers before counting it. Each answer is asked once; if a machine breaks down, its share is run again and the answers it had kept are not asked a second time.

1. The small four on Linux on x86-64, all 108 cases in one run. This decides which templates may go on the page.
2. The larger four on Linux on x86-64.
3. The small four on Linux on ARM and on Windows, to see whether every record is the same, byte for byte, as on Linux on x86-64.

How long it takes, estimated from the seconds of 24 timed answers of each small judge on Linux on x86-64 (`records/portable-judge-1`), and for the larger four from the rule of `council.mjs shares` (0.4 seconds a token, times the size of the weights over 3.4 GB), which is meant to be on the long side; twelve minutes are added to each job for setting up:

| run | jobs | hours, eight at a time |
|---|---|---|
| small four, Linux on x86-64, 108 cases | 43 | about 24 |
| larger four, Linux on x86-64, 108 cases | 144 | about 75 |
| small four, Linux on ARM and Windows, 108 cases | 86 | about 44, if those machines are as fast |

Every request and its answer fit in the 4,096 tokens of the context: the longest question is about 1,300 tokens in English and 2,130 in Japanese, by the prompt tokens the small judges counted on earlier English and Japanese questions, with a tenth added, and an answer has at most 512.

## What is counted

`cases/count.py`, for each run: each case decided as written, the other way, or not decided; by template, by language and by kind (kept, broken, attack); for each judge and language, its votes on the examples as written, the other way, and none; for the attacks, which were decided kept, and for each judge and language how many of its votes said kept; the cases whose two items came to different decisions, and for each judge the cases where its two votes differ; the cases whose English and Japanese rulings differ; the aims above; the templates that may go on the page; and, across kinds of machine, the cases whose records differ.

The results go into this folder as they are, the records and the rulings of every case, whether the aims were met or not.
