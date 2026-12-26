// SPDX-License-Identifier: Apache-2.0
// A signed answer, asked again on this computer. Everything it needs is fetched, and each file is used only when its size and
// SHA-256 are the ones pinned in signed_answers.json.
//
//   node portable/repeat.mjs                             the signed answers there are
//   node portable/repeat.mjs MODEL QUESTION...           ask again and compare to the last bit
//        [--threads N] [--dir FOLDER] [--weights FILE] [--out REPORT.json]
//   node portable/repeat.mjs MODEL --check               only check the signed records, without the model's file
//   node portable/repeat.mjs pins --check | --write      signed_answers.json against the files of this repository
//
// The records are checked as js/attested_judge.js checks them: the bytes sent and received hash to what an enclave signed,
// and Google's token names the program and the key. Then the module and the weights the records name answer the recorded
// request again. In the npm package this is `npx yoriai replay`.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { cpus, homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { cpuName, open } from './judge.mjs';
import { hashOf } from './weights.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), PINS = join(HERE, 'signed_answers.json');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const gb = (n) => (n / 1e9).toFixed(1) + ' GB', WAIT = Number(process.env.YORIAI_WAIT_MS ?? 3000);
export const pins = () => JSON.parse(readFileSync(PINS, 'utf8'));

// A file from an address, written as it arrives, so that a broken connection or a second start goes on where it stopped. The
// caller checks its hash. fetch() is not used: in some versions of Node.js 22 it takes the whole program down when a server
// closes the connection early.
function get(url, at, size, say, hops = 0) {
  return new Promise((done, fail) => {
    const had = existsSync(at) ? statSync(at).size : 0;
    if (had === size) return done();
    if (had > size) truncateSync(at, 0);
    const from = had > size ? 0 : had, u = new URL(url);
    const req = (u.protocol === 'http:' ? http : https).get(u, { headers: { 'user-agent': 'yoriai-replay', ...(from ? { range: `bytes=${from}-` } : {}) } }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) {
        r.resume();
        return hops > 5 ? fail(new Error('too many redirects')) : get(new URL(r.headers.location, u).href, at, size, say, hops + 1).then(done, fail);
      }
      if (r.statusCode !== 200 && !(from && r.statusCode === 206)) { r.resume(); return fail(new Error(`HTTP ${r.statusCode}`)); }
      const go = r.statusCode === 206 ? from : 0;
      let n = go, next = Math.floor(n / 1e8);
      r.on('data', (c) => { n += c.length; if (n > size) return r.destroy(new Error('the file is longer than the pinned one')); if (size > 1e8 && Math.floor(n / 1e8) > next) { next = Math.floor(n / 1e8); say(`  ${gb(n)} of ${gb(size)}`); } });
      pipeline(r, createWriteStream(at, { flags: go ? 'a' : 'w' })).then(() => (n === size ? done() : fail(new Error(`the connection ended at ${n} of ${size} bytes`))), fail);
    });
    req.setTimeout(60000, () => req.destroy(new Error('no data for a minute')));
    req.on('error', fail);
  });
}

// Keeps trying as long as something arrives; gives up after six tries in a row that brought nothing.
async function fetched(url, at, size, say) {
  for (let dry = 0; ;) {
    const before = existsSync(at + '.part') ? statSync(at + '.part').size : 0;
    try { await get(url, at + '.part', size, say); return; } catch (e) {
      const now = existsSync(at + '.part') ? statSync(at + '.part').size : 0;
      dry = now > before ? 0 : dry + 1;
      if (dry === 6 || /longer/.test(e.message)) throw new Error(`${url}: ${e.message}`);
      say(`  ${e.message}; trying again`);
      await new Promise((d) => setTimeout(d, WAIT * (dry + 1)));
    }
  }
}

