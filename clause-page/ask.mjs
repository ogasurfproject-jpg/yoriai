// SPDX-License-Identifier: Apache-2.0
// The page that asks the judges. What it works out comes from portable/clause.mjs and portable/council.mjs, copied byte for byte: the clause,
// the statements and the question (clauseOf, statementsOf, questionFor), what each judge is sent (requestOf), the record (recordOf, which counts
// the votes with voteIn), the file (fileOf) and the ruling (rulingOf). The judges run in replay/worker.mjs, copied byte for byte as well, one
// worker for each judge, as council.mjs starts one process for each. This file only does what ask() in council.mjs does with that process:
// sends each request, keeps each answer as it comes, and goes on where it stopped. And it says in words what happens.
// What it says besides, because the other side wrote the files: which judges are the ones this program knows (as npx yoriai clause read says it),
// which answers were asked here and which came from a file, and the clause's own words apart from the page's.
import { createHash } from "node:crypto";
import { put } from "node:fs";
import DATA from "./data.mjs";
import { EN, JA } from "./ask-texts.mjs";
import { JA_REFUSAL, lintShow } from "./texts.mjs";
import { clauseOf, questionFor, rulingOf, statementsOf } from "./portable/clause.mjs";
import { fileOf, fingerprint, judgesOf, parsed, questionOf, recordOf, requestOf } from "./portable/council.mjs";
import { lint } from "./portable/clause_lint.mjs";

for (const [f, text] of Object.entries(DATA)) put(new URL(f, import.meta.url).pathname, text);
const T = document.documentElement.lang === "ja" ? JA : EN, $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const said = (m) => { if (T !== JA) return m; for (const [re, ja] of JA_REFUSAL) { const x = re.exec(m); if (x) return ja(x); } return m; };
const sha = (s) => createHash("sha256").update(s).digest("hex"), at = (p) => new URL(p, location.href).href;
const tell = (box, kind, text) => { box.className = "say" + (kind === "bad" ? " bad" : ""); box.textContent = text; };
const save = (name, text) => { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const MOST_FILE = 16_000_000;     // bytes: more than any clause, statements, question or answers file can hold
const textOf = async (file) => { if (file.size > MOST_FILE) throw new Error(T.too_big); return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()); };
const BUNDLES = await (await fetch(at("council/bundles.json"))).json();
const LARGER = judgesOf({ file: "larger" }).map((j) => j.name), MOST = 4e9, KEY = "yoriai-council-v1";
const has64 = (() => { try { return WebAssembly.validate(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 4, 1)); } catch { return false; } })();
const threads = () => Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 2) - 1));
// the judges this program knows, and what npx yoriai clause read says of a judge of a clause: the one it knows by that name, NOT that one (a
// part is another), or not one it knows at all
const PINS = ["name", "maker", "url", "size", "sha256", "module", "wasm_sha256"], KNOWN = new Map([...judgesOf(), ...judgesOf({ file: "larger" })].map((j) => [j.name, j]));
const knownOf = (j) => { const k = KNOWN.get(j.name); if (!k) return { kind: "unknown" }; const odd = PINS.find((p) => k[p] !== j[p]); return odd ? { kind: "other", odd } : { kind: "known" }; };
// what a clause says of a judge besides its name is put on the page: it is held to the rules of a text (no hidden or control characters) and to a length
const plain = (v, what, most) => { if (typeof v !== "string" || v.length > most) throw new Error(`${what} is longer than ${most} characters`); try { questionOf({ format: "yoriai-council-question-v1", question: "x", options: { a: "x", b: "x" }, items: [{ id: "Q01", text: v || "x" }] }); } catch (e) { throw new Error(e.message.replace("item Q01", what)); } };

