# The clause page

A page for people who do not use a command line: write a clause (yoriai-clause-v1, see CLAUSE.md), read one that was sent, write the statements of a dispute, and check a ruling. Everything that can be done without running the judges is done in the browser; nothing that is typed or opened leaves the page.

It is served at https://clause.yoriai-ai.com (English) and https://clause.yoriai-ai.com/ja (Japanese). Modules do not load from a file:// address, so a copy of your own has to be served by something, if only on your own computer.

    node clause-page/build.mjs OUT          the folder to serve: index.html (English) and ja.html (Japanese)
    node clause-page/test.mjs [CHROME]      the page in a headless Chrome; ends with CLAUSE_PAGE_OK
    node clause-page/ask-test.mjs [CHROME]  the page that asks the judges, with stand-ins for the judges; ends with ASK_PAGE_OK
    node clause-page/lint-test.mjs [CHROME] [--normal FILE]  the watch of portable/clause_lint.mjs pressed on both pages with playwright-core; ends with LINT_PAGE_OK
    node clause-page/browsers-test.mjs safari|firefox|edge|webkit  the pages in another browser, through its own WebDriver; ends with BROWSER_OK

## The same code as the command line

The page works with portable/clause.mjs, portable/clause_lint.mjs, portable/council.mjs, portable/council_issue.mjs and js/measure.js, copied byte for byte; build.mjs checks the copies. Those modules import node:crypto, node:fs, node:os, node:path, node:url and a few parts that only serve to run the judges. An import map sends these names to the files in shim/:

- crypto.mjs: SHA-256 worked out in the page, as createHash does it.
- fs.mjs: files kept in the page's memory. The page puts the files it was given there, and the modules read them as from a disk.
- os.mjs, path.mjs, url.mjs: the few functions the modules call.
- none.mjs: what is only needed to ask the judges; it says so when it is called. pins() reads portable/signed_answers.json as portable/repeat.mjs does.
- globals.js: Buffer for UTF-8 text, and a process with no arguments.

So the page's write, read, question and check are the command's own `clause read`, `clause question` and `clause --check --draw 0`. The test runs vectors/check_clause_js.mjs, also byte for byte, on all of vectors/clause-v1.json inside the page's modules, and compares every file the page saves with the command's file.

## What the watch says

portable/clause_lint.mjs reads the clause and the statements as they are typed (on the page that asks: as they were opened) and says, under the field and naming the line, what a judge could read as something other than one side's claim (CLAUSE.md, "A watch beside the format", has the list), and statements that by an estimate come near a judge's room or over it. It says it in the page's language first and then in the other: a look in red, a warning in black. It holds no button back. When there is a look, the line beside the buttons that make the question asks both sides to read what stands in red first. The watch changes no byte of any file. What is typed or pasted goes into the files in one plain form, which the page says when it changed something (tabs become spaces, characters that show nothing are left out, marks such as <s> get a space); what the page saves is still the file the command makes from the same text.

lint-test.mjs presses the two pages in Chrome at 1440 by 900 and at 360 pixels wide, in English and in Japanese: three holes, each fixed again, going back and on, the page closed and opened again, copy, save, the question file and the verdict with the stand-in judges of ask-test.mjs, and ordinary statements that must show nothing (--normal names a module that exports them as NORMAL). It needs playwright-core and a Chrome of its own; it downloads no browser.

browsers-test.mjs asks what differs from browser to browser: whether the page's modules give the command line's bytes there, whether files open and save, whether the watch says what it finds, and what the page that asks says a browser can do. .github/workflows/browsers.yml runs it in Safari on macOS, in Firefox on Linux and Windows, and in Edge. On 2026-12-31 the pages were gone through in WebKitGTK 2.52.6, which is built from the same engine as Safari: every step of the clause page held, and the page that asks said that the judges cannot be asked there, for want of shared memory.

## Nothing is sent

The page has no server to send to. Its Content Security Policy (in the page and in _headers) is `default-src 'none'`: scripts and the style sheet of the page itself, and the import map by its hash; no connections, no fonts, no forms. The judge lists the modules read are built into data.mjs, so the page makes no request after it has loaded. The test checks that every request goes to the page's own address and that a request elsewhere is refused.

