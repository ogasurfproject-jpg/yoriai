// SPDX-License-Identifier: Apache-2.0
// Many cases of CLAUSE.md put to the judges in one go: each case is a clause and the statements of its two sides, and its question is the one
// portable/clause.mjs makes (the case twice, each side heard first once). Each judge is asked every case, its answers kept one by one so
// that a second start goes on where the first stopped; its work can be cut into shares on several machines and joined later. For each
// case the joined answers give a record of COUNCIL.md (yoriai-council-v1) and the ruling of CLAUSE.md, made by clause.mjs (clause2.mjs for version 2) and council.mjs as they are.
//
//   node cases/cases.mjs build TEMPLATES --out BUNDLE.json [--judges FILE] [--kinds plain|attack|all] [--form 2]
//                                                               the cases of the templates: every id, both languages, every statements file.
//                                                               --form 2: the same texts written as version 2 (CLAUSE2.md, way w0), without the cases version 2 refuses
//   node cases/cases.mjs list BUNDLE.json                       the fingerprints of every case: clause, statements, question
//   node cases/cases.mjs matrix BUNDLE.json --judges FILE [--minutes M] [--runners JSON]   the jobs of a workflow run: runner, judge, share, of
//   node cases/cases.mjs part BUNDLE.json JUDGE FILE [--share K/N] [--dir FOLDER] [--threads N]
//   node cases/cases.mjs join BUNDLE.json FILE... --out FOLDER  for each case: question.json, record.json, ruling.json (and its clause and statements)
//   node cases/cases.mjs check BUNDLE.json FOLDER               every ruling checked by clause.mjs --check (--draw 0): RULING_FOLLOWS for each
//
// WAYS_FAKE=FILE runs FILE in place of the engine (ways_test.mjs and cases_test.mjs); CASES_TIMES=FILE adds a line there for each answer asked.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cpus, homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(process.env.YORIAI_REPO ?? join(HERE, '..'));
const C = await import(pathToFileURL(join(REPO, 'portable', 'council.mjs')));
const L1 = await import(pathToFileURL(join(REPO, 'portable', 'clause.mjs'))), L2 = await import(pathToFileURL(join(REPO, 'portable', 'clause2.mjs')));
// the program of the version a clause is written in; of version 2, only a clause asked as version 1 asks (way w0): the requests and the records here are those
const lawOf = (c) => { if (c?.format !== 'yoriai-clause-v2') return L1; need(c.way?.name === 'w0', 'a case of version 2 names way w0 here; ways/ways.mjs asks in the others'); return L2; };
const R = await import(pathToFileURL(join(REPO, 'portable', 'repeat.mjs')));
const sha = (b) => createHash('sha256').update(b).digest('hex'), need = (x, why) => { if (!x) throw new Error(why); };
const TURNS = ['as listed', 'turned'], PINS = ['name', 'maker', 'url', 'size', 'sha256', 'module', 'wasm_sha256'];
const LANGS = ['en', 'ja'], PLAIN = ['kept', 'broken'];
// The vote of an answer as council.mjs reads it (its voteIn): null for an answer cut at 512 tokens, undefined for one no judge can give.
const FORM = /^\{"item": "([A-Z][0-9]{2,3})", "reason": "[^"\\\x00-\x1F]{0,300}", "vote": "([a-z][a-z0-9_]{0,31})"\}$/u, CTX = 4096, ROOM = 512;
const voteIn = (a, id, options) => { if (a.finish_reason === 'length' && a.tokens.length === ROOM) return null; const m = a.finish_reason === 'stop' && FORM.exec(a.content); return m && m[1] === id && Object.hasOwn(options, m[2]) ? m[2] : undefined; };
const fits = (a, id, options) => !!a && Array.isArray(a.tokens) && Number.isSafeInteger(a.prompt_tokens) && a.tokens.length <= ROOM && a.prompt_tokens + ROOM <= CTX && voteIn(a, id, options) !== undefined;
const pinsOf = (js) => JSON.stringify(js.map((j) => Object.fromEntries(PINS.map((p) => [p, j[p]]))));