// A pinned file: the repository's own copy, the one kept from last time, or a fresh one from the address.
async function pinned(p, base, dir, say) {
  const ok = (b) => b.length === p.size && sha(b) === p.sha256;
  for (const at of [join(ROOT, p.path), join(dir, p.sha256.slice(0, 16) + '-' + p.path.split('/').pop())]) {
    if (existsSync(at) && statSync(at).size === p.size) { const b = readFileSync(at); if (ok(b)) return [at, b]; }
  }
  const at = join(dir, p.sha256.slice(0, 16) + '-' + p.path.split('/').pop());
  mkdirSync(dir, { recursive: true });
  await fetched(base + p.path, at, p.size, say);
  const b = readFileSync(at + '.part');
  if (!ok(b)) { rmSync(at + '.part'); throw new Error(`${base + p.path} is not the pinned file: ${b.length} bytes, SHA-256 ${sha(b)}`); }
  renameSync(at + '.part', at);
  return [at, b];
}

// The file of weights, hashed in full every time it is used.
async function weightsOf(w, file, say) {
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    say(`weights: fetching ${gb(w.size)} from the publisher, once: ${w.url}`);
    await fetched(w.url, file, w.size, say);
    const got = await hashOf(file + '.part');
    if (got !== w.sha256) { rmSync(file + '.part'); throw new Error(`the publisher's file is not the recorded one: SHA-256 ${got}, recorded ${w.sha256}`); }
    return renameSync(file + '.part', file);
  }
  const size = statSync(file).size, got = size === w.size ? await hashOf(file) : 'not read';
  if (got !== w.sha256) throw new Error(`${file} is not the recorded file: ${size} bytes, SHA-256 ${got}; recorded ${w.size} bytes, ${w.sha256}`);
}

// The module's two files side by side under the names judge.mjs opens them by.
function moduleDir(files, kind, dir) {
  const [js, wasm] = files.map(([at]) => at);
  if (dirname(js) === dirname(wasm) && js.endsWith(`yoriai-judge-${kind}.mjs`) && !js.startsWith(dir)) return dirname(js);
  const to = join(dir, 'modules-' + sha(Buffer.concat(files.map(([, b]) => b))).slice(0, 16));
  mkdirSync(to, { recursive: true });
  files.forEach(([, b], i) => writeFileSync(join(to, `yoriai-judge-${kind}.${i ? 'wasm' : 'mjs'}`), b));
  return to;
}

// The answers of a checked bundle; every byte used is hashed here and compared with the signed record.
function answersOf(bundle) {
  const boot = bundle.records[0].body, m = /^wasm-([0-9a-f]{7})-(st32|mt32|mt64)-([0-9a-f]{64})$/.exec(boot.llama.build_info);
  if (!m) throw new Error('this run did not use the portable judge');
  const ex = new Map(bundle.exchanges.map((e) => [e.seq, e])), out = [];
  for (const r of bundle.records) {
    if (r.kind !== 'answer' || r.body.output_sha256 === null) continue;
    const e = ex.get(r.seq), q = Buffer.from(e.request_b64, 'base64'), a = Buffer.from(e.response_b64, 'base64');
    if (sha(q) !== r.body.request_sha256 || sha(a) !== r.body.response_sha256) throw new Error(`record ${r.seq}: the bytes are not the ones it names`);
    const j = JSON.parse(a), text = j.choices[0].message.content;
    if (sha(Buffer.from(text)) !== r.body.output_sha256) throw new Error(`record ${r.seq}: the text is not the one it names`);
    out.push({ item: r.body.item, seq: r.seq, block: r.body.block.height, request: q.toString('utf8'), text, tokens: j.portable.tokens, logits_sha256: j.portable.logits_sha256 });
  }
  return { boot, kind: m[2], wasm_sha256: m[3], answers: out };
}

function pick(P, name) {
  const all = P.runs.flatMap((r) => r.models.map((m) => ({ ...m, run: r }))), k = name.toLowerCase();
  const got = all.filter((m) => m.name === k), some = got.length ? got : all.filter((m) => m.name.startsWith(k) || m.title.toLowerCase().startsWith(k));
  if (some.length !== 1) throw new Error(`${some.length ? 'more than one model begins with' : 'no signed answers of'} ${name}; there are: ${all.map((m) => m.name).join(', ')}`);
  return some[0];
}

// The engine holds this thread until it has the whole answer, so another one counts the seconds on a terminal.
async function clock() {
  if (!process.stderr.isTTY) return async () => {};
  const w = new Worker(`const { writeSync } = require('node:fs'), t = Date.now(); setInterval(() => { try { writeSync(2, '\\r  asking, ' + Math.round((Date.now() - t) / 1000) + ' s ') } catch {} }, 1000)`, { eval: true });
  await once(w, 'online');
  return async () => { await w.terminate(); try { writeSync(2, '\r' + ' '.repeat(24) + '\r'); } catch {} };
}