## What the page cannot do

It does not run the judges. A ruling is checked as `--check --draw 0` checks it: the ruling follows from the clause, the statements and the record, and the page says that none of the answers was asked again. To ask the judges in a browser, use the page that asks them (below); to ask some answers of a record again, use `npx yoriai clause` on a computer with Node.js 24. The form Ask the council on GitHub makes the same question only for a clause without a title that names the four small judges; the page says whether it does.

## The page that asks the judges

ask.html (English, served at /ask) and ask-ja.html (Japanese, /ask-ja) run the four small judges of a clause in the visitor's browser and write record.json and ruling.json, the files `npx yoriai clause` writes, byte for byte. The other side can do the same in their own browser and compare the fingerprint of the ruling.

- It opens clause.json and statements.json, or a question.json alone (then it writes the record and no ruling, and asks the four small judges of portable/models.json).
- Each judge runs in a worker of its own: replay/worker.mjs, copied byte for byte, as on replay.yoriai-ai.com. The worker checks a signed record of records/attested-judge-3 that names the engine, fetches the judge's file from the address in the clause, hashes all of it against the clause, keeps it in the browser's private storage, compares the engine's bytes, and answers. Every request is made by requestOf of portable/council.mjs; the record is made by recordOf and fileOf, the ruling by rulingOf of portable/clause.mjs. ask.mjs only does what ask() in council.mjs does with its child process: it sends each request and keeps each answer as it comes, so a page that was closed goes on where it stopped.
- A judge's file can be deleted when the judge is done. The answers of one judge can be saved as the file `council.mjs part` writes, and opened on another computer; `council.mjs join` reads the same files.
- The larger judges (larger.json, about 16 GB of memory) are not run here; the page says so and gives the command.
- The other side wrote the files, so the page says what they are. For each judge it says, as `clause read` does, whether it is the judge this program knows by that name, NOT that judge (a part of it is another), or none it knows; judges it does not know are asked only after the person has ticked a box. What a clause says of a judge besides its name (maker, url) is held to the rules of a text and to a length, and a file over 16 MB is not read. In the verdict the page speaks in its own words only; the clause's outcome stands apart as a quotation, the sides are quoted, and a sentence says what the ruling is not.
- Answers that came from a file are kept apart from answers asked here: each row says how many came from a file, and the ruling says, in red, which judges' answers were not asked in this browser. The record itself does not say, by design: it is the same bytes wherever the judges were asked, and `npx yoriai clause --check` asks them again. Every answer is checked as it arrives, from a judge or from a file, with recordOf; one that no judge can have given is refused there and never kept. The kept answers of a judge can be deleted, and the files that were open can be closed.
- Answers are kept in the browser under the question's fingerprint, the judge's name, its weights and its engine, so that another clause that names another file by the same name does not find them. Two tabs of the page write what they keep together, not over each other.

This page has to fetch and needs shared memory, so its policy is not the clause page's. ask-build.mjs gives its own paths (/ask, /ask-ja and /council/*) their policy in _headers: the clause page's policy is taken away with `! Content-Security-Policy`, and this one is given, with Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy. It may connect to its own address and to huggingface.co and its file hosts, nothing else. Each HTML file also names its policy itself, so a host that ignores _headers cannot widen the clause page; at worst it narrows this one.

ask-test.mjs builds the folder, puts ask-fake.mjs in place of the engines' glue (only in the test), and serves four test judges under the name huggingface.co on 127.0.0.1. It goes through too little room, a file with the wrong fingerprint, a judge that stops in the middle, a page closed and opened again, the answers files, the Japanese page and a phone 360 pixels wide, and checks the files against recordOf, `clause ruling` and `council join`, and that no request goes anywhere but this computer and huggingface.co.

ask-drive.mjs opens the page in Chrome and asks one judge, or makes the record of answers files. The workflow council-page.yml (started by hand) asks the four real judges the question of records/clause-1, one judge in each job, and checks that the record the page makes is the one the command line made on three kinds of machine.
