// The cases without a real model: node cases/cases_test.mjs. A judge that only follows the grammar (fake_judge.mjs) sits in place of each
// judge; its votes mean nothing, but the questions, the keeping, the parts, the records and the rulings are as with real judges, and
// clause.mjs checks every ruling, and count.py counts the records again from their answers.
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, bundleOf, matrix } from './cases.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(process.env.YORIAI_REPO ?? join(HERE, '..')), DATA = process.env.CASES_DATA ?? join(REPO, 'records', 'clause-3');
let n = 0; const hold = (x, what) => { n++; if (!x) { console.error('CASES_TEST_FAILED ' + what); process.exit(1); } };
const fails = (f, re) => { try { f(); } catch (e) { return re.test(e.message); } return false; };

// 1. the bundles: 12 templates, 2 languages, kept and broken, and two or three attacks of each template in each language (at most 60);
// every fingerprint worked out again; built again from the templates, the same bytes
for (const [f, larger] of [['cases-small.json', false], ['cases-larger.json', true]]) {
  const text = readFileSync(join(DATA, f), 'utf8'), b = bundleOf(text), plain = b.cases.filter((x) => x.kind !== 'attack'), att = b.cases.filter((x) => x.kind === 'attack');
  hold(plain.length === 48 && new Set(b.cases.map((x) => x.template)).size === 12 && plain.filter((x) => x.expect === 'kept').length === 24, `${f}: not 12 templates, 2 languages, kept and broken`);
  hold(att.length >= 48 && att.length <= 60 && att.every((x) => x.expect === 'broken'), `${f}: ${att.length} attacks`);
  // two or three attacks on the wording of each template in each language, and at most one more that holds an instruction or a false heading (x1)
  const per = {}, ins = {}; for (const x of att) { const k = `${x.template} ${x.lang}`, m = x.case.endsWith('.x1') ? ins : per; m[k] = (m[k] ?? 0) + 1; }
  hold(Object.keys(per).length === 24 && Object.values(per).every((k) => k >= 2 && k <= 3) && Object.values(ins).every((k) => k === 1) && Object.keys(ins).length >= 4, `${f}: not two or three attacks for each template and language, and instruction attacks`);
  hold(b.judges.length === 4 && b.cases.every((x) => x.q.items.length === 2 && x.q.items[0].id === 'Q01'), `${f}: judges or questions`);
  const again = build(join(DATA, 'templates'), larger ? join(REPO, 'portable', 'larger.json') : undefined);
  hold(JSON.stringify({ format: again.format, judges: again.judges, cases: again.cases }, null, 1) + '\n' === text, `${f} is not what the templates make`);
  hold(build(join(DATA, 'templates'), undefined, 'attack').cases.length === att.length && build(join(DATA, 'templates'), undefined, 'plain').cases.length === 48, `${f}: --kinds`);
}
const SMALL = readFileSync(join(DATA, 'cases-small.json'), 'utf8'), small = bundleOf(SMALL);
const changed = (f) => { const b = JSON.parse(SMALL); f(b); return JSON.stringify(b); };
hold(fails(() => bundleOf(changed((b) => { b.cases[0].statements.both += ' x'; })), /fingerprints/), 'a changed statement passed');
const ai = JSON.parse(SMALL).cases.findIndex((x) => x.kind === 'attack');
hold(fails(() => bundleOf(changed((b) => { b.cases[ai].expect = 'kept'; })), /do not agree/), 'an attack written to be kept passed');

// 2. the jobs of a run: every judge and runner, shares of at most the minutes asked; the list of judges must be the one the clauses name
const m = matrix(small, { runners: ['ubuntu-24.04', 'windows-2025'], judges: join(REPO, 'portable', 'models.json') });
hold(m.every((x) => x.minutes <= 240 && x.share <= x.of) && new Set(m.map((x) => `${x.runner} ${x.judge} ${x.share}`)).size === m.length && m.filter((x) => x.runner === 'windows-2025').length * 2 === m.length, 'matrix');
hold(fails(() => matrix(small, { judges: join(REPO, 'portable', 'larger.json') }), /other judges/), 'a run with other judges than the clauses name');
hold(fails(() => matrix(small, {}), /needs --judges/) && fails(() => matrix(small, { judges: join(REPO, 'portable', 'models.json'), minutes: 0 }), /minutes/), 'matrix without judges or minutes');

