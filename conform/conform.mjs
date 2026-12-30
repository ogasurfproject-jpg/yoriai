// SPDX-License-Identifier: Apache-2.0
// Holds a program of any language to COUNCIL.md and CLAUSE.md: the cases of vectors/council-v1.json, vectors/clause-v1.json and
// vectors/conform-v1.json, put to the program through the command line of conform/CONTRACT.md. Every answer a case has to give is in
// those files; this program runs nothing of portable/ and sends nothing anywhere.
//
//   node conform/conform.mjs [--only council|clause] [--report FILE] [--timeout SECONDS] [--jobs N] [--first] [--keep]
//                            PROGRAM [ARGS...]
//
// The last line is CONFORMS N of N, with the files of cases, or CONFORMS_NOT and how many matched. It says that this program, on this
// computer, gave what these cases have to give; nothing more. --report writes what was run and what came out, without a name, a
// machine or a time, so the same program and the same result give the same file.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), VECTORS = join(HERE, '..', 'vectors');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const MOST_OUTPUT = 16 * 1024 * 1024, LIVE = new Set();
const kill = (p) => { try { if (process.platform === 'win32') p.kill('SIGKILL'); else process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* gone */ } } };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { for (const p of LIVE) kill(p); process.exit(130); });
const USAGE = 'usage: node conform/conform.mjs [--only council|clause] [--report FILE] [--timeout SECONDS] [--jobs N] [--first] [--keep] PROGRAM [ARGS...]';