// ---- what is open
const S = { lint: [], c: null, s: null, q: null, fp: "", judges: [], answers: new Map(), from: new Map(), kept: new Map(), busy: false, rate: 0, spb: 0, now: "", raw: null, ruling: null };
const everything = () => S.q.items.flatMap((item) => [0, 1].map((turn) => ({ item, turn })));
const keyOf = (j, { item, turn }) => `${j.name} ${item.id} ${turn}`;
// the answers of one judge to one question, kept in this browser: under the question, the judge's name, its weights and its engine, so that
// another clause that names another file by the same name does not find them
const store = (j) => `${KEY}:${S.fp}:${j.name}:${j.sha256.slice(0, 16)}:${j.wasm_sha256.slice(0, 8)}`;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? d); } catch { return JSON.parse(d); } };
const mine = (j) => S.answers.get(j.name), fromFile = (j) => S.from.get(j.name);
// written together with what another tab of this page kept meanwhile, so that neither writes over the other
const keep = (j) => {
  const all = new Map([...read(store(j), "[]"), ...mine(j)]), from = new Set([...read(store(j) + ":from", "[]"), ...fromFile(j)]);
  S.answers.set(j.name, all); S.from.set(j.name, from);
  try { localStorage.setItem(store(j), JSON.stringify([...all])); localStorage.setItem(store(j) + ":from", JSON.stringify([...from])); } catch { /* a browser that keeps nothing: the answers live as long as the page */ }
};
const unkeep = (j) => { S.answers.set(j.name, new Map()); S.from.set(j.name, new Set()); try { localStorage.removeItem(store(j)); localStorage.removeItem(store(j) + ":from"); } catch { /* none */ } };
const complete = (j) => everything().every((w) => mine(j).has(keyOf(j, w)));
// recordOf checks the answers of a judge, but only a whole set of them: the ones not there yet are filled with an answer that holds, so that
// each answer is checked as it comes, from the judge or from a file, and one that no judge can have given is never kept
const filler = (w) => ({ request_sha256: sha(requestOf(S.q, w.item, w.turn)), content: `{"item": "${w.item.id}", "reason": "", "vote": "${Object.keys(S.q.options)[0]}"}`, finish_reason: "stop", prompt_tokens: 0, prompt_tokens_sha256: "0".repeat(64), tokens: [], logits_sha256: "0".repeat(64) });
const holds = (j, answers) => recordOf(S.q, [j], new Map(everything().map((w) => [keyOf(j, w), answers.get(keyOf(j, w)) ?? filler(w)])));

// what portable/clause_lint.mjs finds in the clause and the statements, under the file it is about (the statements as they were written,
// before they are taken); while one finding stops, no judge is asked
const LANGS = { en: EN, ja: JA }, held = () => S.lint.some((f) => f.level === "stop");
function showLint() {
  const parties = S.c?.parties ?? {}, partOf = (p, lang) => LANGS[lang].lint_part(p, parties);
  lintShow($("lint-fc"), S.lint.filter((f) => f.part === "clause" || f.part === "agreed"), T.lang, null, partOf);
  lintShow($("lint-fs"), S.lint.filter((f) => f.part !== "clause" && f.part !== "agreed"), T.lang, null, partOf);
}
async function openFiles(texts, again = false) {
  S.lint = []; showLint(); S.c = S.s = S.q = null; S.judges = []; S.raw = S.ruling = null; $("made1").hidden = true; $("close1").hidden = true; window.council = undefined;
  try {
    if (texts.clause !== undefined && texts.statements !== undefined) {
      S.c = clauseOf(parsed(texts.clause, "clause.json")); const raw = parsed(texts.statements, "statements.json");
      S.lint = lint(S.c, raw && typeof raw === "object" ? raw : {}).findings; showLint(); S.s = statementsOf(raw, S.c); S.q = questionFor(S.c, S.s); S.judges = S.c.judges;
      for (const j of S.judges) { plain(j.maker, `judge ${j.name}: maker`, 200); plain(j.url, `judge ${j.name}: url`, 2000); }
    } else if (texts.question !== undefined) { S.q = questionOf(parsed(texts.question, "question.json")); S.judges = judgesOf(); }
    else return render();
  } catch (e) { tell($("say1"), "bad", said(e.message)); return render(); }
  S.fp = fingerprint(S.q); S.answers = new Map(S.judges.map((j) => [j.name, new Map(read(store(j), "[]"))])); S.from = new Map(S.judges.map((j) => [j.name, new Set(read(store(j) + ":from", "[]"))]));
  try { localStorage.setItem(`${KEY}:last`, JSON.stringify(texts)); } catch { /* none */ }
  tell($("say1"), "", again ? T.last : "");
  const p = $("parties1"), o = $("outcomes1"), prints = $("prints1"); p.textContent = ""; o.textContent = ""; prints.textContent = "";
  if (S.c) {
    if (S.c.title) p.append(el("span", { className: "quiet", textContent: `${T.t_title}: ` }), el("b", { textContent: S.c.title }), " ");
    p.append(el("span", { className: "quiet", textContent: `${T.t_sides}: ` }), Object.values(S.c.parties).join(" / "));
    for (const [k, v] of Object.entries(S.c.options)) o.append(el("li", {}, el("b", { textContent: k }), `: ${v} `, el("span", { className: "quiet", textContent: S.c.outcomes[k] })));
  } else { p.textContent = S.q.question; for (const [k, v] of Object.entries(S.q.options)) o.append(el("li", {}, el("b", { textContent: k }), `: ${v}`)); }
  const print = (label, value) => prints.append(el("p", {}, el("b", { textContent: label })), el("p", { className: "print", textContent: value }));
  if (S.c) { print(T.fp_clause, fingerprint(S.c)); print(T.fp_statements, fingerprint(S.s)); }
  print(T.fp_question, S.fp);
  $("made1").hidden = false; $("close1").hidden = false; await look(); render();
}
async function fromInputs() {
  const f = (id) => $(id).files[0], texts = {};
  try {
    if (f("fc") && f("fs")) { texts.clause = await textOf(f("fc")); texts.statements = await textOf(f("fs")); }
    else if (f("fq")) texts.question = await textOf(f("fq"));
    else return;
  } catch (e) { return tell($("say1"), "bad", e.message === T.too_big ? e.message : T === JA ? "UTF-8 のテキストではありません。" : "This is not UTF-8 text."); }
  await openFiles(texts);
}
// the files are closed: the page forgets which ones were open last; the answers kept stay under the question's fingerprint
function closeFiles() {
  try { localStorage.removeItem(`${KEY}:last`); } catch { /* none */ }
  for (const id of ["fc", "fs", "fq"]) $(id).value = "";
  S.c = S.s = S.q = null; S.lint = []; showLint(); S.judges = []; S.raw = S.ruling = null; $("made1").hidden = true; $("close1").hidden = true; tell($("say1"), "", T.closed); render();
}

