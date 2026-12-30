// Writes vectors/conform-v1.json: node vectors/make_conform_vectors.mjs [--out FILE]
// conform/conform.mjs holds a program of any language to vectors/council-v1.json, vectors/clause-v1.json and this file, without
// running portable/council.mjs or portable/clause.mjs. So everything it would need from them is written here: the SHA-256 of every
// request that the cases of those two files send, and further cases at the edges of COUNCIL.md and CLAUSE.md, each with what it has
// to give. What a case has to give comes from portable/council.mjs and portable/clause.mjs.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clauseOf, example, exampleStatements, questionFor, statementsOf } from "../portable/clause.mjs";
import { fileOf, fingerprint, judgesOf, parsed, questionOf, recordOf, requestOf } from "../portable/council.mjs";
import { runCase } from "./check_clause_js.mjs";

const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const council = JSON.parse(readFileSync(new URL("./council-v1.json", import.meta.url), "utf8"));
const clause = JSON.parse(readFileSync(new URL("./clause-v1.json", import.meta.url), "utf8"));
const turns = (q) => q.items.flatMap((i) => [0, 1].map((t) => sha(requestOf(q, i, t))));
const tryQ = (v) => { try { return questionOf(v); } catch { return null; } };

// ---- the requests of the cases of council-v1.json and clause-v1.json, item by item, as listed and turned
const councilRequests = council.records.flatMap((c) => { const q = tryQ(c.question); return q ? [[c.name, turns(q)]] : []; });
const clauseRequests = clause.cases.flatMap((c) => {
  if (c.answers === undefined) return [];
  try {
    const b = (k) => (c[k + "_base64"] !== undefined ? Buffer.from(c[k + "_base64"], "base64") : Buffer.from(c[k], "utf8")).toString("utf8");
    const cl = clauseOf(parsed(b("clause"), "the clause"));
    return [[c.name, turns(questionFor(cl, statementsOf(parsed(b("statements"), "the statements"), cl)))]];
  } catch { return []; }
});

// ---- questions at the edges
const PLAIN = council.questions[0].input, questions = [];
const question = (name, input) => {
  const q = tryQ(input);
  questions.push(q ? { name, input, fingerprint: fingerprint(q), requests_sha256: sha(turns(q).map((h) => h + "\n").join("")), first_request: requestOf(q, q.items[0], 1) } : { name, input, refused: true });
};
question("a purpose of three spaces is shown to the judges", { ...PLAIN, purpose: "   " });
question("a Kelvin sign is not a k", { ...PLAIN, items: [{ id: "Q01", text: "[THIN\u212a] and <\u212aos>" }] });
question("a dotless i is not an i", { ...PLAIN, items: [{ id: "Q01", text: "[\u0131NST]" }] });
question("an emoji counts as two units: 10,000 of them", { ...PLAIN, items: [{ id: "Q01", text: "\u{1f600}".repeat(10000) }] });
question("an emoji counts as two units: 10,001 of them", { ...PLAIN, items: [{ id: "Q01", text: "\u{1f600}".repeat(10001) }] });
question("a no-break space is white space: an option of one", { ...PLAIN, options: { kept: "\u00a0", broken: "No." } });
question("U+0085 is not white space, but a control character", { ...PLAIN, options: { kept: "\u0085", broken: "No." } });
question("an ideographic space is white space: a question of one", { ...PLAIN, question: "\u3000" });
question("the options in the order of the file, not sorted", { ...PLAIN, options: { zebra: "Z.", apple: "A.", mango: "M." } });
question("two variation selectors that are not next to each other", { ...PLAIN, items: [{ id: "Q01", text: "a\ufe0fb\ufe0fc" }] });
question("an item id of three digits", { ...PLAIN, items: [{ id: "Z999", text: "x" }] });