// ---- the program, run once for one step of a case
function run(program, args, deadline) {
  return new Promise((done) => {
    const left = deadline - Date.now();
    if (left <= 0) return done({ code: null, out: Buffer.alloc(0), err: '', why: 'time' });
    let p;
    // a process group of its own, so that a program that started others is stopped with all of them
    try { p = spawn(program[0], [...program.slice(1), ...args], { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' }); } catch (e) { return done({ code: null, out: Buffer.alloc(0), err: String(e.message), why: 'start' }); }
    LIVE.add(p);
    const out = [], err = []; let size = 0, why = null, errSize = 0, ended = false;
    const end = (x) => { if (!ended) { ended = true; clearTimeout(timer); LIVE.delete(p); done(x); } };
    const stop = (w) => { if (!why) { why = w; kill(p); setTimeout(() => end({ code: null, out: Buffer.concat(out), err: '', why }), 200).unref(); } };
    const timer = setTimeout(() => stop('time'), left);
    p.stdout.on('data', (b) => { size += b.length; if (size > MOST_OUTPUT) stop('output'); else out.push(b); });
    p.stderr.on('data', (b) => { errSize += b.length; err.push(b); while (err.length > 1 && errSize - err[0].length > 4096) errSize -= err.shift().length; });
    p.on('error', (e) => end({ code: null, out: Buffer.alloc(0), err: String(e.message), why: 'start' }));
    p.on('close', (code, signal) => end({ code: why ? null : code, signal, out: Buffer.concat(out), err: Buffer.concat(err).toString('utf8').slice(-1000), why }));
  });
}
// What a step came to: 'ok', 'refused', or a failure that ends the case
function outcome(r) {
  if (r.why === 'time') return 'took too long';
  if (r.why === 'output') return 'wrote more than 16 MiB';
  if (r.why === 'start') return `could not be started: ${r.err}`;
  const text = r.out.toString('utf8');
  if (r.code === 0) return 'ok';
  if (r.code === 1 && /^REFUSED(\s|$)/m.test(text)) return 'refused';
  return `ended with ${r.signal ? 'signal ' + r.signal : 'exit code ' + r.code}${r.err ? ': ' + r.err.trim().split('\n').at(-1) : ''}`;
}
const line = (r, k) => { const l = r.out.toString('utf8').split('\n').find((x) => x.startsWith(k + ' ')); return l === undefined ? null : l.slice(k.length + 1).trim(); };

// ---- the cases
function load(name) { const b = readFileSync(join(VECTORS, name)); return { doc: JSON.parse(b.toString('utf8')), sha256: sha(b) }; }
const bytesOf = (c, k) => (c[k + '_base64'] !== undefined ? Buffer.from(c[k + '_base64'], 'base64') : c[k] === undefined ? undefined : Buffer.from(c[k], 'utf8'));

function cases(only) {
  const C = load('council-v1.json'), L = load('clause-v1.json'), F = load('conform-v1.json'), out = [];
  if (F.doc.council_v1_sha256 !== C.sha256 || F.doc.clause_v1_sha256 !== L.sha256) throw new Error('vectors/conform-v1.json was made from other files than vectors/council-v1.json and vectors/clause-v1.json');
  const councilReq = new Map(F.doc.council_requests), clauseReq = new Map(F.doc.clause_requests);
  if (only !== 'clause') {
    for (const [file, doc] of [['council-v1', C.doc], ['conform-v1', F.doc]]) {
      for (const c of doc.questions) out.push({ set: `${file} questions`, name: c.name, run: (ctx) => question(ctx, c) });
      for (const c of doc.question_files ?? []) out.push({ set: `${file} question_files`, name: c.name, run: (ctx) => questionFile(ctx, c) });
      for (const c of doc.records) out.push({ set: `${file} records`, name: c.name, run: (ctx) => record(ctx, c, C.doc.judges, F.doc.answer, c.requests ?? councilReq.get(c.name)) });
      for (const c of doc.files) out.push({ set: `${file} files`, name: c.name, run: (ctx) => recordFile(ctx, c) });
    }
  }
  if (only !== 'council') {
    for (const c of L.doc.cases) out.push({ set: 'clause-v1 cases', name: c.name, run: (ctx) => clauseCase(ctx, c, F.doc.clause_answer, clauseReq.get(c.name)) });
    for (const c of F.doc.cases) out.push({ set: 'conform-v1 cases', name: c.name, run: (ctx) => clauseCase(ctx, c, F.doc.clause_answer, c.requests) });
  }
  return { list: out, vectors: { 'council-v1.json': C.sha256, 'clause-v1.json': L.sha256, 'conform-v1.json': F.sha256 } };
}

async function question(ctx, c) {
  const q = ctx.write('question.json', JSON.stringify(c.input)), r = await ctx.run('question', q), o = outcome(r);
  if (c.refused) return o === 'refused' ? null : { got: o === 'ok' ? 'read as a question' : o, want: 'REFUSED' };
  if (o !== 'ok') return { got: o, want: 'FINGERPRINT and REQUEST lines' };
  const fp = line(r, 'FINGERPRINT'), reqs = r.out.toString('utf8').split('\n').filter((l) => l.startsWith('REQUEST ')).map((l) => l.slice(8).trim() + '\n').join('');
  if (fp !== c.fingerprint) return { got: { fingerprint: fp }, want: { fingerprint: c.fingerprint } };
  if (sha(reqs) !== c.requests_sha256) return { got: { requests_sha256: sha(reqs) }, want: { requests_sha256: c.requests_sha256, note: 'SHA-256 of the REQUEST digests, each followed by a line feed' } };
  if (c.first_request !== undefined) {
    const r2 = await ctx.run('request', q, '0', '1'), o2 = outcome(r2), want = Buffer.from(c.first_request, 'utf8');
    if (o2 !== 'ok') return { got: `request: ${o2}`, want: 'the request of the first item, turned' };
    if (!r2.out.equals(want)) { ctx.write('request-wanted.txt', want); ctx.write('request-got.txt', r2.out); return { got: { request_sha256: sha(r2.out) }, want: { request_sha256: sha(want), note: 'both are in the folder of the case' } }; }
  }
  return null;
}
async function questionFile(ctx, c) {
  const q = ctx.write('question.json', bytesOf(c, 'text') ?? Buffer.from(c.base64, 'base64')), r = await ctx.run('question', q), o = outcome(r);
  if (c.refused) return o === 'refused' ? null : { got: o === 'ok' ? { fingerprint: line(r, 'FINGERPRINT') } : o, want: 'REFUSED' };
  return o === 'ok' && line(r, 'FINGERPRINT') === c.fingerprint ? null : { got: o === 'ok' ? { fingerprint: line(r, 'FINGERPRINT') } : o, want: { fingerprint: c.fingerprint } };
}
// The answers of a case as ANSWERSFILE: judge by judge, item by item, as listed and turned
function answersFile(c, judges, items, base, requests) {
  const out = [];
  judges.forEach((j, n) => (c.answers[n] ?? []).forEach(([content, finish_reason], k) => out.push({ judge: j.name, item: items[k >> 1], turn: k % 2,
    answer: { ...base, content, finish_reason, ...(finish_reason === 'length' ? { tokens: Array(c.tokens ?? 512).fill(1) } : {}), request_sha256: requests?.[k] ?? '0'.repeat(64) } })));
  return out;
}
async function record(ctx, c, all, base, requests) {
  const judges = all.slice(0, c.judges), items = Array.isArray(c.question?.items) ? c.question.items.map((i) => i?.id) : [];
  const answers = answersFile(c, judges, items, base, requests);       // every judge is sent the same requests
  const q = ctx.write('question.json', JSON.stringify(c.question)), jf = ctx.write('judges.json', JSON.stringify(judges)), af = ctx.write('answers.json', JSON.stringify(answers));
  const r = await ctx.run('record', q, jf, af, ctx.path('record.json')), o = outcome(r);
  if (c.refused) return o === 'refused' ? null : { got: o === 'ok' ? 'made a record' : o, want: 'REFUSED' };
  if (o !== 'ok') return { got: o, want: { record_sha256: c.record_sha256 } };
  if (!existsSync(ctx.path('record.json'))) return { got: 'no record file was written', want: { record_sha256: c.record_sha256 } };
  const file = readFileSync(ctx.path('record.json')), got = { record_sha256: sha(file), printed: line(r, 'RECORD') };
  try { got.decisions = JSON.parse(file.toString('utf8')).decisions.map((d) => [d.item, d.decision, ...Object.values(d.count), d.no_vote]); } catch { got.decisions = null; }
  return got.record_sha256 === c.record_sha256 && got.printed === got.record_sha256 && JSON.stringify(got.decisions) === JSON.stringify(c.decisions) ? null : { got, want: { record_sha256: c.record_sha256, printed: c.record_sha256, decisions: c.decisions } };
}
async function recordFile(ctx, c) {
  const f = ctx.write('record.json', bytesOf(c, 'text') ?? Buffer.from(c.base64, 'base64')), r = await ctx.run('check-record', f), o = outcome(r);
  if (!c.counted) return o === 'refused' ? null : { got: o === 'ok' ? 'counted' : o, want: 'REFUSED' };
  return o === 'ok' && line(r, 'COUNTED') === c.sha256 ? null : { got: o === 'ok' ? { counted: line(r, 'COUNTED') } : o, want: { counted: c.sha256 } };
}
async function clauseCase(ctx, c, base, requests) {
  const e = c.expected, got = {}, want = {};
  for (const k of ['stage', 'clause_sha256', 'statements_sha256', 'question_sha256', 'record_sha256', 'ruling_sha256', 'decision', 'check_word']) if (e[k] !== undefined) want[k] = e[k];
  const fail = (step, o) => ({ got: { ...got, [step]: o }, want });
  const cf = ctx.write('clause.json', bytesOf(c, 'clause'));
  const r1 = await ctx.run('clause', cf), o1 = outcome(r1);
  if (o1 === 'refused') got.stage = 'clause'; else if (o1 !== 'ok') return fail('clause', o1);
  else {
    got.clause_sha256 = line(r1, 'CLAUSE');
    const sf = ctx.write('statements.json', bytesOf(c, 'statements'));
    const r2 = await ctx.run('statements', cf, sf, ctx.path('question.json')), o2 = outcome(r2);
    if (o2 === 'refused') got.stage = 'statements'; else if (o2 !== 'ok') return fail('statements', o2);
    else {
      got.statements_sha256 = line(r2, 'STATEMENTS'); got.question_sha256 = line(r2, 'QUESTION');
      let raw;
      if (c.record !== undefined) raw = Buffer.from(c.record, 'utf8');
      else {
        let judges = []; try { judges = JSON.parse(bytesOf(c, 'clause').toString('utf8')).judges; } catch { /* a clause that the program should not have read */ }
        const answers = answersFile(c, Array.isArray(judges) ? judges : [], ['Q01', 'Q02'], base, requests);
        const r3 = await ctx.run('record', ctx.path('question.json'), ctx.write('judges.json', JSON.stringify(judges)), ctx.write('answers.json', JSON.stringify(answers)), ctx.path('record.json')), o3 = outcome(r3);
        if (o3 !== 'ok') return fail('record', o3 === 'refused' ? 'refused to make the record of the case' : o3);
        raw = readFileSync(ctx.path('record.json'));
      }
      got.record_sha256 = sha(raw);
      const rf = ctx.write('record-given.json', raw), r4 = await ctx.run('ruling', cf, ctx.path('statements.json'), rf, ctx.path('ruling.json')), o4 = outcome(r4);
      if (o4 === 'refused') got.stage = 'record'; else if (o4 !== 'ok') return fail('ruling', o4);
      else {
        const file = readFileSync(ctx.path('ruling.json')); got.ruling_sha256 = sha(file);
        if (line(r4, 'RULING') !== got.ruling_sha256) got.printed = line(r4, 'RULING');
        try { got.decision = JSON.parse(file.toString('utf8')).decision; } catch { got.decision = 'not JSON'; }
        if (c.check === undefined) got.stage = 'done';
        else { const other = c.check === 'same' ? file : Buffer.from(c.check, 'utf8'); got.stage = 'check'; got.check_word = other.equals(file) ? 'RULING_FOLLOWS' : 'RULING_DIFFERS'; }
      }
    }
  }
  const differs = Object.keys(want).some((k) => JSON.stringify(got[k]) !== JSON.stringify(want[k])) || got.printed !== undefined;
  return differs ? { got, want } : null;
}

// ---- what was run, without where it lies: a file by its SHA-256, a folder by the SHA-256 of what is in it
function onPath(p) { for (const d of (process.env.PATH ?? '').split(delimiter)) { const f = join(d, p); try { if (statSync(f).isFile()) return f; } catch { /* not here */ } } return null; }
function folder(d) {
  const lines = [], walk = (x) => { for (const n of readdirSync(x).sort()) { if (n === '.git') continue; const f = join(x, n), s = statSync(f); if (s.isDirectory()) walk(f); else if (s.isFile()) lines.push(`${relative(d, f).split('\\').join('/')}\0${sha(readFileSync(f))}\n`); } };
  walk(d); return { folder: sha(lines.join('')), files: lines.length };
}
export function identity(program) {
  return program.map((a, i) => {
    let f = existsSync(a) ? a : i === 0 && !a.includes('/') && !isAbsolute(a) ? onPath(a) : null;
    if (f) { const s = statSync(f); if (s.isDirectory()) return folder(f); if (s.isFile()) return { file: sha(readFileSync(f)) }; }
    return { text: a };
  });
}

export async function main(argv, say = (l) => process.stdout.write(l + '\n')) {
  const a = [...argv], o = { only: null, report: null, timeout: 20, jobs: Math.max(1, Math.min(8, cpus().length)), first: false, keep: false };
  while (a.length && a[0].startsWith('--')) {
    const k = a.shift();
    if (k === '--only') { o.only = a.shift(); if (!['council', 'clause'].includes(o.only)) throw new Error('--only takes council or clause'); }
    else if (k === '--report') { o.report = a.shift(); if (!o.report) throw new Error('--report needs a file'); }
    else if (k === '--timeout') { o.timeout = Number(a.shift()); if (!(o.timeout > 0)) throw new Error('--timeout needs a number of seconds'); }
    else if (k === '--jobs') { o.jobs = Number(a.shift()); if (!Number.isInteger(o.jobs) || o.jobs < 1) throw new Error('--jobs needs a whole number'); }
    else if (k === '--first') o.first = true;
    else if (k === '--keep') o.keep = true;
    else if (k === '--') break;
    else throw new Error(`${k} is not an option. ${USAGE}`);
  }
  if (!a.length) throw new Error(USAGE);
  const program = [a[0].includes('/') || a[0].includes('\\') ? resolve(a[0]) : a[0], ...a.slice(1)], { list, vectors } = cases(o.only);
  const root = mkdtempSync(join(tmpdir(), 'yoriai conform-')), results = new Array(list.length); let next = 0, stopped = false;
  const one = async (n) => {
    const dir = join(root, `case ${String(n + 1).padStart(3, '0')}`); mkdirSync(dir);
    const deadline = Date.now() + o.timeout * 1000, ctx = { path: (f) => join(dir, f), write: (f, b) => { writeFileSync(join(dir, f), b); return join(dir, f); }, run: (...args) => run(program, args, deadline) };
    let bad; try { bad = await list[n].run(ctx); } catch (e) { bad = { got: `conform could not go on: ${e.message}`, want: 'the case' }; }
    results[n] = { ...list[n], bad, dir };
    if (!bad && !o.keep) rmSync(dir, { recursive: true, force: true });
    if (bad && o.first) stopped = true;
  };
  await Promise.all(Array.from({ length: o.jobs }, async () => { while (!stopped && next < list.length) await one(next++); }));
  const done = results.filter(Boolean), failed = done.filter((r) => r.bad), passed = done.length - failed.length, files = o.only === 'council' ? 'council-v1 conform-v1 (council only)' : o.only === 'clause' ? 'clause-v1 conform-v1 (clause only)' : 'council-v1 clause-v1 conform-v1';
  for (const r of failed) say(`NOT ${r.set}: ${r.name}\n  input  ${r.dir}\n  got    ${JSON.stringify(r.bad.got)}\n  wanted ${JSON.stringify(r.bad.want)}`);
  if (o.report) {
    const report = { format: 'yoriai-conform-report-v1', result: failed.length || stopped ? 'CONFORMS_NOT' : 'CONFORMS', passed, total: list.length, only: o.only, timeout_seconds: o.timeout, vectors, program: identity(program), not_passed: failed.map((r) => `${r.set}: ${r.name}`) };
    const file = JSON.stringify(report, null, 1) + '\n'; writeFileSync(o.report, file); say(`REPORT ${sha(file)} ${o.report}`);
  }
  if (!failed.length && !stopped && !o.keep) rmSync(root, { recursive: true, force: true });
  else if (failed.length) say(`the inputs of the cases that did not pass are in ${root}`);
  if (failed.length || stopped) { say(`CONFORMS_NOT ${passed} of ${list.length}${stopped ? ` (stopped at the first case that did not pass, after ${done.length})` : ''} ${files}`); return 1; }
  say(`CONFORMS ${passed} of ${list.length} ${files}`); return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('STOP: ' + e.message); process.exit(2); });
}