// ---- which judges this page can run
function cannot() {
  const why = [], big = S.judges.filter((j) => LARGER.includes(j.name));
  if (big.length) return { big: big.map((j) => j.name).join(", ") };
  for (const j of S.judges) {
    if (j.size > MOST) why.push(T.odd_judge(j.name, T.why_size));
    else if (!/^https:\/\/huggingface\.co\//.test(j.url)) why.push(T.odd_judge(j.name, T.why_url));
    else if (!["mt32", "mt64"].includes(j.module) || !bundleOf(j)) why.push(T.odd_judge(j.name, T.why_module));
    else if (judgesOf({ file: listOf([j]) })[0].wasm_sha256 !== j.wasm_sha256) why.push(T.odd_judge(j.name, T.why_engine));
  }
  if (!why.length && !(self.crossOriginIsolated && self.SharedArrayBuffer)) why.push(T.no_threads);
  if (!why.length && S.judges.some((j) => j.module === "mt64") && !has64) why.push(T.no_64);
  if (!why.length && !navigator.storage?.getDirectory) why.push(T.no_opfs);
  return why.length ? { why } : null;
}
// a list of judges as clause.mjs writes it for council.mjs, kept in the page's memory, so that judgesOf reads it as it reads it there
let lists = 0; const listOf = (js) => { const f = `/judges-${++lists}.json`; put(f, JSON.stringify({ models: js.map(({ wasm_sha256, ...j }) => j) })); return f; };
// the signed record of a run that used the same engine: of the same model when there is one. worker.mjs learns from it which engine to load
const bundleOf = (j) => BUNDLES.find((b) => b.model === j.sha256 && b.kind === j.module && b.wasm === j.wasm_sha256) ?? BUNDLES.find((b) => b.kind === j.module && b.wasm === j.wasm_sha256);
// judges that are not the ones this program knows are asked only when the person has said so
const odd = () => S.judges.filter((j) => knownOf(j).kind !== "known"), allowed = () => !odd().length || $("oddok").checked;

// ---- the files of the judges kept in this browser
async function look() {
  S.kept = new Map();
  try { const root = await navigator.storage.getDirectory(); for await (const [k, v] of root.entries()) if (k.endsWith(".gguf")) try { S.kept.set(k.slice(0, -5), (await v.getFile()).size); } catch { /* in use */ } } catch { /* none */ }
}
const isKept = (j) => S.kept.get(j.sha256) === j.size;
async function forget(j) { try { const root = await navigator.storage.getDirectory(); await root.removeEntry(j.sha256 + ".gguf"); } catch { /* not there */ } await look(); }

// ---- asking
class Stop extends Error { constructor(kind, why) { super(why ?? kind); this.kind = kind; this.why = why; } }
function worker() {
  const w = new Worker(at("council/worker.mjs"), { type: "module" }), waiting = new Map(); let seq = 0;
  const x = { hear: () => {}, end: () => w.terminate() };
  w.onmessage = ({ data }) => { if (data.ev) return x.hear(data); const p = waiting.get(data.id); waiting.delete(data.id); data.error ? p?.[1](new Error(data.error)) : p?.[0](data.value); };
  w.onerror = (e) => { for (const p of waiting.values()) p[1](new Error(e.message || "the worker did not start")); };
  x.call = (cmd, arg) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); w.postMessage({ id, cmd, arg }); });
  return x;
}
const title = (j) => j.name;
async function one(j, n, of) {
  const todo = everything().filter((w) => !mine(j).has(keyOf(j, w))), name = `${title(j)} (${T.judge_n(n, of)})`;
  if (!todo.length) return;
  const w = worker(); let tick = null;
  try {
    now(T.now_open(name)); const b = bundleOf(j);
    const o = await w.call("open", { bundle: at(`council/bundles/${b.file}`), policy: at("council/bundles/check_policy.json") });
    if (o.verdict !== "VERIFIED") throw new Stop("sign");
    if (o.kind !== j.module || o.wasm !== j.wasm_sha256) throw new Stop("engine");
    if (!isKept(j)) { const e = await navigator.storage.estimate?.().catch(() => null); if (e && e.quota - e.usage < j.size - (S.kept.get(j.sha256) ?? 0)) throw new Stop("quota"); }
    navigator.storage.persist?.().catch(() => {});
    let t0 = 0, n0 = 0;
    w.hear = (e) => {
      if (e.ev !== "file") return;
      if (e.phase === "fetch") { if (!t0) { t0 = performance.now(); n0 = e.n; } else if (performance.now() - t0 > 500) S.rate = (e.n - n0) / ((performance.now() - t0) / 1000); }
      S.prog[j.name] = e.n / e.size; now(e.phase === "read" ? T.now_read(name, e.n, e.size) : e.phase === "wait" ? T.now_wait(name, e.why) : T.now_fetch(name, e.n, e.size), j, e.size - e.n);
    };
    const f = await w.call("get", { url: j.url, size: j.size, sha256: j.sha256 });
    if (!f.ok) throw new Stop("file_bad", f.got);
    delete S.prog[j.name];
    if (t0 && performance.now() > t0) S.rate = (j.size - n0) / ((performance.now() - t0) / 1000);
    S.kept.set(j.sha256, j.size); now(T.now_engine(name));
    const e = await w.call("engine", { base: at("council/modules/"), threads: threads() });
    if (!e.ok) throw new Stop("engine");
    let k = everything().length - todo.length;
    for (const want of todo) {
      const request = requestOf(S.q, want.item, want.turn), t = performance.now(); k++;
      // the status says which question; the seconds stand apart, so that a screen reader is not told every second
      now(T.now_ask(name, k, everything().length, want.item.id, want.turn === 1), j, 0);
      const say = () => { $("secs").textContent = T.secs(((performance.now() - t) / 1000).toFixed(0)); };
      say(); tick = setInterval(say, 1000);
      const r = await w.call("ask", { request }); clearInterval(tick); tick = null; $("secs").textContent = "";
      if (r.error) throw new Stop("answer", r.error);
      const { seconds, ...a } = r, x = { request_sha256: sha(request), ...a };
      try { holds(j, new Map([[keyOf(j, want), x]])); } catch (err) { throw new Stop("odd", err.message); }
      mine(j).set(keyOf(j, want), x); keep(j);
      S.spb = (seconds ?? (performance.now() - t) / 1000) / j.size; row(j);
    }
  } finally { if (tick) clearInterval(tick); $("secs").textContent = ""; w.end(); }
  try { recordOf(S.q, [j], mine(j)); } catch (e) { throw new Stop("odd", e.message); }
  if ($("auto").checked) await forget(j);
}
function stopped(e) {
  const m = String(e?.message ?? e), t = T.todo;
  if (e instanceof Stop) return e.kind === "file_bad" ? t.file_bad(e.why) : e.kind === "answer" ? t.answer(e.why) : e.kind === "odd" ? t.odd(said(e.why)) : t[e.kind];
  if (/too little storage|quota/i.test(m)) return t.quota;
  if (/another tab/.test(m)) return t.tab;
  if (/did not load/.test(m)) return t.memory;
  if (/HTTP|fetch|network/i.test(m)) return t.net(m);
  return t.other(m);
}
async function run(list) {
  if (S.busy || !allowed() || held()) return; S.busy = true; tell($("say2"), "", ""); window.councilRun = null; render();
  let error = null;
  try { for (const j of list) await one(j, S.judges.indexOf(j) + 1, S.judges.length); }
  catch (e) { error = T.stop + stopped(e); tell($("say2"), "bad", error); }
  S.busy = false; S.prog = {}; now(""); await look(); render();
  window.councilRun = { error, done: S.judges.every(complete) };
}