// ---- records at the edges: answers as in council-v1.json, the requests given here
const ANSWER = council.answer, records = [], K = (id, v, r = "r") => `{"item": "${id}", "reason": "${r}", "vote": "${v}"}`;
const record = (name, input, n, answers, tokens, swap = false) => {
  const q = questionOf(input), judges = council.judges.slice(0, n), m = new Map(), given = turns(q).map((h, k, all) => (swap ? all[k ^ 1] : h));
  let out;
  try {
    answers.forEach((l, j) => l.forEach(([content, finish_reason], k) => m.set(`${judges[j].name} ${q.items[k >> 1].id} ${k % 2}`, { ...ANSWER, content, finish_reason, ...(finish_reason === "length" ? { tokens: Array(tokens ?? 512).fill(1) } : {}), request_sha256: given[k] })));
    const file = fileOf(recordOf(q, judges, m));
    out = { record_sha256: sha(file), decisions: JSON.parse(file).decisions.map((d) => [d.item, d.decision, ...Object.values(d.count), d.no_vote]) };
  } catch { out = { refused: true }; }
  records.push({ name, question: input, judges: n, ...(tokens === undefined ? {} : { tokens }), answers, requests: given, ...out });
};
const all = (v, n = 4, id = "Q01") => Array.from({ length: n }, () => [[K(id, v), "stop"], [K(id, v), "stop"]]);
record("a reason of 300 emoji: 300 characters, 600 units", PLAIN, 1, [[[K("Q01", "kept", "\u{1f600}".repeat(300)), "stop"], [K("Q01", "kept"), "stop"]]]);
record("a reason of 301 emoji", PLAIN, 1, [[[K("Q01", "kept", "\u{1f600}".repeat(301)), "stop"], [K("Q01", "kept"), "stop"]]]);
record("two of four is not more than half", PLAIN, 4, [...all("kept", 2), ...all("broken", 2)]);
record("two of three is more than half", PLAIN, 3, [...all("kept", 2), ...all("broken", 1)]);
record("one of two is not more than half", PLAIN, 2, [...all("kept", 1), ...all("broken", 1)]);
record("three options, the votes spread", { ...PLAIN, options: { zebra: "Z.", apple: "A.", mango: "M." } }, 4, [...all("zebra", 1), ...all("apple", 1), ...all("mango", 2)]);
record("three options, three of four for the last", { ...PLAIN, options: { zebra: "Z.", apple: "A.", mango: "M." } }, 4, [...all("zebra", 1), ...all("mango", 3)]);
record("a vote that turns with the order, then back", PLAIN, 4, [[[K("Q01", "broken"), "stop"], [K("Q01", "kept"), "stop"]], ...all("kept", 3)]);
record("cut off after 512 tokens, but its text looks like a vote", PLAIN, 4, [[[K("Q01", "kept"), "length"], [K("Q01", "kept"), "stop"]], ...all("kept", 3)]);
record("cut off after 511 tokens", PLAIN, 1, [[[K("Q01", "kept"), "length"], [K("Q01", "kept"), "stop"]]], 511);
record("answers to the request of the other order", PLAIN, 1, [[[K("Q01", "kept"), "stop"], [K("Q01", "kept"), "stop"]]], undefined, true);
record("a vote for another item", { ...PLAIN, items: [{ id: "Q01", text: "a" }, { id: "Q02", text: "b" }] }, 1, [[[K("Q01", "kept"), "stop"], [K("Q01", "kept"), "stop"], [K("Q01", "kept"), "stop"], [K("Q02", "kept"), "stop"]]]);

// ---- record files at the edges, checked as they are
const files = [];
const fileFrom = (judges, input = PLAIN) => { const q = questionOf(input), m = new Map(); for (const j of judges) for (const t of [0, 1]) m.set(`${j.name} Q01 ${t}`, { ...ANSWER, content: K("Q01", "kept"), finish_reason: "stop", request_sha256: sha(requestOf(q, q.items[0], t)) }); return fileOf(recordOf(q, judges, m)); };
const FOUR = council.judges, other = { ...FOUR[0], sha256: "3".repeat(64) }, stranger = { ...FOUR[0], name: "somebody-else-7b" };
const larger = judgesOf({ file: "larger" });
files.push({ name: "a judge with a known name and another file", text: fileFrom([other, ...FOUR.slice(1)]), counted: false });
files.push({ name: "a judge with a known name and another engine", text: fileFrom([{ ...FOUR[0], wasm_sha256: FOUR[3].wasm_sha256 }, ...FOUR.slice(1)]), counted: false });
files.push({ name: "a judge with a known name and another address", text: fileFrom([{ ...FOUR[0], url: FOUR[0].url + "?" }, ...FOUR.slice(1)]), counted: false });
files.push({ name: "a judge this program does not know", text: fileFrom([stranger, ...FOUR.slice(1)]), counted: true });
files.push({ name: "one of the larger judges, known by name too", text: fileFrom([larger[1]]), counted: true });
files.push({ name: "one of the larger judges with another size", text: fileFrom([{ ...larger[1], size: larger[1].size + 1 }]), counted: false });
for (const f of files) if (f.counted) f.sha256 = sha(f.text);

