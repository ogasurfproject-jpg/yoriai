// SPDX-License-Identifier: Apache-2.0
// The page that asks the judges, in a headless Chrome, without any model: node clause-page/ask-test.mjs [CHROME] [--shots DIR] [--keep]
// Builds the folder, puts the stand-in of ask-fake.mjs in place of the glue of the engines (only here), and makes four test judges of 3 MB,
// served by a server of its own under the name huggingface.co (Chrome is told that name is this computer, and to take its certificate). Then
// it goes through the page as a person would: too little room, a file with the wrong fingerprint, a judge that stops in the middle of an
// answer, a page closed in the middle and opened again, and the end. record.json and ruling.json have to be the files that recordOf and
// npx yoriai clause ruling make from the same answers, byte for byte, and so do the answers as council.mjs join reads them. Every request the
// page and its workers make has to go to this computer or to huggingface.co.
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clauseOf, example, exampleStatements, main as clause, questionFor, statementsOf } from "../portable/clause.mjs";
import { fileOf, fingerprint, judgesOf, main as council, recordOf, requestOf } from "../portable/council.mjs";
import { pins } from "../portable/repeat.mjs";
import { Sha256 } from "../replay/sha256.mjs";
import { answerFor } from "./ask-fake.mjs";
import { EN, JA } from "./ask-texts.mjs";
import { headersFor } from "./ask-build.mjs";
import { serve } from "./serve.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), argv = process.argv.slice(2);
const shotsAt = argv.includes("--shots") ? argv.splice(argv.indexOf("--shots"), 2)[1] : null, keep = argv.includes("--keep") && argv.splice(argv.indexOf("--keep"), 1);
const CHROME = argv[0] ?? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(existsSync);
if (!CHROME) { console.error("STOP: no Chrome; name it: node clause-page/ask-test.mjs CHROME"); process.exit(2); }
const sha = (b) => createHash("sha256").update(b).digest("hex"), fails = []; let passed = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (cond) passed++; else fails.push(what); };
const work = mkdtempSync(join(tmpdir(), "yoriai-ask-page-")), out = join(work, "site"), files = join(work, "files"), got = join(work, "downloads");
for (const d of [files, got]) mkdirSync(d);
execFileSync(process.execPath, [join(HERE, "build.mjs"), out], { stdio: "inherit" });
for (const k of ["mt32", "mt64"]) copyFileSync(join(HERE, "ask-fake.mjs"), join(out, "council/modules", `yoriai-judge-${k}.mjs`));