// ---- what is on the page as it happens
S.prog = {};
function left(j, fetching) {
  const queue = S.busy ? S.judges.filter((x) => !complete(x)) : [];
  let fetch = 0, asks = 0, secs = 0;
  for (const x of queue) {
    if (x === j && fetching !== undefined) fetch += fetching; else if (!isKept(x)) fetch += x.size;
    const n = everything().filter((w) => !mine(x).has(keyOf(x, w))).length; asks += n; secs += n * S.spb * x.size;
  }
  if ((fetch && !S.rate) || (asks && !S.spb)) return T.left_unknown;
  return T.left((S.rate ? fetch / S.rate : 0) + secs);
}
function now(text, j, fetching) { S.now = text; $("now").textContent = text; $("left").textContent = text ? left(j, fetching) : ""; if (j) row(j); }
function voteOf(j) { try { const r = recordOf(S.q, [j], mine(j)); return S.q.items.map((i) => `${i.id} ${r.votes[j.name][i.id] ?? T.vote.null}`).join(", "); } catch { return ""; } }
function row(j) {
  const li = $("j-" + j.name); if (!li) return;
  const n = everything().length, k = everything().filter((w) => mine(j).has(keyOf(j, w))).length, done = k === n, from = [...fromFile(j)].filter((x) => mine(j).has(x)).length;
  li.className = (done ? "done" : "") + (from ? " file" : "") + (knownOf(j).kind === "known" ? "" : " odd");
  li.querySelector(".st").textContent = (done ? T.st_done(voteOf(j)) : k ? T.st_have(k, n) : T.st_wait) + (from ? ` ${T.st_from(from, n)}` : "");
  li.querySelector(".kept").textContent = isKept(j) ? T.st_kept : "";
  const p = li.querySelector("progress"); p.hidden = S.prog[j.name] === undefined; p.value = S.prog[j.name] ?? 0;
  for (const b of li.querySelectorAll("button")) b.disabled = S.busy || (b.classList.contains("one") && (!allowed() || held()));
  li.querySelector(".forget").hidden = !isKept(j); li.querySelector(".part").hidden = !k; li.querySelector(".unkeep").hidden = !k;
}
function render() {
  const open = !!S.q, no = open && cannot();
  $("cannot2").hidden = !no; $("run2").hidden = !open || !!no; $("made3").hidden = true;
  if (no) {
    const box = $("cannot2"); box.textContent = "";
    if (no.big) box.append(el("p", { textContent: T.big(no.big) }));
    else for (const w of no.why) box.append(el("p", { textContent: w }));
    box.append(el("pre", { textContent: S.c ? "npx yoriai clause clause.json statements.json" : "npx yoriai council question.json" }));
  }
  if (!open || no) return;
  const list = $("jlist"); list.textContent = "";
  for (const j of S.judges) {
    const b = (cls, text, fn) => { const x = el("button", { type: "button", className: cls, textContent: text }); x.dataset.judge = j.name; x.addEventListener("click", fn); return x; };
    const who = knownOf(j), progress = el("progress", { max: 1, value: 0 }); progress.setAttribute("aria-label", T.progress(title(j)));
    list.append(el("li", { id: "j-" + j.name },
      el("div", { className: "head" }, el("b", { textContent: title(j) }), el("span", { className: "quiet", textContent: `${j.maker}, ${T.size(j.size)}` })),
      el("p", { className: "who" + (who.kind === "known" ? " quiet" : ""), textContent: who.kind === "known" ? T.j_known : who.kind === "other" ? T.j_other(who.odd) : T.j_unknown }),
      el("p", { className: "st" }), el("p", { className: "quiet kept" }), progress,
      el("div", { className: "row" }, b("one", T.go_one, () => run([j])), b("forget link", T.forget_one, async () => { if (!S.busy) { await forget(j); render(); } }),
        b("unkeep link", T.forget_answers, () => { if (!S.busy) { unkeep(j); tell($("say2"), "", ""); render(); } }),
        b("part link", T.save_part, () => save(`answers-${j.name}.json`, partOf(j))))));
    row(j);
  }
  const strange = odd(); $("odd2").hidden = !strange.length; $("oddlist").textContent = "";
  if (strange.length) { $("oddlist").append(el("p", { textContent: T.odd_h })); for (const j of strange) $("oddlist").append(el("p", { textContent: `${title(j)}: ${knownOf(j).kind === "other" ? T.j_other(knownOf(j).odd) : T.j_unknown}` })); }
  const need = S.judges.filter((j) => !complete(j) && !isKept(j)).reduce((n, j) => n + j.size, 0), kept = [...S.kept.values()].reduce((n, x) => n + x, 0);
  $("room2").textContent = kept ? T.kept_all(kept) : "";
  navigator.storage?.estimate?.().then((e) => { if (need && e?.quota) $("room2").textContent = [kept ? T.kept_all(kept) : "", T.room(e.quota - e.usage, need), e.quota - e.usage < need ? T.room_low : ""].filter(Boolean).join(" "); }).catch(() => {});
  $("go").disabled = S.busy || S.judges.every(complete) || !allowed() || held();
  if (held()) tell($("say2"), "bad", T.lint_held); else if ($("say2").textContent === T.lint_held) tell($("say2"), "", ""); $("fp").disabled = S.busy; $("oddok").disabled = S.busy;
  if (S.judges.every(complete)) ruling();
}

