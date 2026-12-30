# Holding your own program to the cases

[`COUNCIL.md`](../COUNCIL.md) and [`CLAUSE.md`](../CLAUSE.md) say every byte of a question, a record, a clause and a ruling, so that anybody can
write a program of their own, in any language, and get the same files. This folder checks such a program against all the cases there are,
on your computer, without anything of ours running beside it and without sending anything anywhere.

```
node conform/conform.mjs ./your-program
node conform/conform.mjs python3 your_program.py --report report.json
node conform/conform.mjs --only council ./your-program        if it makes records but no rulings
```

Your program offers seven commands on its command line: [`CONTRACT.md`](CONTRACT.md). `conform.mjs` (Node.js 20 or later) puts the cases of
[`vectors/council-v1.json`](../vectors/council-v1.json), [`vectors/clause-v1.json`](../vectors/clause-v1.json) and
[`vectors/conform-v1.json`](../vectors/conform-v1.json) to it, several at a time, and compares what comes out. Every answer is in those
files, so it runs nothing of `portable/` or `python/`.

The last line is `CONFORMS 472 of 472 council-v1 clause-v1 conform-v1`, or `CONFORMS_NOT` with how many matched. Above it, each case that
did not pass is named, with the folder that holds its input files, what your program gave and what the case wanted.

**What it says.** That your program, on your computer, gave what these cases have to give. Not that it is right on other inputs, and nothing
about the judges, whose answers in these cases are made up.

`--report FILE` writes what was run and what came out: the SHA-256 of each file of the cases, the SHA-256 of your program's file (of a
folder: of the list of its files and theirs; an argument that is no file is written as it is, so leave your name out of it), the number of
cases, and the names of those that did not pass. It holds no name, no machine and no time, so the same program with the same result gives
the same file, and its SHA-256 is printed. A case that took longer than `--timeout` seconds (20 by default) on a slow computer does not pass.

## The examples

```
node conform/conform.mjs node conform/examples/js.mjs          portable/council.mjs and portable/clause.mjs
node conform/conform.mjs python3 conform/examples/python.py    python/yoriai_council.py and python/yoriai_clause.py
```

Both pass every case. They are thin: a few lines each that turn the seven commands into calls of the programs of this repository.

## Are the cases enough?

`node conform/test.mjs` breaks `portable/council.mjs` and `portable/clause.mjs` in one place at a time, in copies of their own (a decision at
half of the judges, a vote that turns with the options and still counts, the record indented by two spaces, a fingerprint in capital
letters, a hidden character let through, a name told apart that should not be, and so on), and holds each broken copy to the cases. Every
one has to be caught. One that is not shows a rule that no case holds a program to, and a case goes into
[`vectors/make_conform_vectors.mjs`](../vectors/make_conform_vectors.mjs), which writes `vectors/conform-v1.json` again, byte for byte:

```
node vectors/make_conform_vectors.mjs --out /tmp/conform-v1.json && cmp /tmp/conform-v1.json vectors/conform-v1.json
```