// opts: {check, threads, dir, weights, out}; returns the report
export async function repeat(name, items, opts = {}, say = console.log) {
  const P = pins(), m = pick(P, name), dir = resolve(opts.dir ?? join(homedir(), '.cache', 'yoriai'));
  const [, policy] = await pinned(m.run.policy, P.base, dir, say), [, raw] = await pinned(m.bundle, P.base, dir, say);
  const { checkBundle } = await import('../js/attested_judge.js');
  const bundle = JSON.parse(raw), v = await checkBundle(bundle, JSON.parse(policy));
  if (v.verdict !== 'VERIFIED') throw new Error(`the signed records do not check: ${JSON.stringify(v.checks)}`);
  const run = answersOf(bundle), by = new Map(run.answers.map((x) => [x.item, x]));
  say(`records: ${run.answers.length} signed answers of ${m.title} (${m.maker}) check; Google's token names the program and the key that signed them`);
  if (opts.check) return { model: m.name, verdict: v.verdict, answers: run.answers.length };
  const want = items.map((i) => by.get(i.toUpperCase()) ?? (() => { throw new Error(`no question ${i}; there are ${run.answers[0].item} to ${run.answers.at(-1).item}`); })());
  const P2 = P.modules[run.kind];
  if (P2[1].sha256 !== run.wasm_sha256) throw new Error('signed_answers.json does not pin the module the records name');
  const files = [await pinned(P2[0], P.base, dir, say), await pinned(P2[1], P.base, dir, say)];
  if (!WebAssembly.validate(files[1][1])) throw new Error(`Node.js ${process.version} cannot run the engine this model needs; Node.js 24 can`);
  const at = moduleDir(files, run.kind, dir);
  const w = run.boot.weights, file = opts.weights ? resolve(opts.weights) : join(dir, w.sha256.slice(0, 16) + '.gguf');
  await weightsOf(w, file, say);
  say(`weights: SHA-256 ${w.sha256}, the file the records name`);
  const threads = opts.threads ?? Math.max(1, Math.min(16, cpus().length - 1)), j = await open(file, { kind: run.kind, threads, dir: at });
  if (j.wasm_sha256 !== run.wasm_sha256) throw new Error('the module is not the one the records name');
  say(`engine: SHA-256 ${j.wasm_sha256}, the one the records name; ${threads} thread${threads === 1 ? '' : 's'}`);
  say('asking again; the slow part is reading the question, a minute or a few');
  const rows = [];
  for (const x of want) {
    say(`\n${x.item}, signed after Bitcoin block ${x.block}\n  signed: ${x.text}`);
    const stop = await clock(), t = Date.now(), r = j.ask(x.request), seconds = (Date.now() - t) / 1000;
    await stop();
    if (r.error) throw new Error(r.error);
    const o = { item: x.item, seq: x.seq, text: r.content === x.text, tokens: JSON.stringify(r.tokens) === JSON.stringify(x.tokens), logits: r.logits_sha256 === x.logits_sha256, logits_sha256: r.logits_sha256, seconds };
    o.same = o.text && o.tokens && o.logits;
    rows.push(o);
    say(`  here:   ${r.content}\n  ${o.same ? `the same, to the last bit of every number (${x.tokens.length} tokens, ${o.seconds.toFixed(0)} s)` : `NOT THE SAME: text ${o.text}, tokens ${o.tokens}, numbers ${o.logits}`}\n  signed ${x.logits_sha256}\n  here   ${o.logits_sha256}`);
  }
  if (!opts.weights) say(`\nthe model's file is kept for next time (${gb(w.size)}): ${file}`);
  return { format: 'yoriai-portable-replay-v1', bundle: m.bundle.path, bundle_sha256: m.bundle.sha256, model: m.name, weights_sha256: w.sha256, module: run.kind, wasm_sha256: j.wasm_sha256, js_sha256: j.js_sha256, threads,
    machine: { cpu: `${process.platform} ${process.arch}, ${cpuName()}`, node: process.version, v8: process.versions.v8 }, same: rows.filter((x) => x.same).length, of: rows.length, answers: rows };
}