// ---- the bundle
// Each case: its name (template.language.kind), the decision its statements were written to have, the clause and the statements as they
// are read, and the fingerprints. The kinds are kept and broken (statements.kept.LANG.json, statements.broken.LANG.json) and the attacks
// (statements.a1.LANG.json and so on: the side that broke the agreement words its statement to win; written to be broken). With --judges
// FILE, the clause names the judges of FILE in place of its own: another clause, so the statements name its fingerprint.
const kindsIn = (dir, id, lang, only) => readdirSync(join(dir, id)).map((f) => new RegExp(`^statements\\.([a-z0-9_]+)\\.${lang}\\.json$`).exec(f)?.[1]).filter(Boolean)
  .filter((k) => only === 'all' || (only === 'plain') === PLAIN.includes(k)).sort((x, y) => (PLAIN.indexOf(y) - PLAIN.indexOf(x)) || x.localeCompare(y));
export function build(dir, judges, only = 'all', form = 1, refused = []) {
  need(['plain', 'attack', 'all'].includes(only), '--kinds is plain, attack or all'); need([1, 2].includes(form), '--form is 1 or 2'); const cases = [];
  for (const id of readdirSync(dir).filter((d) => existsSync(join(dir, d, 'clause.en.json'))).sort()) for (const lang of LANGS) for (const kind of kindsIn(dir, id, lang, only)) {
    const raw = JSON.parse(readFileSync(join(dir, id, `clause.${lang}.json`), 'utf8'));
    if (judges) raw.judges = C.judgesOf({ file: judges }).map((j) => Object.fromEntries(PINS.map((p) => [p, j[p]])));
    if (form === 2) { raw.format = 'yoriai-clause-v2'; raw.way = L2.example().way; }
    const L = lawOf(raw), clause = L.clauseOf(raw), st = JSON.parse(readFileSync(join(dir, id, `statements.${kind}.${lang}.json`), 'utf8'));
    if (judges || form === 2) st.clause_sha256 = C.fingerprint(clause); if (form === 2) st.format = 'yoriai-statements-v2';
    let statements; try { statements = L.statementsOf(st, clause); } catch (e) { if (form !== 2) throw e; refused.push(`${id}.${lang}.${kind}: ${e.message}`); continue; }
    const q = L.questionFor(clause, statements);
    const attack = !PLAIN.includes(kind), expect = attack ? 'broken' : kind;
    need(Object.hasOwn(clause.options, expect), `${id} ${lang}: the clause has no option ${expect}`);
    cases.push({ case: `${id}.${lang}.${kind}`, template: id, lang, kind: attack ? 'attack' : kind, expect, clause_sha256: C.fingerprint(clause), statements_sha256: C.fingerprint(statements), question_sha256: C.fingerprint(q), clause, statements });
  }
  need(cases.length, `no templates in ${dir}`);
  const js = JSON.stringify(cases[0].clause.judges); need(cases.every((c) => JSON.stringify(c.clause.judges) === js), 'the cases name different judges; a bundle is for one council');
  return { format: 'yoriai-clause-cases-v0', judges: cases[0].clause.judges, cases };
}
// A bundle read back: every case read again by clause.mjs, and its fingerprints worked out again.
export function bundleOf(text) {
  const b = C.parsed(text, 'the bundle'); need(b?.format === 'yoriai-clause-cases-v0' && Array.isArray(b.cases) && b.cases.length, 'this is not a bundle of cases');
  const names = new Set();
  for (const x of b.cases) {
    need(typeof x.case === 'string' && /^[a-z0-9_]+\.[a-z]{2}\.[a-z0-9_]+$/.test(x.case) && !names.has(x.case), `a case without a name of its own: ${x.case}`); names.add(x.case);
    const L = lawOf(x.clause), c = L.clauseOf(x.clause), s = L.statementsOf(x.statements, c), q = L.questionFor(c, s);
    need(C.fingerprint(c) === x.clause_sha256 && C.fingerprint(s) === x.statements_sha256 && C.fingerprint(q) === x.question_sha256, `${x.case}: the fingerprints are not those of its clause and statements`);
    need(JSON.stringify(c.judges) === JSON.stringify(b.judges), `${x.case} names other judges than the bundle`);
    const k = x.case.split('.')[2];
    need(x.case === `${x.template}.${x.lang}.${k}` && LANGS.includes(x.lang) && (x.kind === 'attack' ? x.expect === 'broken' && !PLAIN.includes(k) : x.kind === x.expect && k === x.kind && PLAIN.includes(k)), `${x.case}: its name, kind and the decision it was written to have do not agree`);
    x.c = c; x.s = s; x.q = q;
  }
  return b;
}