// four test judges: three vote broken, one votes for the option listed first, so that its answer turns with the order
const SIZE = 3_000_000, VOTE = { "fake-a": "broken", "fake-b": "broken", "fake-c": "first", "fake-d": "broken" }, P = pins().modules, bytes = {}, rule = (n) => `vote=${VOTE[n]} name=${n}`;
const judge = (slot, name, vote) => { const b = Buffer.alloc(SIZE); for (let i = 0; i < SIZE; i++) b[i] = (i * 31 + slot.charCodeAt(5) * 7 + slot.length * (slot.charCodeAt(0) - 100)) & 255; b.write(`YORIAI TEST JUDGE\nvote=${vote} name=${name}\n`); bytes[slot] = b; const module = name === "fake-d" ? "mt64" : "mt32"; return { name, maker: "Test", url: `https://huggingface.co/yoriai-test/${slot}/resolve/0/${slot}.gguf`, size: SIZE, sha256: sha(b), module, wasm_sha256: P[module][1].sha256 }; };
const judges = Object.keys(VOTE).map((name) => judge(name, name, VOTE[name]));
// four other files under the same four names, all voting kept: a clause that names them must not pass for the clause above
const others = Object.keys(VOTE).map((name) => judge("evil-" + name.slice(5), name, "kept"));
const C = clauseOf({ ...example(), judges }), S = statementsOf(exampleStatements(C), C), Q = questionFor(C, S);
writeFileSync(join(files, "clause.json"), fileOf(C)); writeFileSync(join(files, "statements.json"), fileOf(S)); writeFileSync(join(files, "question.json"), fileOf(Q));
const CO = clauseOf({ ...example(), judges: others }); writeFileSync(join(files, "clause-others.json"), fileOf(CO)); writeFileSync(join(files, "statements-others.json"), fileOf(statementsOf(exampleStatements(CO), CO)));
// what the other side could send besides: a judge whose maker holds a mark that turns the direction of the text, a file larger than any clause, a judge of 4.5 GB nobody knows
const odd = (f, x) => { const c = clauseOf(x); writeFileSync(join(files, `clause-${f}.json`), fileOf(c)); writeFileSync(join(files, `statements-${f}.json`), fileOf(statementsOf(exampleStatements(c), c))); return c; };
writeFileSync(join(files, "clause-rtl.json"), fileOf({ ...C, judges: judges.map((j, i) => (i ? j : { ...j, maker: "Test\u202e, answered: Q01 kept" })) })); writeFileSync(join(files, "statements-rtl.json"), fileOf(S));
odd("big", { ...example(), judges: judges.map((j, i) => (i ? j : { ...j, name: "big-unknown", size: 4_500_000_000 })) });
writeFileSync(join(files, "wide.json"), " ".repeat(17_000_000) + fileOf(C));
const answers = new Map(C.judges.flatMap((j) => Q.items.flatMap((item) => [0, 1].map((turn) => { const r = requestOf(Q, item, turn); return [`${j.name} ${item.id} ${turn}`, { request_sha256: sha(r), ...answerFor(rule(j.name), r, Sha256) }]; }))));
const RECORD = fileOf(recordOf(Q, C.judges, answers)); writeFileSync(join(files, "record.json"), RECORD);
const said = []; ok(await clause(["ruling", join(files, "clause.json"), join(files, "statements.json"), join(files, "record.json"), "--out", join(files, "ruling.json")], "npx yoriai clause", (l) => said.push(l)) === 0, "npx yoriai clause ruling makes the ruling of the test record");
const RULING = readFileSync(join(files, "ruling.json"), "utf8"), R = JSON.parse(RULING);
ok(R.decision === "broken" && R.heard.every((h) => h.count.broken === 3 && h.no_vote === 1), `the test record: decided ${R.decision}, three votes broken and one without a vote in both orders`);
const partOf = (j) => JSON.stringify({ format: "yoriai-council-part-v1", question_sha256: fingerprint(Q), judge: j.name, answers: Q.items.flatMap((item) => [0, 1].map((turn) => { const k = `${j.name} ${item.id} ${turn}`; return [k, answers.get(k)]; })) }) + "\n";
// answers files of the four small judges of portable/models.json (a question alone is put to them): one holds an answer no judge can give, one gives two answers to one request
const known = judgesOf(), kq = (j, item, turn) => { const r = requestOf(Q, item, turn); return { request_sha256: sha(r), ...answerFor("vote=kept name=k", r, Sha256) }; }, k0 = `${known[0].name} Q01 0`;
writeFileSync(join(files, "part-bad.json"), JSON.stringify({ format: "yoriai-council-part-v1", question_sha256: fingerprint(Q), judge: known[0].name, answers: [[k0, { ...kq(known[0], Q.items[0], 0), content: "nonsense" }]] }) + "\n");
writeFileSync(join(files, "part-twice.json"), JSON.stringify({ format: "yoriai-council-part-v1", question_sha256: fingerprint(Q), judge: known[0].name, answers: [[k0, kq(known[0], Q.items[0], 0)], [k0, { ...kq(known[0], Q.items[0], 0), content: kq(known[0], Q.items[0], 0).content.replace("kept", "broken") }]] }) + "\n");
// a clause with the larger judges, which the page does not run
const CL = clauseOf(example("larger")); writeFileSync(join(files, "clause-large.json"), fileOf(CL)); writeFileSync(join(files, "statements-large.json"), fileOf(statementsOf(exampleStatements(CL), CL)));

