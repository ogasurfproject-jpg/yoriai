// SPDX-License-Identifier: Apache-2.0
// The page. Everything it works out comes from portable/clause.mjs, portable/council.mjs and portable/council_issue.mjs, which build.mjs
// copies byte for byte; the files they read are kept in the page's memory (shim/fs.mjs). This file only turns fields into those files and
// what the modules say into words. Nothing is sent anywhere: the page has no address to send to, and its Content Security Policy forbids it.
import { put } from "node:fs";
import DATA from "./data.mjs";
import { EN, JA, JA_REFUSAL, lintShow } from "./texts.mjs";
import { clauseOf, example, main, questionFor, statementsOf } from "./portable/clause.mjs";
import { fileOf, fingerprint, parsed } from "./portable/council.mjs";
import { fromIssue } from "./portable/council_issue.mjs";
import { cleaned, lint } from "./portable/clause_lint.mjs";

for (const [f, text] of Object.entries(DATA)) put(new URL(f, import.meta.url).pathname, text);
const T = document.documentElement.lang === "ja" ? JA : EN, $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const said = (m) => { if (T !== JA) return m; for (const [re, ja] of JA_REFUSAL) { const x = re.exec(m); if (x) return ja(x); } return m; };

// a command as the user types it, with the files in the page's memory: what it says, and how it ends (0, 1, or 2 for STOP)
async function cli(argv) {
  const lines = []; let code, stop = "";
  try { code = await main(argv, "npx yoriai clause", (l) => lines.push(...String(l).split("\n"))); } catch (e) { code = 2; stop = e.message; }
  return { code, stop, lines };
}
const save = (name, text) => { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const bytesOf = async (input) => new Uint8Array(await input.files[0].arrayBuffer());
const tell = (box, kind, text) => { box.className = "say" + (kind === "bad" ? " bad" : ""); box.textContent = text; };
// a message about a part that is still empty is a reminder, not a refusal
const empty = (m) => /has to be a text$|^outcomes has to say|^parties has to name/.test(m);
const mark = (ids, bad) => { for (const id of ids) $(id)?.setAttribute("aria-invalid", String(bad)); };

// Version 1 refuses a tab, a character that shows nothing and marks such as <s>, and people paste them: the page puts each field into its files in the
// plain form of portable/clause_lint.mjs, and says under the step what that changed. What stands in the field stays as it was pasted.
let changed; const afresh = () => { changed = { tabs: 0, hidden: 0, tags: 0, breaks: 0 }; };
const plain = (v) => { const r = cleaned(v); for (const k of Object.keys(changed)) changed[k] += r[k]; return r.text; };
const note = () => (Object.values(changed).some(Boolean) ? " " + T.plain(changed) : "");

// 1. the clause, from the fields
let made1 = null, read2 = null;
const optrow = (id = "", means = "", then = "") => {
  const n = $("optrows").children.length + 1, row = el("div", { className: "optrow" });
  const box = (label, kind, value, cls) => { const f = el(kind, { value, className: cls }); f.setAttribute("aria-label", `${label} ${n}`); if (kind === "input") { f.type = "text"; f.autocomplete = "off"; } return el("div", {}, el("label", { textContent: label }), f); };
  const rm = el("button", { type: "button", className: "link", textContent: T.opt_remove }); rm.addEventListener("click", () => { if ($("optrows").children.length > 2) { row.remove(); update1(); } });
  row.append(box(T.opt_id, "input", id, "oid"), box(T.opt_means, "textarea", means, "omeans"), box(T.opt_then, "textarea", then, "othen"), rm);
  $("optrows").append(row);
};
// an id for each side from what it is called, when that can be one; otherwise first and second
const idsOf = (a, b) => { const id = (v) => v.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^the_/, ""); const x = id(a), y = id(b), ok = (v) => /^[a-z][a-z0-9_]{0,31}$/.test(v); return ok(x) && ok(y) && x !== y ? [x, y] : ["first", "second"]; };
function draft1() {
  afresh(); const v = (id) => plain($(id).value), title = v("title"), purpose = v("purpose"), side1 = v("side1"), side2 = v("side2");
  const [p, q] = idsOf(side1, side2), rows = [...$("optrows").children];
  const x = { format: "yoriai-clause-v1", ...(title ? { title } : {}), parties: { [p]: side1, [q]: side2 }, agreed: v("agreed"), question: v("question"), ...(purpose ? { purpose } : {}),
    options: Object.fromEntries(rows.map((r) => [r.querySelector(".oid").value, plain(r.querySelector(".omeans").value)])), outcomes: Object.fromEntries(rows.map((r) => [r.querySelector(".oid").value, plain(r.querySelector(".othen").value)])), undecided: v("undecided"),
    judges: example(document.querySelector("input[name=judges]:checked").value === "larger" ? "larger" : undefined).judges };
  return x;
}
const FIELD = [[/^side|two sides|^First side|^Second side|^1 つ目|^2 つ目/, ["side1", "side2"]], [/^agreed/, ["agreed"]], [/^title/, ["title"]], [/^question/, ["question"]], [/^purpose/, ["purpose"]], [/^option|^a question needs|^outcome/, []], [/^undecided/, ["undecided"]]];
function update1() {
  mark(["side1", "side2", "agreed", "title", "question", "purpose", "undecided"], false);
  try {
    const c = clauseOf(draft1()), file = fileOf(c);
    made1 = { c, file, print: fingerprint(c) }; last = 1; lint1(lint(c).findings); tell($("say1"), "ok", T.ok_clause + note()); $("fp1").textContent = made1.print; $("file1").textContent = file; $("made1").hidden = false;
  } catch (e) {
    // a side is named by its place, not by the id the page made for it
    const ids = idsOf(cleaned($("side1").value).text, cleaned($("side2").value).text), m = e.message.replace(/^side (\w+):/, (_, k) => `${k === ids[0] ? T.f_side1 : T.f_side2}:`), f = FIELD.find(([re]) => re.test(m));
    made1 = null; $("made1").hidden = true; lint1([]);
    if (f && !empty(m)) mark(f[1], true);
    tell($("say1"), empty(m) ? "todo" : "bad", (empty(m) ? T.todo : T.refused) + said(m) + note());
  }
  update3();
}