// ---- the answers of one judge as a file, as council.mjs part writes it, and such files from elsewhere
const partOf = (j) => JSON.stringify({ format: "yoriai-council-part-v1", question_sha256: S.fp, judge: j.name, answers: everything().filter((w) => mine(j).has(keyOf(j, w))).map((w) => [keyOf(j, w), mine(j).get(keyOf(j, w))]) }) + "\n";
async function parts(files) {
  const lines = []; let bad = false;
  for (const f of files) {
    try {
      const p = parsed(await textOf(f), f.name);
      if (p?.format !== "yoriai-council-part-v1" || !Array.isArray(p.answers)) throw new Error(T.part_form);
      if (p.question_sha256 !== S.fp) throw new Error(T.part_other);
      const j = S.judges.find((x) => x.name === p.judge); if (!j) throw new Error(T.part_judge);
      // an answer that is here already stays, also one another tab kept meanwhile: a file may say the same, not another thing in its place
      const want = new Map(everything().map((w) => [keyOf(j, w), w])), got = new Map(), here = new Map([...read(store(j), "[]"), ...mine(j)]);
      for (const a of p.answers) {
        const w = Array.isArray(a) && a.length === 2 && want.get(a[0]); if (!w || !a[1] || typeof a[1] !== "object" || a[1].request_sha256 !== sha(requestOf(S.q, w.item, w.turn))) throw new Error(T.part_form);
        if (got.has(a[0]) && JSON.stringify(got.get(a[0])) !== JSON.stringify(a[1])) throw new Error(T.part_twice);
        if (here.has(a[0]) && JSON.stringify(here.get(a[0])) !== JSON.stringify(a[1])) throw new Error(T.part_differs(a[0]));
        got.set(a[0], a[1]);
      }
      // every answer in the file, whole set or not: recordOf says whether a judge can have given it (the missing ones are filled in for the check)
      holds(j, new Map([...here, ...got]));
      for (const [k, v] of got) if (!here.has(k)) { fromFile(j).add(k); mine(j).set(k, v); } keep(j); lines.push(T.part_ok(j.name, got.size));
    } catch (e) { bad = true; lines.push(T.part_bad(f.name, said(e.message))); }
  }
  tell($("sayp"), bad ? "bad" : "", lines.join(" ")); render();
}

