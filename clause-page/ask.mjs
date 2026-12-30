// SPDX-License-Identifier: Apache-2.0
// The page that asks the judges. What it works out comes from portable/clause.mjs and portable/council.mjs, copied byte for byte: the clause,
// the statements and the question (clauseOf, statementsOf, questionFor), what each judge is sent (requestOf), the record (recordOf, which counts
// the votes with voteIn), the file (fileOf) and the ruling (rulingOf). The judges run in replay/worker.mjs, copied byte for byte as well, one
// worker for each judge, as council.mjs starts one process for each. This file only does what ask() in council.mjs does with that process:
// sends each request, keeps each answer as it comes, and goes on where it stopped. And it says in words what happens.
import { createHash } from "node:crypto";
import { put } from "node:fs";
import DATA from "./data.mjs";
import { EN, JA } from "./ask-texts.mjs";
import { JA_REFUSAL } from "./texts.mjs";
import { clauseOf, questionFor, rulingOf, statementsOf } from "./portable/clause.mjs";
import { fileOf, fingerprint, judgesOf, parsed, questionOf, recordOf, requestOf } from "./portable/council.mjs";

for (const [f, text] of Object.entries(DATA)) put(new URL(f, import.meta.url).pathname, text);
const T = document.documentElement.lang === "ja" ? JA : EN, $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const said = (m) => { if (T !== JA) return m; for (const [re, ja] of JA_REFUSAL) { const x = re.exec(m); if (x) return ja(x); } return m; };
const sha = (s) => createHash("sha256").update(s).digest("hex"), at = (p) => new URL(p, location.href).href;
const tell = (box, kind, text) => { box.className = "say" + (kind === "bad" ? " bad" : ""); box.textContent = text; };
const save = (name, text) => { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const textOf = async (file) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
const BUNDLES = await (await fetch(at("council/bundles.json"))).json();
const LARGER = judgesOf({ file: "larger" }).map((j) => j.name), MOST = 4e9, KEY = "yoriai-council-v1";
const has64 = (() => { try { return WebAssembly.validate(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 4, 1)); } catch { return false; } })();
const threads = () => Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 2) - 1));

// ---- what is open
const S = { c: null, s: null, q: null, fp: "", judges: [], answers: new Map(), kept: new Map(), busy: false, rate: 0, spb: 0, now: "", raw: null, ruling: null };
const everything = () => S.q.items.flatMap((item) => [0, 1].map((turn) => ({ item, turn })));
const keyOf = (j, { item, turn }) => `${j.name} ${item.id} ${turn}`;
const store = (j) => `${KEY}:${S.fp}:${j.name}:${j.wasm_sha256.slice(0, 8)}`;
const keep = (j) => { try { localStorage.setItem(store(j), JSON.stringify([...S.answers.get(j.name)])); } catch { /* a browser that keeps nothing: the answers live as long as the page */ } };
const mine = (j) => S.answers.get(j.name);
const complete = (j) => everything().every((w) => mine(j).has(keyOf(j, w)));