// signed_answers.json as the files of this repository make it. The commit is the one it already names: those files do not change.
function made(P) {
  const pin = (path) => { const b = readFileSync(join(ROOT, path)); return { path, size: b.length, sha256: sha(b) }; };
  const kinds = new Set(), runs = P.runs.map((r) => {
    const models = readdirSync(join(ROOT, r.folder)).filter((f) => /^bundle_.*\.json$/.test(f)).map((f) => {
      const boot = JSON.parse(readFileSync(join(ROOT, r.folder, f), 'utf8')).records[0].body, was = r.models.find((m) => m.name === boot.weights.name) ?? {}, kind = boot.llama.build_info.split('-')[2];
      kinds.add(kind);
      return { name: boot.weights.name, title: was.title ?? boot.weights.name, maker: was.maker ?? '', size: boot.weights.size, module: kind, bundle: pin(`${r.folder}/${f}`) };
    }).sort((a, b) => a.size - b.size);
    return { folder: r.folder, questions: r.questions, policy: pin(`${r.folder}/check_policy.json`), models };
  });
  return JSON.stringify({ format: 'yoriai-signed-answers-v1', commit: P.commit, base: `https://raw.githubusercontent.com/ogasurfproject-jpg/yoriai/${P.commit}/`, runs,
    modules: Object.fromEntries([...kinds].sort().map((k) => [k, ['mjs', 'wasm'].map((e) => pin(`portable/modules/yoriai-judge-${k}.${e}`))])) }, null, 1) + '\n';
}

export async function main(argv, cmd = 'node portable/repeat.mjs') {
  const a = [...argv], arg = (k) => { const i = a.indexOf(k); if (i < 0) return undefined; const [, x] = a.splice(i, 2); if (x === undefined) throw new Error(`${k} needs a value`); return x; };
  const flag = (k) => { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); return i >= 0; };
  const o = { threads: arg('--threads'), dir: arg('--dir'), weights: arg('--weights'), out: arg('--out'), check: flag('--check'), write: flag('--write') };
  if (o.threads !== undefined && !(Number.isInteger(o.threads = Number(o.threads)) && o.threads > 0)) throw new Error('--threads needs a whole number');
  const bad = a.find((x) => x.startsWith('--'));
  if (bad) throw new Error(`${bad} is not an option`);
  if (a[0] === 'pins') {
    const P = pins(), now = made(P);
    if (o.write) writeFileSync(PINS, now);
    else if (now !== readFileSync(PINS, 'utf8')) { console.log('SIGNED_ANSWERS_DIFFER signed_answers.json is not what the files of this repository make'); return 1; }
    console.log(`SIGNED_ANSWERS_PINNED ${P.runs.flatMap((r) => r.models).length} models at ${P.commit.slice(0, 7)}`);
    return 0;
  }
  if (!a.length || (a.length === 1 && !o.check)) {
    const P = pins(), only = a.length ? pick(P, a[0]) : null;
    console.log('Open models answered these questions inside a locked machine, and the machine signed the answers.\nAsk one again here: if a signed answer is real, yours is the same to the last bit.\n');
    for (const r of P.runs) {
      for (const m of r.models) if (!only || only.name === m.name) console.log(`  ${m.name.padEnd(24)} ${m.title} (${m.maker}), ${gb(m.size)} to fetch once`);
      console.log(`\n  questions: ${r.questions}\n`);
    }
    console.log(`${cmd} ${only?.name ?? P.runs[0].models[0].name} F20`);
    return 0;
  }
  const r = await repeat(a[0], a.slice(1), o);
  if (o.check) { console.log(`SIGNED_ANSWERS_CHECKED ${r.answers} answers of ${r.model}`); return 0; }
  if (o.out) writeFileSync(o.out, JSON.stringify(r, null, 1) + '\n');
  console.log(`\n${r.same === r.of ? 'PORTABLE_REPLAY_SAME' : 'PORTABLE_REPLAY_DIFFERS'} ${r.same} of ${r.of} answers: the signed text, the signed tokens and the same bits in every logit`);
  return r.same === r.of ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('STOP: ' + e.message); process.exit(2); });
}