// what portable/clause_lint.mjs finds in the clause alone: a line of what was agreed that reads as another part and a clause that by
// a guess leaves the statements too little room , and a side that is called like the judges
function lint1(findings) { lintShow($("lint-agreed"), findings.filter((f) => f.part === "agreed"), T.lang, $("agreed")); lintShow($("lint1"), findings.filter((f) => f.part === "clause"), T.lang); }

// 2. a clause that was sent: the command read, said in words
async function open2() {
  $("made2").hidden = true; read2 = null; if (!$("open2").files.length) return;
  put("clause.json", await bytesOf($("open2"))); const r = await cli(["read", "clause.json"]);
  if (r.code !== 0) { tell($("say2"), "bad", T.bad_file + said(r.stop)); update3(); return; }
  const c = clauseOf(parsed(new TextDecoder().decode(await bytesOf($("open2"))), "the clause")), print = r.lines.at(-1).replace(/^CLAUSE /, "");
  read2 = { c, file: fileOf(c), print, raw: await bytesOf($("open2")) }; last = 2; tell($("say2"), "ok", "");
  $("parties2").textContent = T.r_parties(c.title, Object.values(c.parties), c.judges.length);
  $("outcomes2").replaceChildren(...Object.keys(c.options).map((k) => el("li", {}, el("b", { textContent: T.r_if(k) + " " }), `${c.options[k]} `, el("br"), c.outcomes[k])), el("li", {}, el("b", { textContent: T.r_none + " " }), c.undecided));
  $("judges2").replaceChildren(...c.judges.map((j) => {
    const line = r.lines.find((l) => l.startsWith(`  judge ${j.name}, `)) ?? "", status = line.slice(line.indexOf(": ") + 2), other = /^NOT the judge .* its (\w+) is another$/.exec(status);
    const words = status === "the judge this program knows by that name" ? T.j_known : other ? T.j_other(other[1]) : T.j_unknown;
    return el("li", { className: status === "the judge this program knows by that name" ? "" : "no" }, el("b", { textContent: j.name }), ` (${j.maker}): ${words}`);
  }));
  $("fp2").textContent = print; $("raw2").textContent = r.lines.join("\n"); $("made2").hidden = false; update3();
}