async function openFiles(texts, again = false) {
  S.c = S.s = S.q = null; S.judges = []; S.raw = S.ruling = null; $("made1").hidden = true;
  try {
    if (texts.clause !== undefined && texts.statements !== undefined) {
      S.c = clauseOf(parsed(texts.clause, "clause.json")); S.s = statementsOf(parsed(texts.statements, "statements.json"), S.c); S.q = questionFor(S.c, S.s); S.judges = S.c.judges;
    } else if (texts.question !== undefined) { S.q = questionOf(parsed(texts.question, "question.json")); S.judges = judgesOf(); }
    else return render();
  } catch (e) { tell($("say1"), "bad", said(e.message)); return render(); }
  S.fp = fingerprint(S.q); S.answers = new Map(S.judges.map((j) => { let kept = []; try { kept = JSON.parse(localStorage.getItem(store(j)) ?? "[]"); } catch { /* none */ } return [j.name, new Map(kept)]; }));
  try { localStorage.setItem(`${KEY}:last`, JSON.stringify(texts)); } catch { /* none */ }
  tell($("say1"), "", again ? T.last : "");
  const p = $("parties1"), o = $("outcomes1"), prints = $("prints1"); p.textContent = ""; o.textContent = ""; prints.textContent = "";
  if (S.c) {
    p.append(el("b", { textContent: S.c.title || "" }), S.c.title ? " " : "", Object.values(S.c.parties).join(" / "));
    for (const [k, v] of Object.entries(S.c.options)) o.append(el("li", {}, el("b", { textContent: k }), `: ${v} `, el("span", { className: "quiet", textContent: S.c.outcomes[k] })));
  } else { p.textContent = S.q.question; for (const [k, v] of Object.entries(S.q.options)) o.append(el("li", {}, el("b", { textContent: k }), `: ${v}`)); }
  const print = (label, value) => prints.append(el("p", {}, el("b", { textContent: label })), el("p", { className: "print", textContent: value }));
  if (S.c) { print(T.fp_clause, fingerprint(S.c)); print(T.fp_statements, fingerprint(S.s)); }
  print(T.fp_question, S.fp);
  $("made1").hidden = false; await look(); render();
}
async function fromInputs() {
  const f = (id) => $(id).files[0], texts = {};
  try {
    if (f("fc") && f("fs")) { texts.clause = await textOf(f("fc")); texts.statements = await textOf(f("fs")); }
    else if (f("fq")) texts.question = await textOf(f("fq"));
    else return;
  } catch { return tell($("say1"), "bad", T === JA ? "UTF-8 のテキストではありません。" : "This is not UTF-8 text."); }
  await openFiles(texts);
}

// ---- which judges this page can run
function cannot() {
  const why = [], big = S.judges.filter((j) => LARGER.includes(j.name) || j.size > MOST);
  if (big.length) return { big: big.map((j) => j.name).join(", ") };
  for (const j of S.judges) {
    if (!/^https:\/\/huggingface\.co\//.test(j.url)) why.push(T.odd_judge(j.name, T.why_url));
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
      const say = () => now(T.now_ask(name, k, everything().length, want.item.id, want.turn === 1, ((performance.now() - t) / 1000).toFixed(0)), j, 0);
      say(); tick = setInterval(say, 1000);
      const r = await w.call("ask", { request }); clearInterval(tick); tick = null;
      if (r.error) throw new Stop("answer", r.error);
      const { seconds, ...a } = r; mine(j).set(keyOf(j, want), { request_sha256: sha(request), ...a }); keep(j);
      S.spb = (seconds ?? (performance.now() - t) / 1000) / j.size; row(j);
    }
  } finally { if (tick) clearInterval(tick); w.end(); }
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
  if (S.busy) return; S.busy = true; tell($("say2"), "", ""); window.councilRun = null; render();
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
  const n = everything().length, k = everything().filter((w) => mine(j).has(keyOf(j, w))).length, done = k === n;
  li.className = done ? "done" : "";
  li.querySelector(".st").textContent = done ? T.st_done(voteOf(j)) : k ? T.st_have(k, n) : T.st_wait;
  li.querySelector(".kept").textContent = isKept(j) ? T.st_kept : "";
  const p = li.querySelector("progress"); p.hidden = S.prog[j.name] === undefined; p.value = S.prog[j.name] ?? 0;
  for (const b of li.querySelectorAll("button")) b.disabled = S.busy;
  li.querySelector(".forget").hidden = !isKept(j); li.querySelector(".part").hidden = !k;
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
    list.append(el("li", { id: "j-" + j.name },
      el("div", { className: "head" }, el("b", { textContent: title(j) }), el("span", { className: "quiet", textContent: `${j.maker}, ${T.size(j.size)}` })),
      el("p", { className: "st" }), el("p", { className: "quiet kept" }), el("progress", { max: 1, value: 0 }),
      el("div", { className: "row" }, b("one", T.go_one, () => run([j])), b("forget link", T.forget_one, async () => { if (!S.busy) { await forget(j); render(); } }),
        b("part link", T.save_part, () => save(`answers-${j.name}.json`, partOf(j))))));
    row(j);
  }
  const need = S.judges.filter((j) => !complete(j) && !isKept(j)).reduce((n, j) => n + j.size, 0), kept = [...S.kept.values()].reduce((n, x) => n + x, 0);
  $("room2").textContent = kept ? T.kept_all(kept) : "";
  navigator.storage?.estimate?.().then((e) => { if (need && e?.quota) $("room2").textContent = [kept ? T.kept_all(kept) : "", T.room(e.quota - e.usage, need), e.quota - e.usage < need ? T.room_low : ""].filter(Boolean).join(" "); }).catch(() => {});
  $("go").disabled = S.busy || S.judges.every(complete); $("fp").disabled = S.busy;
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
      const want = new Map(everything().map((w) => [keyOf(j, w), w])), got = new Map();
      for (const a of p.answers) {
        const w = Array.isArray(a) && a.length === 2 && want.get(a[0]); if (!w || !a[1] || typeof a[1] !== "object" || a[1].request_sha256 !== sha(requestOf(S.q, w.item, w.turn))) throw new Error(T.part_form);
        const had = mine(j).get(a[0]); if (had && JSON.stringify(had) !== JSON.stringify(a[1])) throw new Error(T === JA ? `${a[0]} に、残っている物と違う答えがあります` : `${a[0]}: another answer than the one kept here`);
        got.set(a[0], a[1]);
      }
      // all the answers of a judge: recordOf says whether a judge can have given them (a part of them is said at the end)
      const all = new Map([...mine(j), ...got]); if (all.size === want.size) recordOf(S.q, [j], all);
      for (const [k, v] of got) mine(j).set(k, v); keep(j); lines.push(T.part_ok(j.name, got.size));
    } catch (e) { bad = true; lines.push(T.part_bad(f.name, said(e.message))); }
  }
  tell($("sayp"), bad ? "bad" : "", lines.join(" ")); render();
}