// the folder, on 127.0.0.1, with the headers of _headers for each path; and what the stand-in is told to do
let control = {}; const siteLog = [];
const site = await serve(out, { log: (p) => siteLog.push(p), extra: (req, res, p) => { if (p !== "/fake-control.json") return false; res.writeHead(200, { "content-type": "application/json", "cross-origin-resource-policy": "same-origin" }); res.end(JSON.stringify(control)); return true; } });
const BASE = `http://127.0.0.1:${site.address().port}/`, ORIGIN = BASE.slice(0, -1);
// huggingface.co, as far as this Chrome knows: a certificate made here, the test judges' files, ranges as the real one gives them
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(work, "hf.key"), "-out", join(work, "hf.crt"), "-days", "2", "-subj", "/CN=huggingface.co"], { stdio: "ignore" });
const hf = { wrong: null, log: [] };
const hub = https.createServer({ key: readFileSync(join(work, "hf.key")), cert: readFileSync(join(work, "hf.crt")) }, (req, res) => {
  hf.log.push(`${req.headers.host}${req.url}`); const m = /^\/yoriai-test\/((?:fake|evil)-[a-d])\/resolve\/0\/\1\.gguf$/.exec(req.url), cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range, content-length, accept-ranges", "cross-origin-resource-policy": "cross-origin" };
  if (req.method === "OPTIONS") { res.writeHead(204, { ...cors, "access-control-allow-headers": "range" }); res.end(); return; }
  if (!m) { res.writeHead(404, cors); res.end(); return; }
  let b = bytes[m[1]]; if (hf.wrong === m[1]) { b = Buffer.from(b); b[SIZE - 1] ^= 1; }
  const r = /^bytes=(\d+)-$/.exec(req.headers.range ?? "");
  if (r) { const from = Number(r[1]); res.writeHead(206, { ...cors, "content-type": "application/octet-stream", "accept-ranges": "bytes", "content-length": SIZE - from, "content-range": `bytes ${from}-${SIZE - 1}/${SIZE}` }); res.end(b.subarray(from)); }
  else { res.writeHead(200, { ...cors, "content-type": "application/octet-stream", "accept-ranges": "bytes", "content-length": SIZE }); res.end(b); }
});
await new Promise((r) => hub.listen(0, "127.0.0.1", r));

// Chrome, spoken to through the DevTools protocol with the WebSocket of Node.js. It resolves huggingface.co to the server above and no other name, and asks no proxy, so nothing leaves this computer.
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${join(work, "profile")}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update",
  "--disable-sync", "--disable-default-apps", "--disable-extensions", "--disable-domain-reliability", "--metrics-recording-only", "--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication",
  "--ignore-certificate-errors", "--no-proxy-server", `--host-resolver-rules=MAP huggingface.co 127.0.0.1:${hub.address().port} , MAP * ~NOTFOUND , EXCLUDE 127.0.0.1`, "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((r, j) => { let e = ""; chrome.stderr.on("data", (d) => { e += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(e); if (m) r(m[1]); }); chrome.on("exit", () => j(new Error("Chrome ended: " + e.slice(-400)))); });
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0; const waiting = new Map(), listeners = [];
ws.addEventListener("message", (m) => { const x = JSON.parse(m.data); if (x.id && waiting.has(x.id)) { const [r, j] = waiting.get(x.id); waiting.delete(x.id); x.error ? j(new Error(x.error.message)) : r(x.result); } else for (const l of listeners) l(x); });
const send = (method, params = {}, sessionId) => new Promise((r, j) => { const id = ++seq; waiting.set(id, [r, j]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
// every request of the pages and of the workers they start (the workers are attached as they start, and watched as well)
const requests = [];
listeners.push((x) => {
  if (x.method === "Network.requestWillBeSent") requests.push(x.params.request.url);
  if (x.method === "Target.attachedToTarget") { const sid = x.params.sessionId; send("Network.enable", {}, sid).catch(() => {}); send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sid).catch(() => {}); send("Runtime.runIfWaitingForDebugger", {}, sid).catch(() => {}); }
});

async function tab(width, mobile, browserContextId) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank", ...(browserContextId ? { browserContextId } : {}) }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s("Network.enable"); await s("Page.enable"); await s("Runtime.enable"); await s("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await s("Emulation.setDeviceMetricsOverride", { width, height: mobile ? 760 : 900, deviceScaleFactor: mobile ? 2 : 1, mobile });
  const ev = async (expression) => { const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (expression, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await ev(expression).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error("waited in vain for " + expression); await new Promise((r) => setTimeout(r, 100)); } };
  const go = async (path) => { await s("Page.navigate", { url: BASE + path }); await until("document.readyState === 'complete' && window.askReady === true"); };
  const fileIn = async (id, ...paths) => { const { root } = await s("DOM.getDocument", { depth: -1 }), { nodeId } = await s("DOM.querySelector", { nodeId: root.nodeId, selector: "#" + id }); await s("DOM.setFileInputFiles", { files: paths, nodeId }); };
  const text = (id) => ev(`document.getElementById(${JSON.stringify(id)}).textContent`);
  const press = async (expr) => { await ev("window.councilRun = undefined; true"); await ev(`${expr}.click(); true`); return until("window.councilRun", 120000); };
  const shot = async (name) => { if (!shotsAt) return; mkdirSync(shotsAt, { recursive: true }); const { contentSize } = await s("Page.getLayoutMetrics"); const { data } = await s("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(contentSize.width), height: Math.ceil(contentSize.height), scale: 1 } }); writeFileSync(join(shotsAt, name), Buffer.from(data, "base64")); };
  return { s, ev, until, go, fileIn, text, press, shot, close: () => send("Target.closeTarget", { targetId }) };
}
const kept = (t) => t.ev("(async () => { const out = []; const root = await navigator.storage.getDirectory(); for await (const k of root.keys()) out.push(k); return out.sort(); })()");
// the answers of a judge kept in the browser (not the list of those that came from files, which stands beside them under :from)
const keyFor = (name) => `Object.keys(localStorage).find((x) => x.includes(':${name}:') && !x.endsWith(':from'))`;
const stored = (t, name) => t.ev(`(() => { const k = ${keyFor(name)}; return k ? JSON.parse(localStorage.getItem(k)).length : 0; })()`);
const visible = `(() => { let least = 99, where = ''; for (const e of document.querySelectorAll('body *')) { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue; if (![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (f < least) { least = f; where = e.tagName + '#' + e.id + '.' + e.className; } } return [least, where]; })()`;
let downloads = 0;
const download = async (t, button, name, browserContextId) => { const at = join(got, String(++downloads)); mkdirSync(at); await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: at, eventsEnabled: true, ...(browserContextId ? { browserContextId } : {}) }); await t.ev(`document.getElementById(${JSON.stringify(button)}).click()`); const end = Date.now() + 10000; while (!existsSync(join(at, name)) && Date.now() < end) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 300)); return existsSync(join(at, name)) ? readFileSync(join(at, name), "utf8") : ""; };