// 3. the statements and the question; and whether the form on GitHub makes the same question
let made3 = null;
// the clause the person worked on last: written in step 1 or opened in step 2
let last = 1;
function using() { const one = made1 && { ...made1, from: T.from1 }, two = read2 && { ...read2, from: T.from2 }; return (last === 2 ? two || one : one || two) || null; }
function update3() {
  const u = using(); $("form3").hidden = !u; made3 = null;
  if (!u) { $("using3").textContent = T.s3_none; for (const id of ["lint-both", "lint3"]) lintShow($(id), [], T.lang); return; }
  $("using3").textContent = T.s3_using(u.print, u.from);
  const ids = Object.keys(u.c.parties), box = $("says3");
  if (box.dataset.for !== ids.map((k) => k + "=" + u.c.parties[k]).join("|")) {
    box.dataset.for = ids.map((k) => k + "=" + u.c.parties[k]).join("|");
    box.replaceChildren(...ids.flatMap((k) => [el("label", { htmlFor: "says-" + k, textContent: T.f_says(u.c.parties[k]) }), el("p", { className: "quiet", textContent: T.f_says_hint }), Object.assign(el("textarea", { id: "says-" + k }), { oninput: update3 }), el("div", { className: "lint", id: "lint-says-" + k })]));
    for (const k of ids) $("says-" + k).setAttribute("aria-describedby", "lint-says-" + k);
  }
  afresh(); const both = plain($("both").value), says = Object.fromEntries(ids.map((k) => [k, plain($("says-" + k).value)])), x = { format: "yoriai-statements-v1", clause_sha256: u.print, ...(both ? { both } : {}), statements: says };
  // what portable/clause_lint.mjs finds, under the field it is about, as it is typed (it need not hold yet). It holds nothing
  // back, and the files stay the command's own: the watch changes no byte of them
  const found = lint(u.c, { both, statements: says }).findings;
  lintShow($("lint-both"), found.filter((f) => f.part === "both"), T.lang, $("both"));
  for (const k of ids) lintShow($("lint-says-" + k), found.filter((f) => f.part === `what ${k} says`), T.lang, $("says-" + k));
  lintShow($("lint3"), found.filter((f) => f.part === "statements" || f.part === "clause" || (f.part === "agreed" && u.from === T.from2)), T.lang);
  try {
    const s = statementsOf(x, u.c), q = questionFor(u.c, s); made3 = { s, q, statements: fileOf(s), question: fileOf(q) };
    tell($("say3"), "ok", (found.some((f) => f.level === "look") ? T.ok_look : T.ok_statements) + note()); $("made3").hidden = false;
    $("next3").hidden = false;
    $("cmd3").textContent = "npx yoriai clause clause.json statements.json";
    issue3(u.c, q);
  } catch (e) { $("made3").hidden = true; const m = e.message.replace(/\bwhat (\w+) says\b/, (_, k) => `what ${u.c.parties[k] ?? k} says`); tell($("say3"), empty(m) ? "todo" : "bad", (empty(m) ? T.todo : T.refused) + said(m) + note()); }
}
function issue3(c, q) {
  const parts = [["Question", q.question], ["How to judge", q.purpose], ["Options", Object.entries(q.options).map(([k, v]) => `${k}: ${v}`).join("\n")], ["Items", q.items.map((i) => i.text).join("\n\n---\n\n")]];
  const body = [...parts.flatMap(([k, v]) => [`### ${k}`, v]), "### Before you send it", "- [X] It holds no names of private people and nothing confidential."].join("\n\n");
  let same = false; try { same = fingerprint(fromIssue(body)) === fingerprint(q); } catch { same = false; }
  const why = [c.title ? T.issue_title : null, c.judges.map((j) => j.name).join() !== example().judges.map((j) => j.name).join() ? T.issue_large : null, /\n[ \t]*-{3,}[ \t]*\n/.test(q.items[0].text) ? T.issue_dash : null].filter(Boolean);
  if (same && !why.length) $("issue3").replaceChildren(el("p", { textContent: T.issue_yes }), ...parts.flatMap(([k, v]) => [el("h3", { textContent: k }), el("pre", { textContent: v })]));
  else $("issue3").replaceChildren(el("p", { className: "bad", textContent: T.issue_no }), el("ul", { className: "list" }, ...(why.length ? why : [T.issue_other]).map((w) => el("li", { textContent: w }))));
}