// ---- the record and the ruling, as npx yoriai clause writes them
function ruling() {
  const all = new Map(S.judges.flatMap((j) => [...mine(j)]));
  try { S.raw = fileOf(recordOf(S.q, S.judges, all)); S.ruling = S.c ? fileOf(rulingOf(S.c, S.s, S.raw)) : null; }
  catch (e) { tell($("say2"), "bad", T.stop + T.todo.odd(said(e.message))); return; }
  const r = S.ruling && JSON.parse(S.ruling), v = $("verdict3"), h = $("heard3"), prints = $("prints3"), o = $("outcome3"); h.textContent = ""; prints.textContent = ""; o.textContent = "";
  if (r) {
    // the page's words in the verdict; the clause's words apart, as a quotation
    v.className = "verdict" + (r.decision ? "" : " no"); v.textContent = r.decision ? T.decided(r.decision) : T.undecided();
    o.append(el("p", { className: "quiet", textContent: T.outcome_h }), el("p", { className: "quote", textContent: r.outcome }));
    for (const x of r.heard) h.append(el("li", { textContent: T.heard(S.c.parties[x.heard_first], x.decision) }));
  } else { v.className = "verdict"; v.textContent = T.record_only; }
  $("not3").textContent = T.not_court(S.judges.length);
  // which answers were asked here and which came from files: the record does not say, so the page has to
  const n = everything().length, fromFiles = S.judges.map((j) => [j, [...fromFile(j)].filter((x) => mine(j).has(x)).length]).filter(([, k]) => k), total = fromFiles.reduce((s, [, k]) => s + k, 0);
  tell($("from3"), total ? "bad" : "", total ? T.from_ruling(fromFiles.map(([j, k]) => T.from_one(title(j), k, n)).join(", ")) : T.from_none(n * S.judges.length));
  const print = (label, value) => prints.append(el("p", {}, el("b", { textContent: label })), el("p", { className: "print", textContent: value }));
  if (r) print(T.fp_ruling, sha(S.ruling)); print(T.fp_record, sha(S.raw));
  $("saveu").hidden = !r; $("check3").textContent = r ? T.cmd_check : ""; $("cmd3").hidden = !r; $("cmd3").textContent = "npx yoriai clause --check ruling.json clause.json statements.json record.json";
  $("made3").hidden = false; $("now").textContent = T.done_all; $("left").textContent = "";
  window.council = { record: S.raw, ruling: S.ruling, record_sha256: sha(S.raw), ruling_sha256: S.ruling && sha(S.ruling), from_files: total };
}

// ---- the page
for (const id of ["fc", "fs", "fq"]) $(id).addEventListener("change", () => { if (id === "fq") { $("fc").value = ""; $("fs").value = ""; } else $("fq").value = ""; fromInputs(); });
$("close1").addEventListener("click", closeFiles);
$("go").addEventListener("click", () => run(S.judges.filter((j) => !complete(j))));
$("fp").addEventListener("change", () => parts([...$("fp").files]));
$("saver").addEventListener("click", () => save("record.json", S.raw));
$("saveu").addEventListener("click", () => save("ruling.json", S.ruling));
$("saveq").addEventListener("click", () => save("question.json", fileOf(S.q)));
$("auto").addEventListener("change", render); $("oddok").addEventListener("change", render);
window.councilPart = (name) => { const j = S.judges.find((x) => x.name === name); return j ? partOf(j) : null; };
let last = null; try { last = JSON.parse(localStorage.getItem(`${KEY}:last`) ?? "null"); } catch { /* none */ }
if (last) await openFiles(last, true); else render();
window.askReady = true;
