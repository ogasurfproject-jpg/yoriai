# The command line that conform/conform.mjs talks to

A program in any language that makes questions, records, clauses and rulings as [`COUNCIL.md`](../COUNCIL.md) and
[`CLAUSE.md`](../CLAUSE.md) say can be held to their cases with

```
node conform/conform.mjs PROGRAM [ARGS...]
```

when it offers the seven commands below (section numbers are those of COUNCIL.md and CLAUSE.md). `conform.mjs` calls `PROGRAM ARGS... COMMAND FILES...` once for every step of every case,
and compares what comes out with what the case has to give. It runs nothing of `portable/` and sends nothing anywhere.

## How it is called

- Each call is a process of its own, with its arguments as a list (no shell). Standard input is closed.
- Every file name is a full path. **Paths hold spaces**: the folders of the cases are called `case 001` and so on. A program that splits
  its arguments, or hands them to a shell, does not pass.
- The input files hold exactly the bytes of the case. Read them as bytes; do not let the language turn line ends or guess an
  encoding. Some are not UTF-8, some begin with a byte order mark, some are not JSON: that is what they test.
- A call that takes longer than its case allows (20 seconds for all the calls of one case, unless `--timeout` says otherwise), or writes
  more than 16 MiB to standard output, is stopped, and the case does not pass. The next case goes on.

## What comes back

- **Done**: exit code 0, and the lines given below for the command on standard output.
- **Refused**: exit code 1, and a line that begins with `REFUSED` on standard output: `REFUSED`, a space and any reason, or `REFUSED` alone.
  A command refuses whenever COUNCIL.md or CLAUSE.md say that the input is refused. Why it is refused is not compared, only that it is.
- **Anything else** (another exit code, exit code 1 without a `REFUSED` line, a signal) is a failure of the case, whatever the case expects.
- Lines on standard output end with a line feed (`\n`; a `\r` before it is ignored). A line is found by the word it begins with;
  other lines are ignored, so a program may print more. Digests are 64 small hexadecimal digits.
- Standard error is not read. Write what you like there; the last line of it is shown when a call fails.
- Output files are written whole, at the path given, before the program exits. They are compared byte for byte, or read as said below.

## The commands

### `question FILE`

`FILE` is a question file (COUNCIL.md, section 7). Prints

```
FINGERPRINT <SHA-256 of the question in its one form>
REQUEST <SHA-256 of the request of the first item, options as listed>
REQUEST <... the first item, options turned>
REQUEST <... the second item, as listed>
...
```

one `REQUEST` line for each item and each order, items in the order of the file, as listed before turned.

### `request FILE INDEX TURN`

`FILE` is a question file, `INDEX` the place of an item counted from 0, `TURN` 0 (as listed) or 1 (turned). Writes the request, exactly
its bytes, to standard output, and nothing else: no line feed after it. An `INDEX` that is not ASCII digits alone, or names no item, or a `TURN`
other than `0` or `1`, is refused. (`conform.mjs` only asks for items that are there.)

### `record QUESTIONFILE JUDGESFILE ANSWERSFILE OUTFILE`

Makes the record of COUNCIL.md, section 7, writes the record file to `OUTFILE` and prints `RECORD <SHA-256 of that file>`.

- `QUESTIONFILE` is a question file.
- `JUDGESFILE` is a JSON array of judges, as a record lists them, in their order. They are given as the case has them, and may be ones that a
  record cannot hold; then the command refuses.
- `ANSWERSFILE` is a JSON array of objects `{"judge": NAME, "item": ID, "turn": 0 or 1, "answer": ANSWER}`, where `ANSWER` holds
  `request_sha256`, `content`, `finish_reason`, `prompt_tokens`, `prompt_tokens_sha256`, `tokens` and `logits_sha256` as an answer in
  a record does. `conform.mjs` writes every element in this form, and gives one for every judge, item and turn, unless the case is
  about a missing answer. The values inside `ANSWER` may be anything the case tests: no judge can have given them, `tokens` may be text.
  What to do with an element of another form, or with two elements for the same judge, item and turn, is left to the program;
  `conform.mjs` never writes either.
- What is refused is what COUNCIL.md refuses: a question that is refused, judges that a record cannot hold, a missing answer, an answer to
  another request, an answer that no judge can have given. Answers for judges or items that are not there are not used.

### `check-record FILE`

`FILE` is a file that says it is a record. Checks it as `npx yoriai council --check FILE --draw 0` does: the record is made again from its
own question, judges and answers and has to be the file, byte for byte; and a judge with a name that the program knows has to be that
judge, in every part. The program knows the judges of `portable/models.json` and `portable/larger.json`, each with the `wasm_sha256` of its
module in `portable/signed_answers.json`. Prints `COUNTED <SHA-256 of FILE>`. A judge whose name the program does not know is not a
reason to refuse.

### `clause FILE`

`FILE` is a clause file (CLAUSE.md, section 5). Prints `CLAUSE <the fingerprint of the clause>`.

### `statements CLAUSEFILE STATEMENTSFILE QUESTIONOUT`

Reads the clause (refused when the clause is refused) and the statements. Prints

```
STATEMENTS <the fingerprint of the statements>
QUESTION <the fingerprint of the question that the clause and the statements make>
```

and writes that question to `QUESTIONOUT` as a question file. Its bytes are not compared (any layout will do, with or without a line feed
at the end); `conform.mjs` hands the file back to `record` as `QUESTIONFILE`.

### `ruling CLAUSEFILE STATEMENTSFILE RECORDFILE OUTFILE`

Makes the ruling of CLAUSE.md, section 5, from a record file, as `npx yoriai clause ruling` does: refused when the clause or the statements
are refused, when a judge of the clause comes from an address that does not begin with `https://` or runs on an engine that the program
does not have with that `wasm_sha256` (it has `mt32` and `mt64` of `portable/signed_answers.json`), when the record does not hold
(as `check-record`, with the clause's judges standing in for known judges of the same names), and when the record is of another question
or of other judges. Writes the ruling file to `OUTFILE` and prints `RULING <SHA-256 of that file>`.

## What a case compares

| step | compared |
|---|---|
| `question` | refused or not; `FINGERPRINT`; SHA-256 of the `REQUEST` digests, each followed by a line feed; for some, the bytes of `request FILE 0 1` |
| `record` | refused or not; SHA-256 of `OUTFILE`; `RECORD`; the decisions read from `OUTFILE` |
| `check-record` | refused or not; `COUNTED` |
| a clause case | the first step that refuses (`clause`, `statements`, or `ruling`, which counts as the record's); `CLAUSE`, `STATEMENTS`, `QUESTION`; SHA-256 of the record made by `record` from the question of `statements`; SHA-256 of the ruling file, `RULING`, and the `decision` in it; and, where the case has a ruling of the other side, whether it is the same bytes |

A clause case runs `clause`, `statements`, `record` and `ruling` one after the other, on the files of the steps before.

## What passing says

`CONFORMS N of N` says that this program, on this computer, gave what each of these cases has to give. It does not say that the program
is right on inputs that no case holds, nor anything about the judges. The cases are those of `vectors/council-v1.json`,
`vectors/clause-v1.json` and `vectors/conform-v1.json`; the report (`--report FILE`) names them by their SHA-256, and the program by the
SHA-256 of its file (a folder: of the list of its files and theirs; an argument that is no file: as it is written).

`--only council` holds a program to the questions and records alone, `--only clause` to the clause cases alone (which need `record` too).
The last line says which.
