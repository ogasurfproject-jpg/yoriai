#!/usr/bin/env node
// yoriai: how many independent judgements a panel of AI judges holds (yoriai-measure-v2).
const USAGE = `yoriai measure INPUT.json                     the answer, offline (INPUT is the JSON the service takes)
yoriai measure VOTES.csv [--gold GOLD.csv]    long format, one judgement per row: voter,question,label (GOLD: question,label)
yoriai measure RESULTS.json --from promptfoo [--question-var NAME]   the judges of a promptfoo run (promptfoo eval -o results.json)
yoriai measure LOG.json --from inspect [--scorers a,b]   the judges of an Inspect AI eval log as JSON (inspect log dump LOG.eval)
yoriai measure TEST_RUN.json --from deepeval   the judges of a DeepEval test run (results_folder or DEEPEVAL_RESULTS_FOLDER)
yoriai convert promptfoo|inspect|deepeval FILE [...]   the votes only, as JSON, with the question ids to key gold by
yoriai measure ... --receipt                  measure at https://yoriai-ai.com, record it in the public log, check the receipt here
yoriai measure ... --publish                  the same, and publish the answer (never the input) with a badge; checked here
yoriai measure ... --out ANSWER.json          also write the answer to a file
yoriai published INDEX [--base URL]           check a published answer against the live log (LOG.md, section 9)
yoriai verify-receipt ANSWER.json [--request REQUEST.json]   check a receipt of the public log
yoriai replay [MODEL [QUESTION ...]]          ask one of the signed answers again on this computer and compare to the last bit
              [--threads N] [--dir FOLDER] [--weights FILE] [--out REPORT.json] [--check]   (the model is fetched once, 2 to 3 GB)
yoriai selftest                               the repository's conformance checkers, on this package's files
yoriai provenance                             the commit the files come from, and every SHA-256 checked
yoriai version

Exit status: 0 when the command succeeded, 1 when a check failed or the input was refused, 2 on a usage error.`;
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as Y from "./index.js";

function opts(argv, flags = []) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.includes(a)) o[a] = true;
    else if (a.startsWith("--")) {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      o[a] = argv[++i];
    } else pos.push(a);
  }
  return [pos, o];
}

// A small CSV reader (RFC 4180 quoting) with a header row; JSON Lines when the name ends in .jsonl or .ndjson.
function readRows(path) {
  const text = readFileSync(path, "utf8").replace(/^﻿/, "");
  if (/\.(jsonl|ndjson)$/i.test(path)) return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, k) => [h, r[k] ?? ""])));
}

function fromTool(path, o) {
  const doc = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  if (o["--from"] === "promptfoo") return Y.fromPromptfoo(doc, { questionVar: o["--question-var"] ?? null });
  if (o["--from"] === "inspect") return Y.fromInspect(doc, { scorers: o["--scorers"] ? o["--scorers"].split(",").filter(Boolean) : null });
  if (o["--from"] === "deepeval") return Y.fromDeepeval(doc);
  throw new Error(`--from takes promptfoo, inspect or deepeval, not ${o["--from"]}`);
}

function input(path, o) {
  const cols = { voter: o["--voter"] ?? "voter", question: o["--question"] ?? "question", label: o["--label"] ?? "label" };
  const args = o["--from"] ? fromTool(path, o) : /\.json$/i.test(path) ? JSON.parse(readFileSync(path, "utf8")) : { votes: Y.votesFromRows(readRows(path), cols) };
  if (o["--gold"]) {
    args.gold = {};
    for (const r of readRows(o["--gold"])) if (String(r[cols.label] ?? "") !== "") args.gold[String(r[cols.question])] = String(r[cols.label]);
  }
  return args;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "measure") {
    const [pos, o] = opts(rest, ["--receipt", "--publish"]);
    if (pos.length !== 1) { console.log(USAGE); return 2; }
    const args = input(pos[0], o);
    const answer = o["--receipt"] || o["--publish"] ? await Y.measureWithReceipt(args, { base: o["--base"] ?? Y.BASE, publish: !!o["--publish"] }) : Y.measure(args);
    const text = JSON.stringify(answer, null, 2);
    if (o["--out"]) writeFileSync(o["--out"], text + "\n");
    console.log(text);
    return answer.error ? 1 : 0;
  }
  if (cmd === "convert") {
    const [pos, o] = opts(rest);
    if (pos.length !== 2) { console.log(USAGE); return 2; }
    console.log(JSON.stringify(fromTool(pos[1], { ...o, "--from": pos[0] }), null, 2));
    return 0;
  }
  if (cmd === "published" && rest.length) {
    const [pos, o] = opts(rest);
    const got = await Y.published(pos[0], { base: o["--base"] ?? Y.BASE });
    for (const c of got.checks) console.log(`${c.check}: ${c.why}`);
    const ok = got.checks.every((c) => c.ok);
    console.log(ok ? "PUBLICATION_VERIFIED" : "PUBLICATION_FAILED " + got.checks.filter((c) => !c.ok).map((c) => c.check).join(", "));
    return ok ? 0 : 1;
  }
  if (cmd === "verify-receipt" && rest.length) {
    const [pos, o] = opts(rest);
    const doc = JSON.parse(readFileSync(pos[0], "utf8"));
    const [receipt, answer] = doc.receipt && typeof doc.receipt === "object" ? [doc.receipt, doc] : [doc, null];
    const request = o["--request"] ? JSON.parse(readFileSync(o["--request"], "utf8")) : null;
    const rows = await Y.verifyReceipt(receipt, { request, answer, key: o["--key"] ?? null });
    for (const r of rows) console.log(`${r.check.padEnd(22)} ${r.ok ? "ok " : "BAD"}  ${r.why}`);
    const ok = rows.every((r) => r.ok);
    console.log(ok ? "RECEIPT_VERIFIED" : "RECEIPT_FAILED " + rows.filter((r) => !r.ok).map((r) => r.check).join(", "));
    return ok ? 0 : 1;
  }
  if (cmd === "replay") return (await import("./ref/portable/repeat.mjs")).main(rest, "npx yoriai replay");
  if (cmd === "selftest") {
    const p = spawnSync(process.execPath, [fileURLToPath(new URL("./ref/vectors/check_js.mjs", import.meta.url))], { encoding: "utf8" });
    process.stdout.write(p.stdout + p.stderr);
    return p.status === 0 && p.stdout.trim().split("\n").pop() === "VECTORS_PASS" ? 0 : 1;
  }
  if (cmd === "provenance") {
    const p = Y.provenance();
    console.log(JSON.stringify(p, null, 2));
    const ok = !p.mismatched.length && !p.missing.length;
    console.log(ok ? `PROVENANCE_OK ${p.files} files, ${p.repository} at ${p.commit}` : "PROVENANCE_FAILED");
    return ok ? 0 : 1;
  }
  if (cmd === "version") {
    const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    console.log(`yoriai ${pkg.version} (${Y.SPEC}; measure.js ${Y.VERSION})`);
    return 0;
  }
  console.log(USAGE);
  return 2;
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error("yoriai: " + e.message); process.exit(1); });
