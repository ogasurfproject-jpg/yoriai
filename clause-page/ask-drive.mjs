// SPDX-License-Identifier: Apache-2.0
// Opens the page that asks the judges in a real Chrome, as a visitor would, and writes down what came out. For the workflow council-page.yml
// on GitHub's machines, and for anyone who wants to try it on their own. It speaks the DevTools protocol of Chrome with the WebSocket of
// Node.js 24, so it needs Chrome and nothing else. FOLDER is what build.mjs made; it is served from here, with the headers of _headers.
//   node clause-page/ask-drive.mjs FOLDER judge NAME CLAUSE.json STATEMENTS.json ANSWERS.json     ask one judge; its answers as council.mjs part writes them
//   node clause-page/ask-drive.mjs FOLDER join CLAUSE.json STATEMENTS.json OUT PART.json...       the record and the ruling the page makes of answers files
//        [--chrome PATH] [--minutes N] [--flag CHROME_FLAG]...
// Next to ANSWERS.json (or in OUT) it writes drive.json: the browser, how long it took, what the page said, and every host the page and its
// workers asked something of.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { serve } from "./serve.mjs";

const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); if (i < 0) return d; const [, v] = a.splice(i, 2); return v; };
const flags = []; for (let f; (f = opt("--flag")) !== undefined;) flags.push(f);
const CHROME = opt("--chrome") ?? ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/chromium"].find(existsSync), minutes = Number(opt("--minutes", "110"));
const [folder, verb, ...rest] = a;
if (!CHROME || !["judge", "join"].includes(verb) || (verb === "judge" && rest.length !== 4) || (verb === "join" && rest.length < 4)) { console.error("usage: node clause-page/ask-drive.mjs FOLDER judge NAME CLAUSE STATEMENTS ANSWERS | FOLDER join CLAUSE STATEMENTS OUT PART... [--chrome PATH]"); process.exit(2); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = Date.now(), stamp = () => `${new Date().toISOString().slice(11, 19)} ${((Date.now() - t0) / 60000).toFixed(1)} min`;
const site = await serve(resolve(folder)), BASE = `http://127.0.0.1:${site.address().port}/`;
const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${mkdtempSync(join(tmpdir(), "yoriai-ask-drive-"))}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
  "--disable-component-update", "--disable-sync", "--disable-default-apps", "--disable-extensions", "--disable-features=Translate,OptimizationHints,MediaRouter", "--no-sandbox", "--disable-dev-shm-usage", ...flags, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((r, j) => { let e = ""; chrome.stderr.on("data", (d) => { e += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(e); if (m) r(m[1]); }); chrome.on("exit", () => j(new Error("Chrome ended: " + e.slice(-400)))); });
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0; const waiting = new Map(), hosts = new Set();
const send = (method, params = {}, sessionId) => new Promise((r, j) => { const id = ++seq; waiting.set(id, [r, j]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
ws.addEventListener("message", (m) => {
  const x = JSON.parse(m.data);
  if (x.id && waiting.has(x.id)) { const [r, j] = waiting.get(x.id); waiting.delete(x.id); return x.error ? j(new Error(x.error.message)) : r(x.result); }
  if (x.method === "Network.requestWillBeSent" && /^https?:/.test(x.params.request.url)) hosts.add(new URL(x.params.request.url).host);
  if (x.method === "Target.attachedToTarget") { const sid = x.params.sessionId; send("Network.enable", {}, sid).catch(() => {}); send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sid).catch(() => {}); }
});
const report = { format: "yoriai-ask-drive-v1", verb, browser: (await send("Browser.getVersion")).product, platform: `${process.platform} ${process.arch}`, cores: (await import("node:os")).cpus().length };
const { targetId } = await send("Target.createTarget", { url: "about:blank" }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }), s = (m, p) => send(m, p, sessionId);
await s("Network.enable"); await s("Page.enable"); await s("Runtime.enable"); await s("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
const ev = async (expression) => { const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const until = async (expression, ms, tell) => { const end = Date.now() + ms; let last = 0; for (;;) { const v = await ev(expression).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error(`waited ${Math.round(ms / 60000)} minutes in vain for ${expression}`); if (tell && Date.now() - last > 60000) { last = Date.now(); console.log(`${stamp()}  ${await ev(tell).catch(() => "")}`); } await wait(1000); } };
const fileIn = async (id, ...paths) => { const { root } = await s("DOM.getDocument", { depth: -1 }), { nodeId } = await s("DOM.querySelector", { nodeId: root.nodeId, selector: "#" + id }); await s("DOM.setFileInputFiles", { files: paths.map((p) => resolve(p)), nodeId }); };
let code = 1, at;
try {
  await s("Page.navigate", { url: BASE + "ask" }); await until("document.readyState === 'complete' && window.askReady === true", 60000);
  report.isolated = await ev("self.crossOriginIsolated");
  const [clause, statements] = verb === "judge" ? rest.slice(1, 3) : rest.slice(0, 2);
  await fileIn("fc", clause); await fileIn("fs", statements); await until("!document.getElementById('run2').hidden || !document.getElementById('cannot2').hidden || document.getElementById('say1').classList.contains('bad')", 30000);
  const no = await ev("document.getElementById('run2').hidden && (document.getElementById('cannot2').textContent || document.getElementById('say1').textContent)"); if (no) throw new Error(no);
  // judges that are not the ones this program knows are asked only when the box is ticked; this is a test harness, so it ticks it and writes that down
  report.odd_judges = await ev("(() => { const o = document.getElementById('odd2'), k = document.getElementById('oddok'); if (o.hidden) return false; if (!k.checked) k.click(); return true; })()");
  if (verb === "judge") {
    const name = rest[0]; at = resolve(rest[3]);
    if (!await ev(`!!document.querySelector('#jlist button.one[data-judge=${JSON.stringify(name)}]')`)) throw new Error(`the clause names no judge ${name}`);
    console.log(`${stamp()}  asking ${name}`);
    await ev(`window.councilRun = undefined; document.querySelector('#jlist button.one[data-judge=${JSON.stringify(name)}]').click(); true`);
    const run = await until("window.councilRun", minutes * 60000, "document.getElementById('now').textContent + ' ' + document.getElementById('left').textContent");
    report.run = run; report.said = await ev(`document.querySelector('#j-' + CSS.escape(${JSON.stringify(name)}) + ' .st').textContent`);
    if (run.error) throw new Error(run.error);
    mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, await ev(`window.councilPart(${JSON.stringify(name)})`)); console.log(`${stamp()}  ${name}: ${report.said}`); code = 0;
  } else {
    at = resolve(rest[2], "answers"); mkdirSync(resolve(rest[2]), { recursive: true });
    await fileIn("fp", ...rest.slice(3)); const c = await until("window.council || (document.getElementById('sayp').classList.contains('bad') && document.getElementById('sayp').textContent)", 60000);
    if (typeof c === "string") throw new Error(c);
    writeFileSync(resolve(rest[2], "record.json"), c.record); if (c.ruling) writeFileSync(resolve(rest[2], "ruling.json"), c.ruling);
    report.record_sha256 = c.record_sha256; report.ruling_sha256 = c.ruling_sha256; report.verdict = await ev("document.getElementById('verdict3').textContent");
    console.log(`record ${c.record_sha256}\nruling ${c.ruling_sha256}\n${report.verdict}`); code = 0;
  }
} catch (e) { report.error = e.message; console.log(`STOPPED ${e.message}`); }
report.minutes = Number(((Date.now() - t0) / 60000).toFixed(1)); report.hosts = [...hosts].map((h) => (h === new URL(BASE).host ? "this computer" : h)).sort();
writeFileSync(join(at ? (verb === "judge" ? dirname(at) : dirname(at)) : ".", verb === "judge" ? `drive-${rest[0]}.json` : "drive.json"), JSON.stringify(report, null, 1) + "\n");
const ended = new Promise((r) => chrome.once("exit", r)); chrome.kill(); await Promise.race([ended, wait(5000)]); site.close(); site.closeAllConnections?.();
process.exit(code);
