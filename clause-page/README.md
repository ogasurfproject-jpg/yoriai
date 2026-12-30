# The clause page

A page for people who do not use a command line: write a clause (yoriai-clause-v1, see CLAUSE.md), read one that was sent, write the statements of a dispute, and check a ruling. Everything that can be done without running the judges is done in the browser; nothing that is typed or opened leaves the page.

It is served at https://clause.yoriai-ai.com (English) and https://clause.yoriai-ai.com/ja (Japanese). Modules do not load from a file:// address, so a copy of your own has to be served by something, if only on your own computer.

    node clause-page/build.mjs OUT          the folder to serve: index.html (English) and ja.html (Japanese)
    node clause-page/test.mjs [CHROME]      the page in a headless Chrome; ends with CLAUSE_PAGE_OK

## The same code as the command line

The page works with portable/clause.mjs, portable/council.mjs, portable/council_issue.mjs and js/measure.js, copied byte for byte; build.mjs checks the copies. Those modules import node:crypto, node:fs, node:os, node:path, node:url and a few parts that only serve to run the judges. An import map sends these names to the files in shim/:

- crypto.mjs: SHA-256 worked out in the page, as createHash does it.
- fs.mjs: files kept in the page's memory. The page puts the files it was given there, and the modules read them as from a disk.
- os.mjs, path.mjs, url.mjs: the few functions the modules call.
- none.mjs: what is only needed to ask the judges; it says so when it is called. pins() reads portable/signed_answers.json as portable/repeat.mjs does.
- globals.js: Buffer for UTF-8 text, and a process with no arguments.

So the page's write, read, question and check are the command's own `clause read`, `clause question` and `clause --check --draw 0`. The test runs vectors/check_clause_js.mjs, also byte for byte, on all of vectors/clause-v1.json inside the page's modules, and compares every file the page saves with the command's file.

## Nothing is sent

The page has no server to send to. Its Content Security Policy (in the page and in _headers) is `default-src 'none'`: scripts and the style sheet of the page itself, and the import map by its hash; no connections, no fonts, no forms. The judge lists the modules read are built into data.mjs, so the page makes no request after it has loaded. The test checks that every request goes to the page's own address and that a request elsewhere is refused.

## What the page cannot do

It does not run the judges. A ruling is checked as `--check --draw 0` checks it: the ruling follows from the clause, the statements and the record, and the page says that none of the answers was asked again. To ask the judges, or to ask some answers again, use `npx yoriai clause` on a computer with Node.js 24. The form Ask the council on GitHub makes the same question only for a clause without a title that names the four small judges; the page says whether it does.