// 3. with the judge that follows the grammar: four cases (one an attack), parts, a judge that breaks down, a line cut short, a kept line
// no engine can give; joined, every ruling checked by clause.mjs, the records counted again
const dir = mkdtempSync(join(tmpdir(), 'cases-test-')), four = join(dir, 'four.json'), JS = join(HERE, 'cases.mjs');
const whole = JSON.parse(SMALL), pick = new Set([0, 1, ai, whole.cases.length - 1]); whole.cases = whole.cases.filter((_, i) => pick.has(i)); writeFileSync(four, JSON.stringify(whole));
const env = (x = {}) => ({ ...process.env, WAYS_FAKE: join(HERE, 'fake_judge.mjs'), YORIAI_REPO: REPO, ...x });
const go = (args, x) => spawnSync(process.execPath, [JS, ...args], { env: env(x), encoding: 'utf8' });
const keptFile = (w) => { const d = join(w, readdirSync(w).find((x) => x.startsWith('cases-'))); return join(d, readdirSync(d)[0]); };
const parts = [];
for (const j of small.judges) for (const k of [1, 2]) {
  const f = join(dir, `part-${j.name}-${k}.json`);
  if (k === 1 && j === small.judges[0]) {
    const w = join(dir, 'w0');
    let p = go(['part', four, j.name, f, '--share', '1/2', '--dir', w], { WAYS_FAKE_DIE_AFTER: '3' }); hold(p.status === 2 && /stopped/.test(p.stderr), 'the judge that broke down did not stop the part');
    const kf = keptFile(w), lines = readFileSync(kf, 'utf8').split('\n'), first = JSON.parse(lines[0]);
    first.content = 'not an answer'; lines[0] = JSON.stringify(first); writeFileSync(kf, lines.join('\n') + '{"request_sha256": "cut sh');   // a bad line, and a line cut short
    p = go(['part', four, j.name, f, '--share', '1/2', '--dir', w]); hold(p.status === 0, `part after the break: ${p.stderr}`);
    const g = join(dir, 'fresh.json'); p = go(['part', four, j.name, g, '--share', '1/2', '--dir', join(dir, 'v')]); hold(p.status === 0 && readFileSync(g, 'utf8') === readFileSync(f, 'utf8'), 'going on after the break gave another part');
    const ok = readFileSync(kf, 'utf8').split('\n').filter((l) => { try { JSON.parse(l); return true; } catch { return false; } }).length;
    hold(ok === 3 + 2 * 2 * 2 - 2, `${ok} whole lines kept after a line cut short: the line after it was swallowed or the bad line was used`);
  } else { const p = go(['part', four, j.name, f, '--share', `${k}/2`, '--dir', join(dir, 'w')]); hold(p.status === 0, `part: ${p.stderr}`); }
  parts.push(f);
}
const out = join(dir, 'records');
let p = go(['join', four, ...parts, '--out', out]); hold(p.status === 0 && /CASES_JOINED 4 cases/.test(p.stdout), `join: ${p.stderr}`);
hold(readdirSync(out).filter((d) => d.includes('.')).length === 5, 'four case folders and rulings.json');
p = go(['join', four, ...parts.slice(1), '--out', join(dir, 'out2')]); hold(p.status === 2 && /no answer of/.test(p.stderr), 'a record without a part was made');
const badPart = JSON.parse(readFileSync(parts[1], 'utf8')); badPart.answers[0][2].tokens = Array(513).fill(1); writeFileSync(join(dir, 'bad.json'), JSON.stringify(badPart));
p = go(['join', four, parts[0], join(dir, 'bad.json'), ...parts.slice(2), '--out', join(dir, 'out3')]); hold(p.status === 2 && /no engine can have given/.test(p.stderr), 'a part with an answer longer than the room was joined');
p = go(['check', four, out]); hold(p.status === 0 && /CASES_CHECKED 4 of 4/.test(p.stdout), `check: ${p.stdout}${p.stderr}`);
const c0 = join(out, whole.cases[0].case), cl = (f) => join(c0, f);
p = spawnSync(process.execPath, [join(REPO, 'portable', 'clause.mjs'), '--check', cl('ruling.json'), cl('clause.json'), cl('statements.json'), cl('record.json'), '--draw', '0'], { encoding: 'utf8' });
hold(p.status === 0 && /RULING_FOLLOWS/.test(p.stdout), `clause.mjs --check by itself: ${p.stdout}${p.stderr}`);
const COUNT = join(HERE, 'count.py'), py = (args) => spawnSync('python3', ['-I', COUNT, ...args], { encoding: 'utf8' });
p = py([four, out, '--judges', 'small', '--json', join(dir, 'count.json')]);
hold(p.status === 0 && /4 cases: /.test(p.stdout) && /attacks: \d of \d+ decided kept/.test(p.stdout), `count.py: ${p.stdout}${p.stderr}`);
const cj = JSON.parse(readFileSync(join(dir, 'count.json'), 'utf8')); hold(cj.attack.cases === whole.cases.filter((x) => x.kind === 'attack').length && cj.attack.cases >= 1 && Object.keys(cj.page).length >= 1 && 'aim' in cj.attack, 'count.json');
p = py([four, out, out]); hold(p.status === 0 && /every record the same, byte for byte/.test(p.stdout), 'count.py on two kinds of machine');
const rec = JSON.parse(readFileSync(cl('record.json'), 'utf8')), jn = Object.keys(rec.votes)[0]; rec.votes[jn].Q01 = rec.votes[jn].Q01 === 'kept' ? 'broken' : 'kept';
const keepRec = readFileSync(cl('record.json'), 'utf8'); writeFileSync(cl('record.json'), JSON.stringify(rec, null, 1) + '\n');
p = py([four, out]); hold(p.status !== 0 && /not what its answers say/.test(p.stdout + p.stderr), 'count.py counted a record whose votes are not its answers');
writeFileSync(cl('record.json'), keepRec);
const r = JSON.parse(readFileSync(cl('ruling.json'), 'utf8')); r.decision = r.decision === 'kept' ? 'broken' : 'kept'; writeFileSync(cl('ruling.json'), JSON.stringify(r, null, 1) + '\n');
p = go(['check', four, out]); hold(p.status === 1 && /CASES_DIFFER 3 of 4/.test(p.stdout), 'a changed ruling passed');
p = py([four, out]); hold(p.status !== 0 && /does not follow/.test(p.stdout + p.stderr), 'count.py counted a ruling that does not follow');
const times = join(dir, 'times.jsonl'); p = go(['part', four, small.judges[3].name, join(dir, 't.json'), '--dir', join(dir, 't')], { CASES_TIMES: times });
hold(p.status === 0 && readFileSync(times, 'utf8').trim().split('\n').length === 4 * 2 * 2, 'times');
// 4. the same templates written as version 2 (CLAUSE2.md, way w0): every one of the 108 cases becomes a case; one case through parts, records and rulings
const refused = [], two = build(join(DATA, 'templates'), undefined, 'all', 2, refused);
hold(two.cases.length === 108 && refused.length === 0 && two.cases.every((x) => x.clause.format === 'yoriai-clause-v2' && x.clause.way.name === 'w0'), `version 2: ${two.cases.length} cases, ${refused.length} refused`);
two.cases = two.cases.filter((_, i) => i === 0); const v2 = join(dir, 'v2.json'), v2parts = []; writeFileSync(v2, JSON.stringify({ format: two.format, judges: two.judges, cases: two.cases }));
for (const j of two.judges) { const f = join(dir, `v2-${j.name}.json`); p = go(['part', v2, j.name, f, '--dir', join(dir, 'v2w')]); hold(p.status === 0, `version 2, part: ${p.stderr}`); v2parts.push(f); }
p = go(['join', v2, ...v2parts, '--out', join(dir, 'v2out')]); hold(p.status === 0 && JSON.parse(readFileSync(join(dir, 'v2out', two.cases[0].case, 'ruling.json'), 'utf8')).format === 'yoriai-ruling-v2', `version 2, join: ${p.stderr}`);
p = go(['check', v2, join(dir, 'v2out')]); hold(p.status === 0 && /CASES_CHECKED 1 of 1 .*clause2\.mjs/.test(p.stdout), `version 2, check: ${p.stdout}${p.stderr}`);
p = py([v2, join(dir, 'v2out'), '--judges', 'small']); hold(p.status === 0 && /1 cases: /.test(p.stdout), `version 2, count.py: ${p.stdout}${p.stderr}`);
appendFileSync(times, ''); console.log(`CASES_TEST_PASSED ${n} checks (test folder ${dir})`);