// ---- the record and the ruling, as npx yoriai clause writes them
function ruling() {
  const all = new Map(S.judges.flatMap((j) => [...mine(j)]));
  try { S.raw = fileOf(recordOf(S.q, S.judges, all)); S.ruling = S.c ? fileOf(rulingOf(S.c, S.s, S.raw)) : null; }
  catch (e) { tell($("say2"), "bad", T.stop + T.todo.odd(said(e.message))); return; }
  const r = S.ruling && JSON.parse(S.ruling), v = $("verdict3"), h = $("heard3"), prints = $("prints3"); h.textContent = ""; prints.textContent = "";
  if (r) {
    v.className = "verdict" + (r.decision ? "" : " no"); v.textContent = r.decision ? T.decided(r.decision, r.outcome) : T.undecided(r.outcome);
    for (const x of r.heard) h.append(el("li", { textContent: T.heard(S.c.parties[x.heard_first], x.decision) }));
  } else { v.className = "verdict"; v.textContent = T.record_only; }
  const print = (label, value) => prints.append(el("p", {}, el("b", { textContent: label })), el("p", { className: "print", textContent: value }));
  if (r) print(T.fp_ruling, sha(S.ruling)); print(T.fp_record, sha(S.raw));
  $("saveu").hidden = !r; $("check3").textContent = r ? T.cmd_check : ""; $("cmd3").hidden = !r; $("cmd3").textContent = "npx yoriai clause --check ruling.json clause.json statements.json record.json";
  $("made3").hidden = false; $("now").textContent = T.done_all; $("left").textContent = "";
  window.council = { record: S.raw, ruling: S.ruling, record_sha256: sha(S.raw), ruling_sha256: S.ruling && sha(S.ruling) };
}

// ---- the page
for (const id of ["fc", "fs", "fq"]) $(id).addEventListener("change", () => { if (id === "fq") { $("fc").value = ""; $("fs").value = ""; } else $("fq").value = ""; fromInputs(); });
$("go").addEventListener("click", () => run(S.judges.filter((j) => !complete(j))));
$("fp").addEventListener("change", () => parts([...$("fp").files]));
$("saver").addEventListener("click", () => save("record.json", S.raw));
$("saveu").addEventListener("click", () => save("ruling.json", S.ruling));
$("saveq").addEventListener("click", () => save("question.json", fileOf(S.q)));
$("auto").addEventListener("change", render);
window.councilPart = (name) => { const j = S.judges.find((x) => x.name === name); return j ? partOf(j) : null; };
let last = null; try { last = JSON.parse(localStorage.getItem(`${KEY}:last`) ?? "null"); } catch { /* none */ }
if (last) await openFiles(last, true); else render();
window.askReady = true;