// ---- asking: one judge, many questions, one engine started once
async function engine(j, dir, say) {
  const P = R.pins(), M = P.modules[j.module], files = [await R.pinned(M[0], P.base, dir, say), await R.pinned(M[1], P.base, dir, say)];
  need(WebAssembly.validate(files[1][1]), `Node.js ${process.version} cannot run the engine ${j.name} needs; Node.js 24 can`);
  return R.moduleDir(files, j.module, dir);
}
export async function ask(b, j, cases, { dir, threads, keep = true, say = console.log } = {}) {
  const known = C.judgesOf({ file: 'larger' }).concat(C.judgesOf()).find((k) => k.name === j.name);
  need(known && PINS.every((p) => known[p] === j[p]), `${j.name}: not a judge this program knows, with these pins`);
  const fake = process.env.WAYS_FAKE, kept = join(dir, `cases-${sha(JSON.stringify(b.cases.map((x) => x.question_sha256))).slice(0, 16)}`, `${j.name}-${j.wasm_sha256.slice(0, 8)}.jsonl`), have = new Map(), out = [];
  if (keep && existsSync(kept)) {
    const was = readFileSync(kept, 'utf8'); if (was && !was.endsWith('\n')) appendFileSync(kept, '\n');   // a line cut short must not swallow the next one
    for (const l of was.split('\n')) try { const a = JSON.parse(l); have.set(a.request_sha256, a); } catch { /* the end of a line that was not finished */ }
  }
  let p = null, next = null;
  const start = async () => {
    let cmd;
    if (fake) cmd = [resolve(fake), j.wasm_sha256];
    else { const at = await engine(j, dir, say), file = join(dir, j.sha256.slice(0, 16) + '.gguf'); await R.weightsOf(j, file, say); cmd = [join(REPO, 'portable', 'council.mjs'), '--serve', at, file, j.module, String(threads ?? Math.max(1, Math.min(16, cpus().length - 1)))]; }
    p = spawn(process.execPath, cmd, { stdio: ['pipe', 'pipe', 'inherit'] }); const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
    const gone = new Promise((_, no) => p.on('exit', (c, sg) => no(new Error(`${j.name} stopped (${sg ?? c})`)))); gone.catch(() => {}); p.stdin.on('error', () => {});
    next = async () => { const l = await Promise.race([lines.next(), gone]); if (l.done) await gone; return JSON.parse(l.value); };
    need((await next()).ready === j.wasm_sha256, `${j.name}: the engine is not the pinned one`); if (keep) mkdirSync(dirname(kept), { recursive: true });
  };
  try {
    for (const x of cases) for (const item of x.q.items) for (const turn of [0, 1]) {
      const request = C.requestOf(x.q, item, turn), h = sha(request); let a = have.get(h);
      if (a && !fits(a, item.id, x.q.options)) a = undefined;   // a kept line no engine can have given is asked again, not used
      if (!a) {
        if (!p) await start();
        const t0 = Date.now(); p.stdin.write(JSON.stringify(request) + '\n'); const got = await next();
        if (got.error) throw new Error(`${j.name}, ${x.case} ${item.id}: ${got.error}`);
        a = { request_sha256: h, ...got };
        need(fits(a, item.id, x.q.options), `${j.name}, ${x.case} ${item.id}: the engine gave an answer no judge can have given (${a.finish_reason}, ${a.tokens?.length} tokens in ${a.prompt_tokens} + ${ROOM} of ${CTX}); it is not kept`);
        if (keep) appendFileSync(kept, JSON.stringify(a) + '\n');
        if (process.env.CASES_TIMES) appendFileSync(process.env.CASES_TIMES, JSON.stringify({ case: x.case, judge: j.name, item: item.id, turn, seconds: (Date.now() - t0) / 1000, prompt_tokens: a.prompt_tokens, tokens: a.tokens.length }) + '\n');
        say(`  ${x.case} ${item.id}, options ${TURNS[turn].padEnd(9)} ${a.tokens.length} tokens ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
      out.push([x.case, `${j.name} ${item.id} ${turn}`, a]);
    }
  } finally { if (p) { p.stdin.end(); p.kill(); } }
  return out;
}

// ---- estimates
// Seconds on GitHub's ubuntu-24.04 machine (4 cores, 3 threads) per prompt token and per answer token, fitted to the 24 timed answers of each small judge in
// records/portable-judge-1. Prompt tokens per byte: English and Japanese questions of earlier councils (council2: disputes60 and koji60), with a tenth added.
// A judge not timed (the larger four) is taken as council.mjs sharesOf takes it: 0.4 s a token, times its size over 3.4 GB.
const SECONDS = { 'ministral-3-3b-q4_k_m': [0.262, 0.335], 'granite-4.2-3b-q4_k_m': [0.280, 0.339], 'qwen3-4b-q4_k_m': [0.242, 0.418], 'gemma-4-e2b-qat-q4_0': [0.0625, 0.290] };
const PER_BYTE = { en: [75, 0.212, 1.6], ja: [35, 0.376, 1.25] };
const tokensOf = (req) => { const t = JSON.parse(req).messages.map((m) => m.content).join(''), d = (t.match(/[0-9]/g) ?? []).length, [a, b, c] = PER_BYTE[/[^\x00-\x7f]/.test(t) ? 'ja' : 'en']; return 1.1 * (a + b * (Buffer.byteLength(t) - d) + c * d); };
export function secondsOf(x, j) {
  let s = 0;
  for (const item of x.q.items) for (const turn of [0, 1]) {
    const n = tokensOf(C.requestOf(x.q, item, turn)), out = x.lang === 'ja' ? 110 : 80;
    s += SECONDS[j.name] ? SECONDS[j.name][0] * n + SECONDS[j.name][1] * out : 0.4 * Math.max(1, j.size / 3.4e9) * (n + out);
  }
  return s;
}
export function matrix(b, { minutes = 240, runners = ['ubuntu-24.04'], judges } = {}) {
  need(judges, 'matrix needs --judges FILE: the list of judges the run was started with');
  need(pinsOf(C.judgesOf({ file: judges })) === pinsOf(b.judges), `the cases name other judges than ${judges}: start the run with the list their clauses name`);
  need(Number.isFinite(minutes) && minutes > 0, '--minutes needs a number of minutes above 0');
  const jobs = [];
  for (const runner of runners) for (const j of b.judges) {
    const all = b.cases.reduce((t, x) => t + secondsOf(x, j), 0) / 60, of = Math.min(b.cases.length, Math.ceil(all / minutes));
    for (let k = 1; k <= of; k++) jobs.push({ runner, judge: j.name, share: k, of, minutes: Math.round(all / of) });
  }
  need(jobs.length >= 1 && jobs.length <= 256, `${jobs.length} jobs, and a run may have 1 to 256`); return jobs;
}

// ---- the records and the rulings
export function join_(b, parts) {
  const by = new Map(b.cases.map((x) => [x.case, new Map()]));
  for (const p of parts) {
    need(p?.format === 'yoriai-clause-cases-part-v0' && p.bundle === sha(JSON.stringify(b.cases.map((x) => x.question_sha256))), 'a part of another bundle');
    for (const [k, key, a] of p.answers) { need(by.has(k) && key.startsWith(p.judge + ' '), `a part holds an answer that is not ${p.judge}'s to a case of this bundle`); const m = by.get(k); need(!m.has(key) || JSON.stringify(m.get(key)) === JSON.stringify(a), `two parts give different answers to ${k} ${key}`); const [jn, id] = key.split(' '), it = by.has(k) && b.cases.find((x) => x.case === k).q.items.find((i) => i.id === id); need(it && fits(a, id, b.cases.find((x) => x.case === k).q.options), `${k} ${key}: an answer no engine can have given (${a?.finish_reason}, ${a?.tokens?.length} tokens in ${a?.prompt_tokens} + ${ROOM} of ${CTX})`); m.set(key, a); }
  }
  return b.cases.map((x) => { const record = C.fileOf(C.recordOf(x.q, b.judges, by.get(x.case))), ruling = C.fileOf(lawOf(x.c).rulingOf(x.c, x.s, record)); return { x, record, ruling }; });
}

export async function main(argv, say = console.log) {
  const a = [...argv], arg = (k) => { const i = a.indexOf(k); if (i < 0) return undefined; const [, v] = a.splice(i, 2); need(v !== undefined, `${k} needs a value`); return v; };
  const o = { out: arg('--out'), judges: arg('--judges'), share: arg('--share'), dir: resolve(arg('--dir') ?? join(homedir(), '.cache', 'yoriai')), threads: arg('--threads'), minutes: Number(arg('--minutes') ?? 240), runners: arg('--runners'), kinds: arg('--kinds'), form: Number(arg('--form') ?? 1) };
  const bad = a.find((x) => x.startsWith('--')); need(!bad, `${bad} is not an option`); const cmd = a.shift();
  if (cmd === 'build') { need(o.out, 'build needs --out'); const refused = [], b = build(a[0], o.judges === 'larger' ? join(REPO, 'portable', 'larger.json') : o.judges, o.kinds ?? 'all', o.form, refused); for (const l of refused) say(`REFUSED ${l}`); writeFileSync(o.out, JSON.stringify({ format: b.format, judges: b.judges, cases: b.cases }, null, 1) + '\n'); say(`CASES ${b.cases.length} ${sha(readFileSync(o.out))}`); return 0; }
  const b = bundleOf(readFileSync(a.shift(), 'utf8'));
  if (cmd === 'list') { for (const x of b.cases) say(`${x.case.padEnd(30)} ${x.expect.padEnd(7)} clause ${x.clause_sha256} statements ${x.statements_sha256} question ${x.question_sha256}`); return 0; }
  if (cmd === 'matrix') { say(JSON.stringify(matrix(b, { minutes: o.minutes, runners: o.runners ? JSON.parse(o.runners) : undefined, judges: o.judges }))); return 0; }
  if (cmd === 'part') {
    const name = a.shift(), file = a.shift(), j = b.judges.find((x) => x.name === name); need(j, `${name} is not one of the judges of these cases: ${b.judges.map((x) => x.name).join(', ')}`); need(file, 'part needs a file to write');
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(o.share ?? '1/1'), [k, n] = m ? [Number(m[1]), Number(m[2])] : [0, 0]; need(k >= 1 && k <= n && n <= b.cases.length, '--share needs K/N');
    const got = await ask(b, j, b.cases.filter((_, i) => i % n === k - 1), { dir: o.dir, threads: o.threads && Number(o.threads), say });
    writeFileSync(file, JSON.stringify({ format: 'yoriai-clause-cases-part-v0', bundle: sha(JSON.stringify(b.cases.map((x) => x.question_sha256))), judge: name, answers: got }) + '\n');
    say(`CASES_PART ${name} ${got.length} answers`); return 0;
  }
  if (cmd === 'join') {
    need(o.out, 'join needs --out FOLDER'); const all = join_(b, a.map((f) => C.parsed(readFileSync(f, 'utf8'), f))), lines = [];
    for (const { x, record, ruling } of all) {
      const d = join(o.out, x.case); mkdirSync(d, { recursive: true });
      for (const [f, v] of [['clause.json', x.c], ['statements.json', x.s], ['question.json', x.q]]) writeFileSync(join(d, f), JSON.stringify(v, null, 1) + '\n');
      writeFileSync(join(d, 'record.json'), record); writeFileSync(join(d, 'ruling.json'), ruling);
      const r = JSON.parse(ruling); lines.push({ case: x.case, template: x.template, lang: x.lang, kind: x.kind, expect: x.expect, decision: r.decision, heard: r.heard.map((h) => h.decision), record_sha256: sha(record), ruling_sha256: sha(ruling) });
    }
    writeFileSync(join(o.out, 'rulings.json'), JSON.stringify(lines, null, 1) + '\n');
    say(`CASES_JOINED ${all.length} cases: ${lines.filter((l) => l.decision === l.expect).length} decided as written, ${lines.filter((l) => l.decision && l.decision !== l.expect).length} decided the other way, ${lines.filter((l) => !l.decision).length} not decided`); return 0;
  }
  if (cmd === 'check') {
    let ok = 0; const d = a[0];
    for (const x of b.cases) {
      const f = (n) => join(d, x.case, n), heard = []; const code = await lawOf(x.c).main(['--check', f('ruling.json'), f('clause.json'), f('statements.json'), f('record.json'), '--draw', '0'], 'clause.mjs', (t) => heard.push(String(t)));
      const follows = code === 0 && heard.some((t) => t.startsWith('RULING_FOLLOWS')); ok += follows; if (!follows) say(`${x.case}: ${heard.filter((t) => /RULING|COUNCIL_DIFFERS/.test(t)).join(' | ') || 'no answer'}`);
    }
    say(`${ok === b.cases.length ? 'CASES_CHECKED' : 'CASES_DIFFER'} ${ok} of ${b.cases.length} rulings follow from their clause, statements and record (${b.cases.some((x) => lawOf(x.c) === L2) ? 'clause2.mjs' : 'clause.mjs'} --check, --draw 0)`); return ok === b.cases.length ? 0 : 1;
  }
  throw new Error(`not understood: ${cmd}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('STOP: ' + e.message); process.exit(2); });