// 4. a ruling, checked as --check does with --draw 0: nothing is asked again here, and the page says so
async function check4() {
  const f = { c: $("f4c"), s: $("f4s"), r: $("f4r"), u: $("f4u") }, out = $("made4"); $("rawbox4").hidden = true;
  if (Object.values(f).some((i) => !i.files.length)) { out.replaceChildren(el("p", { className: "say", textContent: T.check_need })); return; }
  put("clause.json", await bytesOf(f.c)); put("statements.json", await bytesOf(f.s)); put("record.json", await bytesOf(f.r)); put("ruling.json", await bytesOf(f.u));
  const r = await cli(["--check", "ruling.json", "clause.json", "statements.json", "record.json", "--draw", "0"]), word = r.lines.filter((l) => /^RULING_[A-Z]+ /.test(l)).at(-1) ?? "";
  const n = /; 0 of (\d+) answers were asked again here/.exec(word)?.[1], dec = r.lines.find((l) => /^(Decided: |Not decided\. )/.test(l));
  const council = r.lines.find((l) => l.startsWith("COUNCIL_DIFFERS "));
  if (r.code === 2) out.replaceChildren(el("p", { className: "verdict no", textContent: T.bad_file }), el("p", { className: "bad", textContent: said(r.stop) }));
  else if (word.startsWith("RULING_FOLLOWS ")) out.replaceChildren(el("p", { className: "verdict", textContent: T.follows }), ...(dec ? [el("p", { textContent: dec })] : []), el("p", { textContent: T.follows_n(n) }), el("pre", { textContent: "npx yoriai clause --check ruling.json clause.json statements.json record.json" }));
  else out.replaceChildren(el("p", { className: "verdict no", textContent: council ? T.council_differs : T.differs }), ...(council ? [el("p", { className: "bad", textContent: council.replace(/^COUNCIL_DIFFERS /, "") })] : []));
  $("raw4").textContent = [...r.lines, ...(r.stop ? ["STOP: " + r.stop] : [])].join("\n"); $("rawbox4").hidden = false;
  out.dataset.code = String(r.code); out.dataset.word = word.split(" ")[0] || (r.code === 2 ? "STOP" : "");
}

optrow("kept", "", ""); optrow("broken", "", "");
for (const id of ["title", "side1", "side2", "agreed", "question", "purpose", "undecided"]) $(id).addEventListener("input", update1);
$("optrows").addEventListener("input", update1); document.querySelectorAll("input[name=judges]").forEach((r) => r.addEventListener("change", update1));
$("addopt").addEventListener("click", () => { if ($("optrows").children.length < 8) { optrow(); update1(); } });
$("save1").addEventListener("click", () => made1 && save("clause.json", made1.file));
$("copy1").addEventListener("click", async () => { try { await navigator.clipboard.writeText(made1.print); $("copied1").textContent = T.copied; } catch { $("copied1").textContent = ""; } });
$("open2").addEventListener("change", open2); $("both").addEventListener("input", update3);
$("save3s").addEventListener("click", () => made3 && save("statements.json", made3.statements)); $("save3q").addEventListener("click", () => made3 && save("question.json", made3.question));
$("check4").addEventListener("click", check4);
update1();
document.documentElement.dataset.ready = "1";