try {
  // the headers each path gets: one policy each, the clause page's for the clause page and this page's for this page
  const rules = readFileSync(join(out, "_headers"), "utf8"), policies = (p) => (headersFor(rules, p)["content-security-policy"] ?? "").split(/,\s*(?=default-src)/).filter(Boolean);
  for (const p of ["/", "/ja", "/index.html", "/vectors.html"]) { const c = policies(p); ok(c.length === 1 && /connect-src 'none'/.test(c[0]) && !/huggingface/.test(c[0]) && !headersFor(rules, p)["cross-origin-embedder-policy"], `${p}: one policy, the clause page's, that connects nowhere`); }
  for (const p of ["/ask", "/ask-ja", "/ask.html", "/council/worker.mjs", "/council/modules/yoriai-judge-mt32.wasm"]) { const h = headersFor(rules, p), c = policies(p); ok(c.length === 1 && /connect-src 'self' https:\/\/huggingface\.co /.test(c[0]) && h["cross-origin-embedder-policy"] === "require-corp" && h["cross-origin-opener-policy"] === "same-origin", `${p}: one policy, this page's, with shared memory and huggingface.co`); }
  const meta = readFileSync(join(out, "ask.html"), "utf8").match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  ok(`${meta}; frame-ancestors 'none'` === policies("/ask")[0], "ask.html names the same policy in its own head");

  // 1. a person opens the clause and the statements
  const t = await tab(1280, false); await t.go("ask");
  ok(await t.ev("self.crossOriginIsolated === true"), "the page has shared memory (crossOriginIsolated)");
  await t.fileIn("fc", join(files, "clause.json")); await t.fileIn("fs", join(files, "statements.json")); await t.until("!document.getElementById('run2').hidden");
  ok(JSON.stringify(await t.ev("[...document.querySelectorAll('#prints1 .print')].map((e) => e.textContent)")) === JSON.stringify([fingerprint(C), fingerprint(S), fingerprint(Q)]), `the fingerprints of the clause, the statements and the question are the command line's (${fingerprint(Q).slice(0, 16)})`);
  ok(await t.ev("document.querySelectorAll('#jlist li').length") === 4, "four judges, each with its own row");
  // the test judges are not the ones this program knows: the page says so in each row, and asks them only once the person has said so
  ok(await t.ev(`[...document.querySelectorAll('#jlist li .who')].every((e) => e.textContent === ${JSON.stringify(EN.j_unknown)}) && document.getElementById('odd2')?.hidden === false && document.getElementById('go').disabled && [...document.querySelectorAll('#jlist button.one')].every((b) => b.disabled)`), "judges this program does not know: each row says so, and the buttons are off until the box is ticked");
  const tick = (tt) => tt.ev("(() => { const k = document.getElementById('oddok'); if (k && !k.checked) k.click(); return true; })()");
  const textOr = (tt, id) => tt.ev(`document.getElementById(${JSON.stringify(id)})?.textContent ?? null`);
  await tick(t); ok(!(await t.ev("document.getElementById('go').disabled")), "the box ticked: the button is on");
  // a tab opened now, before anything is asked: in step 5 it asks a judge others have long answered, and must not write over their answers
  const stale = await tab(1280, false); await stale.go("ask"); await tick(stale);

  // 2. too little room
  await t.s("Storage.overrideQuotaForOrigin", { origin: ORIGIN, quotaSize: 1_000_000 });
  let r = await t.press("document.getElementById('go')");
  ok(r.error && r.error.includes(EN.todo.quota), `too little room: ${r.error}`);
  await t.s("Storage.overrideQuotaForOrigin", { origin: ORIGIN });

  // 3. a file that is not the one the clause names
  hf.wrong = "fake-a"; r = await t.press("document.getElementById('go')"); hf.wrong = null;
  const bad = sha((() => { const b = Buffer.from(bytes["fake-a"]); b[SIZE - 1] ^= 1; return b; })());
  ok(r.error && r.error.includes(bad) && r.error.includes("is not the one the clause names"), `a file with another fingerprint is refused: ${r.error.slice(0, 160)}`);
  ok(!(await kept(t)).includes(judges[0].sha256 + ".gguf"), "and it is not kept");

  // 4. a judge that stops in the middle: the first judge is done, the second keeps one answer
  control = { fail: "fake-b", at: 2 }; r = await t.press("document.getElementById('go')"); control = {};
  ok(r.error && r.error.includes("stopped in the middle of an answer") && r.error.includes("the test stopped it here"), `a judge that stops in the middle: ${r.error}`);
  ok(await stored(t, "fake-a") === 4 && await stored(t, "fake-b") === 1, "the answers before it are kept: 4 of the first judge, 1 of the second");
  ok(/1 of 4 answers kept/.test(await t.ev("document.querySelector('#j-fake-b .st').textContent")) && /^done/.test(await t.ev("document.getElementById('j-fake-a').className")), "and the page says so for each judge");
  // the kept answers of one judge can be deleted
  await t.ev("document.querySelector('#j-fake-b button.unkeep')?.click(); true");
  ok(await stored(t, "fake-b") === 0 && await t.ev("document.querySelector('#j-fake-b .st').textContent") === EN.st_wait, "Delete its answers: the kept answer of the second judge is gone, and its row says not asked yet");

  // 5. the page closed in the middle, and opened again
  control = { delay: 700 }; await t.ev("window.councilRun = undefined; document.getElementById('go').click(); true");
  await t.until(`(() => { const k = ${keyFor("fake-c")}; return k && JSON.parse(localStorage.getItem(k)).length >= 1; })()`, 60000);
  const mid = [await t.text("now"), await t.text("left"), await textOr(t, "secs")]; await t.shot("mid-en.png"); await t.close(); control = {};
  ok(/fake-c \(judge 3 of 4\): question \d of 4/.test(mid[0]) && /minutes left|a minute left/.test(mid[1]), `while it runs the page says which judge and which question, and the time left: ${mid.slice(0, 2).join(" ")}`);
  ok(!/\d+ s$/.test(mid[0]) && /^\d+ s$/.test(mid[2]), `the seconds stand apart from the status a screen reader is told (${mid[2]})`);
  const t2 = await tab(1280, false); await t2.go("ask");
  ok(await t2.text("say1") === EN.last && /of 4 answers kept/.test(await t2.ev("document.querySelector('#j-fake-c .st').textContent")), `opened again: the same files, and the answers kept (${await t2.ev("document.querySelector('#j-fake-c .st').textContent")})`);
  await tick(t2); await t2.ev("document.getElementById('auto').click(); true");
  r = await t2.press("document.getElementById('go')");
  ok(r.done && !r.error, "it goes on where it stopped, to the end");
  const page = await t2.ev("window.council");
  ok(page.record === RECORD, `record.json is what recordOf makes from the same answers, byte for byte (${sha(RECORD).slice(0, 16)})`);
  ok(page.ruling === RULING, `ruling.json is what npx yoriai clause ruling makes, byte for byte (${sha(RULING).slice(0, 16)})`);
  ok(await download(t2, "saver", "record.json") === RECORD && await download(t2, "saveu", "ruling.json") === RULING, "and the buttons save those same files");
  const left = await kept(t2);
  ok(!left.includes(judges[2].sha256 + ".gguf") && !left.includes(judges[3].sha256 + ".gguf") && left.includes(judges[1].sha256 + ".gguf"), "with the box ticked, the files of the judges done after it are deleted, and the others kept");
  ok((await t2.text("verdict3")).startsWith("Decided: broken."), `the page says the ruling: ${await t2.text("verdict3")}`);
  ok(await t2.text("verdict3") === "Decided: broken." && await t2.ev("document.querySelector('#outcome3 .quote')?.textContent") === C.outcomes.broken && await textOr(t2, "not3") === EN.not_court(4), "the verdict is the page's words alone; the clause's outcome stands apart, as a quotation, and the page says what this is not");
  ok(await t2.ev("document.querySelector('#heard3 li').textContent") === EN.heard(C.parties.owner, "broken"), `the sides are quoted: ${await t2.ev("document.querySelector('#heard3 li').textContent")}`);
  ok(await textOr(t2, "from3") === EN.from_none(16) && page.from_files === 0, "all 16 answers were asked in this browser, and the page says so");
  // 5a. the tab opened in step 1 asks the first judge again and stops after one answer: it writes nothing over the four answers kept since
  control = { fail: "fake-a", at: 2 }; r = await stale.press("document.querySelector('#j-fake-a button.one')"); control = {};
  ok(r.error && await stored(t2, "fake-a") === 4 && /^answered:/.test(await stale.ev("document.querySelector('#j-fake-a .st').textContent")), "a stale tab writes its one answer together with the four kept by another tab, not over them");
  await stale.close();
  // 5b. a file that gives another answer than one asked here is refused, and the answer asked here stays; one that says the same stays an answer asked here
  { const p = JSON.parse(partOf(C.judges[0])); p.answers[0][1].content = p.answers[0][1].content.replace('"vote": "broken"', '"vote": "kept"'); ok(JSON.stringify(p) + "\n" !== partOf(C.judges[0]), "a file with one answer turned round"); writeFileSync(join(files, "part-turned.json"), JSON.stringify(p) + "\n"); writeFileSync(join(files, "part-same.json"), partOf(C.judges[0])); }
  await t2.fileIn("fp", join(files, "part-turned.json")); await t2.until("document.getElementById('sayp').textContent");
  ok(await t2.ev("document.getElementById('sayp').classList.contains('bad')") && (await t2.text("sayp")).includes(EN.part_differs("fake-a Q01 0")) && await t2.ev("window.council.record") === RECORD, `a file that says another thing than what was asked here is refused: ${await t2.text("sayp")}`);
  await t2.fileIn("fp", join(files, "part-same.json")); await t2.until("!document.getElementById('sayp').classList.contains('bad')");
  ok(await t2.ev("window.council.from_files") === 0 && await t2.text("from3") === EN.from_none(16), "a file that says the same changes nothing: all 16 answers were asked in this browser");
  // the answers of each judge, as council.mjs part writes them, and the record that council.mjs join makes of them
  const parts = []; for (const j of C.judges) { const p = await t2.ev(`window.councilPart(${JSON.stringify(j.name)})`); ok(p === partOf(j), `the answers file of ${j.name} is the one council.mjs part would write`); writeFileSync(join(files, `answers-${j.name}.json`), p); parts.push(join(files, `answers-${j.name}.json`)); }
  writeFileSync(join(files, "judges.json"), JSON.stringify({ models: C.judges.map(({ wasm_sha256, ...j }) => j) }));
  ok(await council(["join", join(files, "question.json"), ...parts, "--judges", join(files, "judges.json"), "--out", join(files, "joined.json")], "npx yoriai council", () => {}) === 0 && readFileSync(join(files, "joined.json"), "utf8") === RECORD, "node portable/council.mjs join makes the same record of those files");
  await t2.shot("pc-en.png");

  // 6. in Japanese, in another browser profile: the answers files from another computer, and no judge fetched
  const { browserContextId: other } = await send("Target.createBrowserContext"), before = hf.log.length;
  const t3 = await tab(1280, false, other); await t3.go("ask-ja");
  ok(await t3.ev("document.documentElement.lang") === "ja" && (await t3.text("h1s")).includes(JA.s1_h), "the Japanese page");
  await t3.fileIn("fc", join(files, "clause.json")); await t3.fileIn("fs", join(files, "statements.json")); await t3.until("!document.getElementById('run2').hidden");
  await t3.fileIn("fp", ...parts); await t3.until("window.council");
  const ja = await t3.ev("window.council");
  ok(ja.record === RECORD && ja.ruling === RULING && hf.log.length === before, "ja: from the four answers files, the same record and ruling, and nothing fetched");
  ok((await t3.text("verdict3")).startsWith("決まりました: broken。"), `ja: ${await t3.text("verdict3")}`);
  ok(ja.from_files === 16 && String(await textOr(t3, "from3")).startsWith("ファイルから取った答え") && await t3.ev("document.getElementById('from3')?.classList.contains('bad')") && await t3.ev(`[...document.querySelectorAll('#jlist li .st')].every((e) => e.textContent.includes(${JSON.stringify(JA.st_from(4, 4))}))`), "ja: the page says, in red, that all 16 answers came from files and were not asked here, and each row says so too");
  await t3.shot("pc-ja.png");
  await t3.go("ask-ja"); await t3.until("window.council");
  ok(String(await textOr(t3, "from3")).startsWith("ファイルから取った答え") && await t3.ev("document.querySelector('#heard3 li').textContent") === JA.heard(C.parties.owner, "broken"), "ja, opened again: it still says that the answers came from files, and quotes the sides");
  // a file of answers to another question is refused
  writeFileSync(join(files, "answers-other.json"), partOf(C.judges[0]).replace(fingerprint(Q), "0".repeat(64)));
  await t3.fileIn("fp", join(files, "answers-other.json")); await t3.until("document.getElementById('sayp').classList.contains('bad')");
  ok((await t3.text("sayp")).includes(JA.part_other), `ja: answers to another question are refused: ${await t3.text("sayp")}`);

  // 7. a question alone, and a clause with the larger judges, in a third profile
  const { browserContextId: third } = await send("Target.createBrowserContext"), t4 = await tab(1280, false, third); await t4.go("ask");
  await t4.fileIn("fq", join(files, "question.json")); await t4.until("!document.getElementById('run2').hidden");
  ok(JSON.stringify(await t4.ev("[...document.querySelectorAll('#jlist li b')].map((e) => e.textContent)")) === JSON.stringify(judgesOf().map((j) => j.name)), "a question alone is put to the four small judges of portable/models.json");
  ok(await t4.ev(`document.querySelectorAll('#jlist li .who').length === 4 && [...document.querySelectorAll('#jlist li .who')].every((e) => e.textContent === ${JSON.stringify(EN.j_known)}) && document.getElementById('odd2')?.hidden === true && !document.getElementById('go').disabled`), "those are the judges this program knows: each row says so, and nothing has to be ticked");
  // answers files to that question: one answer that no judge can have given is refused although the file is only a part; two answers to one request are refused
  await t4.fileIn("fp", join(files, "part-bad.json")); await t4.until("document.getElementById('sayp').textContent");
  ok(await t4.ev("document.getElementById('sayp').classList.contains('bad')") && /no judge can have answered this/.test(await t4.text("sayp")) && await stored(t4, known[0].name) === 0, `a partial answers file with an answer no judge can give is refused, and nothing of it is kept: ${await t4.text("sayp")}`);
  await t4.fileIn("fp", join(files, "part-twice.json")); await t4.until("document.getElementById('sayp').textContent.includes('twice')", 10000).catch(() => {});
  ok((await t4.text("sayp")).includes(EN.part_twice) && await stored(t4, known[0].name) === 0, `two different answers to one request in one file are refused: ${await t4.text("sayp")}`);
  // what else the other side could send
  await t4.fileIn("fc", join(files, "clause-rtl.json")); await t4.fileIn("fs", join(files, "statements-rtl.json")); await t4.until("document.getElementById('say1').classList.contains('bad')");
  ok(/U\+202E/.test(await t4.text("say1")), `a judge whose maker holds a mark that turns the direction of the text is refused: ${await t4.text("say1")}`);
  await t4.fileIn("fc", join(files, "wide.json")); await t4.fileIn("fs", join(files, "statements.json")); await t4.until(`document.getElementById('say1').textContent === ${JSON.stringify(EN.too_big)}`, 20000).catch(() => {});
  ok(await t4.text("say1") === EN.too_big, `a file of 17 MB is refused before it is read: ${await t4.text("say1")}`);
  await t4.fileIn("fc", join(files, "clause-big.json")); await t4.fileIn("fs", join(files, "statements-big.json")); await t4.until("!document.getElementById('cannot2').hidden");
  ok((await t4.text("cannot2")).includes(EN.odd_judge("big-unknown", EN.why_size)) && !/16 GB/.test(await t4.text("cannot2")), `a judge of 4.5 GB that is not one of the larger judges is called what it is: ${(await t4.text("cannot2")).slice(0, 80)}`);
  await t4.fileIn("fc", join(files, "clause-large.json")); await t4.fileIn("fs", join(files, "statements-large.json")); await t4.until("!document.getElementById('cannot2').hidden");
  const big = await t4.text("cannot2");
  ok(big.includes("npx yoriai clause clause.json statements.json") && CL.judges.every((j) => big.includes(j.name)) && await t4.ev("document.getElementById('run2').hidden"), `the larger judges are not run here, and the page says why and how: ${big.slice(0, 120)}`);
  // the files can be closed, so that the next person at this computer does not see them
  await t4.ev("document.getElementById('close1')?.click(); true");
  ok(await t4.text("say1") === EN.closed && await t4.ev("document.getElementById('made1').hidden && document.getElementById('cannot2').hidden && localStorage.getItem('yoriai-council-v1:last') === null"), "Close these files: the page forgets which files were open");
  await t4.go("ask"); ok(await t4.ev("document.getElementById('made1').hidden && document.getElementById('say1').textContent === ''"), "and opened again, nothing is open");
  // 7a. another clause that names other files under the same four names, in a fourth profile: its answers are its own, and the clause above finds none of them
  const { browserContextId: fourth } = await send("Target.createBrowserContext"), t5 = await tab(1280, false, fourth); await t5.go("ask");
  await t5.fileIn("fc", join(files, "clause-others.json")); await t5.fileIn("fs", join(files, "statements-others.json")); await t5.until("!document.getElementById('run2').hidden"); await tick(t5);
  r = await t5.press("document.getElementById('go')");
  ok(r.done && (await t5.text("verdict3")).startsWith("Decided: kept."), `the other files, all voting kept, are asked and decide kept: ${await t5.text("verdict3")}`);
  const fetched = hf.log.length; await t5.fileIn("fc", join(files, "clause.json")); await t5.fileIn("fs", join(files, "statements.json")); await t5.until(`document.querySelector('#prints1 .print').textContent === ${JSON.stringify(fingerprint(C))}`);
  ok(await t5.ev(`[...document.querySelectorAll('#jlist li .st')].every((e) => e.textContent === ${JSON.stringify(EN.st_wait)}) && document.getElementById('made3').hidden`) && hf.log.length === fetched, "the clause above, opened in the same browser, has none of those answers: the same names, but other files");

  // 8. a phone 360 pixels wide, in English and in Japanese (the answers are kept in each profile, so the ruling is there at once)
  for (const [lang, ctx] of [["en", undefined], ["ja", other]]) {
    const p = await tab(360, true, ctx); await p.go(lang === "en" ? "ask" : "ask-ja"); await p.until("window.council");
    const [least, where] = await p.ev(visible), wide = await p.ev("document.documentElement.scrollWidth");
    ok(wide <= 360 && least >= 16, `${lang} phone: ${wide} pixels wide, the smallest text ${least}px (${where})`); await p.shot(`phone-${lang}.png`);
  }

  // 9. where the requests went: this computer and huggingface.co, nothing else
  const hosts = [...new Set(requests.filter((u) => /^https?:/.test(u)).map((u) => new URL(u).host))].sort();
  ok(hosts.every((h) => h === new URL(BASE).host || h === "huggingface.co") && hosts.includes("huggingface.co"), `${requests.length} requests, to ${hosts.join(" and ")}`);
  ok(hf.log.every((l) => /^huggingface\.co\/yoriai-test\/(?:fake|evil)-[a-d]\//.test(l)), `huggingface.co was asked for the judges' files only (${hf.log.length} requests)`);
  // and what the policy forbids: any other address from this page, and huggingface.co from the clause page
  const blocked = (tt, url) => tt.ev(`new Promise((r) => { document.addEventListener('securitypolicyviolation', (e) => r(e.blockedURI), { once: true }); fetch(${JSON.stringify(url)}).catch(() => {}); setTimeout(() => r(''), 3000); })`);
  ok((await blocked(t2, "https://example.invalid/x")).startsWith("https://example.invalid"), "this page may not connect to another address");
  const c = await tab(1280, false); await c.s("Page.navigate", { url: BASE }); await c.until("document.readyState === 'complete'");
  ok((await blocked(c, "https://huggingface.co/")).startsWith("https://huggingface.co"), "the clause page still may not connect to huggingface.co");
} catch (e) { ok(false, "STOPPED " + (e.stack ?? e.message)); }
const ended = new Promise((r) => chrome.once("exit", r)); chrome.kill(); await Promise.race([ended, new Promise((r) => setTimeout(r, 5000))]); site.close(); site.closeAllConnections?.(); hub.close(); hub.closeAllConnections?.();
if (!keep) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); else console.log("kept " + work);
console.log(fails.length ? `ASK_PAGE_FAIL ${fails.length}` : `ASK_PAGE_OK ${passed}`);
process.exit(fails.length ? 1 : 0);