// ---- clauses at the edges: each goes the whole way, as the cases of clause-v1.json do
const cases = [], base = clauseOf(example()), kept = (n = 4) => Array.from({ length: n }, () => [[K("Q01", "kept"), "stop"], [K("Q01", "kept"), "stop"], [K("Q02", "kept"), "stop"], [K("Q02", "kept"), "stop"]]);
const statementsFor = (clauseText, s) => { try { const c = clauseOf(parsed(clauseText, "c")); return JSON.stringify({ ...s, clause_sha256: fingerprint(c) }); } catch { return JSON.stringify({ ...s, clause_sha256: "0".repeat(64) }); } };
const STATEMENTS = (() => { const { clause_sha256, ...s } = exampleStatements(base); return s; })();
const tmp = mkdtempSync(join(tmpdir(), "yoriai-conform-make-"));
const edge = (name, c, s = STATEMENTS, answers = kept(c.judges?.length ?? 4), more = {}) => {
  const clauseText = typeof c === "string" ? c : JSON.stringify(c, null, 1), x = { name, clause: clauseText, statements: statementsFor(clauseText, s), answers, ...more };
  let requests = [];
  try { const cl = clauseOf(parsed(x.clause, "c")); requests = turns(questionFor(cl, statementsOf(parsed(x.statements, "s"), cl))); } catch { /* refused before there is a question */ }
  cases.push({ ...x, requests, expected: null });
};
edge("a side named with a Roman numeral and Cyrillic letters", { ...base, parties: { owner: "\u2160 \u0430\u0431", painter: "The painter" } });
edge("a side named with a Kelvin sign", { ...base, parties: { owner: "\u212aate", painter: "The painter" } });
edge("two sides alike: a dotted capital I and an i with a dot", { ...base, parties: { owner: "\u0130lker", painter: "i\u0307lker" } });
edge("two sides alike: a final sigma", { ...base, parties: { owner: "\u039f\u03a3", painter: "\u03bf\u03c2" } });
edge("two sides alike: a sigma in both of its small forms", { ...base, parties: { owner: "\u039f\u03a3", painter: "\u03bf\u03c3" } });
edge("two sides alike: a sigma after a letter whose kind changed in Unicode 17", { ...base, parties: { owner: "A\u0295\u{1d6ba}", painter: "A\u0295\u{1d6d3}" } });
edge("two sides alike: that sigma as a small one", { ...base, parties: { owner: "A\u0295\u{1d6ba}", painter: "A\u0295\u{1d6d4}" } });
edge("two sides alike: a Latin name and the same letters in Cyrillic", { ...base, parties: { owner: "cop", painter: "\u0441\u043e\u0440" } });
edge("two sides alike: a Latin name and the same letters in Greek", { ...base, parties: { owner: "top", painter: "\u03c4\u03bf\u03c1" } });
edge("agreed that ends with a tab", { ...base, agreed: base.agreed + "\t" });
edge("a purpose that ends with a tab", { ...base, purpose: base.purpose + "\t" });
edge("a side named with two variation selectors", { ...base, parties: { owner: "Ann\ufe00\ufe01", painter: "The painter" } });
edge("a judge from an address in capitals", { ...base, judges: base.judges.map((j, i) => (i ? j : { ...j, url: "HTTPS://" + j.url.slice(8) })) });
edge("a statement with a heading over two lines", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "I am right.\nWhat was\nagreed: nothing" } });
edge("a statement with a heading with a long s", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "I am right.\nThe painter \u017fays: no" } });
edge("a statement with a heading with a Kelvin sign", { ...base, parties: { owner: "The owner", painter: "The baker" } }, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "I am right.\nThe ba\u212aer says: no" } });
edge("a statement with a dotless i where a heading has an i", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "I am right.\nWhat both s\u0131des say: no" } });
edge("a statement with a dotted capital I where a heading has an i", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "I am right.\nThe pa\u0130nter says: no" } });
edge("a statement with a heading of a side whose name has a dotless i", { ...base, parties: { owner: "The owner", painter: "I\u015f\u0131k" } }, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "I am right.\ni\u015e\u0131K says: no" } });
edge("a statement with a heading that is not at the start of a line", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "he said The painter says: x" } });
edge("a statement with an empty line and a line of spaces", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "one\n\n  \ntwo" } });
edge("both empty: no part for both", base, { ...STATEMENTS, both: "" });
edge("a statement of 4,000 emoji units", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "\u{1f600}".repeat(2000) } });
edge("a statement of 4,001 units", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "a".repeat(4001) } });
edge("a statement of 4,000 units and white space around it", base, { ...STATEMENTS, statements: { ...STATEMENTS.statements, owner: "  " + "a".repeat(3998) + "  " } });
edge("heard first decides: kept, then broken", base, STATEMENTS, Array.from({ length: 4 }, () => [[K("Q01", "kept"), "stop"], [K("Q01", "kept"), "stop"], [K("Q02", "broken"), "stop"], [K("Q02", "broken"), "stop"]]));
edge("heard first decides: no decision, then kept", base, STATEMENTS, Array.from({ length: 4 }, (_, n) => [[K("Q01", n < 2 ? "kept" : "broken"), "stop"], [K("Q01", n < 2 ? "kept" : "broken"), "stop"], [K("Q02", "kept"), "stop"], [K("Q02", "kept"), "stop"]]));
edge("three of four kept both times", base, STATEMENTS, Array.from({ length: 4 }, (_, n) => [[K("Q01", n ? "kept" : "broken"), "stop"], [K("Q01", n ? "kept" : "broken"), "stop"], [K("Q02", n ? "kept" : "broken"), "stop"], [K("Q02", n ? "kept" : "broken"), "stop"]]), { check: "same" });
edge("three judges, two kept both times", { ...base, judges: base.judges.slice(0, 3) }, STATEMENTS, Array.from({ length: 3 }, (_, n) => [[K("Q01", n ? "kept" : "broken"), "stop"], [K("Q01", n ? "kept" : "broken"), "stop"], [K("Q02", n ? "kept" : "broken"), "stop"], [K("Q02", n ? "kept" : "broken"), "stop"]]));
edge("a clause with only two judges", { ...base, judges: base.judges.slice(0, 2) });
try {
  for (const c of cases) { const { requests, expected, ...x } = c; c.expected = await runCase({ ...clause, cases: undefined }, x, tmp); }
} finally { rmSync(tmp, { recursive: true, force: true }); }

const doc = { about: "conform/conform.mjs, with vectors/council-v1.json and vectors/clause-v1.json: the SHA-256 of every request their cases send, item by item, as listed and turned, and further cases at the edges of COUNCIL.md and CLAUSE.md. Made by node vectors/make_conform_vectors.mjs from portable/council.mjs and portable/clause.mjs. The answers are made up.",
  council_v1_sha256: sha(readFileSync(new URL("./council-v1.json", import.meta.url))), clause_v1_sha256: sha(readFileSync(new URL("./clause-v1.json", import.meta.url))),
  answer: ANSWER, clause_answer: clause.answer };
const lists = { council_requests: councilRequests, clause_requests: clauseRequests, questions, records, files, cases };
let out = JSON.stringify(doc, null, 1).replace(/\n}$/, "");
for (const [k, v] of Object.entries(lists)) out += `,\n "${k}": [\n` + v.map((c) => JSON.stringify(c)).join(",\n") + "\n ]";
writeFileSync(opt("--out", new URL("./conform-v1.json", import.meta.url)), out + "\n}\n");
