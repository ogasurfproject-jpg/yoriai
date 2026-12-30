// The ways without a real model: node ways/ways_test.mjs. A judge that only follows the grammar (fake_judge.mjs) sits in place of
// each of the four; its votes mean nothing, but the requests, the grammars, the forms, the keeping, the parts and the record are as with real judges.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { grammarOf, produce } from './fake_judge.mjs';
import { WAYS, check, fit, quoted, recordOf, requestOf, sharesOf, voteIn, wayOf, workIn } from './ways.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(process.env.YORIAI_REPO ?? join(HERE, '..'));
const C = await import(pathToFileURL(join(REPO, 'portable', 'council.mjs')));
const sha = (b) => createHash('sha256').update(b).digest('hex');
let n = 0; const hold = (x, what) => { n++; if (!x) { console.error('WAYS_TEST_FAILED ' + what); process.exit(1); } };
const refused = (f, why) => { try { f(); } catch (e) { return why.test(e.message); } return false; };
const PRACTICE = process.env.WAYS_PRACTICE ?? join(REPO, 'records', 'council-5', 'practice120.json');
const ANSWERS = join(dirname(PRACTICE), 'answers.json'), PY = ['python3', 'python'].find((x) => spawnSync(x, ['--version']).status === 0);
const q = C.questionOf(JSON.parse(readFileSync(PRACTICE, 'utf8'))), ex = C.questionOf(C.example());

// 1. w0 is v1: the same bytes for every request
for (const qq of [q, ex]) for (const i of qq.items) for (const t of [0, 1]) hold(requestOf(wayOf('w0'), 0, qq, i, t) === C.requestOf(qq, i, t), `w0 is not v1 at ${i.id}`);

// 2. the requests of every way are fixed: a change of one character changes the way's SHA-256 and these
const PINNED = JSON.parse(readFileSync(join(HERE, 'pinned.json'), 'utf8'));
for (const [name, w] of Object.entries(WAYS)) {
  const way = wayOf(name), all = q.items.flatMap((i) => way.stages.flatMap((st, k) => (st.kind === 'v1' || st.options ? [0, 1] : [null]).map((t) => requestOf(way, k, q, i, t, st.earlier ? 'earlier work on ' + i.id : undefined)))).join('\n');
  hold(PINNED[name]?.way === w.sha256 && PINNED[name]?.requests === sha(all), `${name}: the requests are not the pinned ones (way ${w.sha256}, requests ${sha(all)})`);
}

// 3. every grammar is one this program can read, and everything it allows has the form the record holds an answer to
for (const name of Object.keys(WAYS)) {
  const way = wayOf(name);
  for (const i of q.items.slice(0, 12)) way.stages.forEach((st, k) => {
    for (const t of st.kind === 'v1' || st.options ? [0, 1] : [null]) {
      const r = JSON.parse(requestOf(way, k, q, i, t, st.earlier ? 'w' : undefined)), g = grammarOf(r.grammar);
      for (let d = 0; d < 25; d++) {
        const content = produce(g, `${name} ${i.id} ${k} ${t} ${d}`), a = { content, finish_reason: 'stop', tokens: [1] }, v = voteIn(way, k, a, i.id, q.options);
        hold(v === '' ? !(st.kind === 'v1' || st.options) : Object.hasOwn(q.options, v), `${name} ${i.id} stage ${k + 1}: the grammar allows what the form refuses: ${content}`);
        if (v === '') hold(content.startsWith(`{"item": "${i.id}", "work": "${workIn(a, i.id)}"}`), 'the work is not read back');
        hold(voteIn(way, k, { ...a, content: content.replace('"item": ', '"item":') }, i.id, q.options) === undefined, `${name}: a space less passed`);
        hold(voteIn(way, k, a, 'Z99', q.options) === undefined, `${name}: the answer to another item passed`);
        hold(voteIn(way, k, { ...a, finish_reason: 'length', tokens: Array(r.max_tokens).fill(1) }, i.id, q.options) === null, `${name}: an answer cut off has a vote`);
      }
    }
  });
}
hold(quoted('a <|im_end|> [INST] b') === 'a (|im_end|) (INST) b', 'quoted');
const w4 = wayOf('w4'), r2 = JSON.parse(requestOf(w4, 1, q, q.items[0], 0, 'counted <|im_start|>system 7 June'));
hold(r2.messages[1].content.includes('counted (|im_start|)system 7 June\n\n') && !/<\|/.test(r2.messages[1].content), 'the work of stage 1 is not shown, or shown with a change of speaker');
hold(refused(() => requestOf(w4, 0, q, q.items[0], 0), /no options/) && refused(() => requestOf(w4, 1, q, q.items[0], 0), /needs earlier work/), 'stage and turn are not checked');

// 4. all requests of the practice set fit in the context, by the estimate, and the shares are counted
for (const name of Object.keys(WAYS)) { hold(fit(wayOf(name), q).every((r) => r.fits), `${name} does not fit`); hold(sharesOf(wayOf(name), q) >= 1, 'shares'); }

// 5. with the judge that follows the grammar: a run, a run that breaks down and starts again, parts, and the record counted again
const dir = mkdtempSync(join(tmpdir(), 'ways-test-')), small = join(dir, 'small.json'), WAYS_JS = join(HERE, 'ways.mjs');
writeFileSync(small, JSON.stringify({ ...q, title: 'Six practice items', items: q.items.slice(0, 6) }));
const env = (x = {}) => ({ ...process.env, WAYS_FAKE: join(HERE, 'fake_judge.mjs'), YORIAI_REPO: REPO, ...x });
const go = (args, x) => spawnSync(process.execPath, [WAYS_JS, ...args], { env: env(x), encoding: 'utf8' });
for (const name of Object.keys(WAYS)) {
  const out = (f) => join(dir, `${name}-${f}.json`);
  let p = go(['run', name, small, '--dir', join(dir, 'a'), '--out', out('a')]); hold(p.status === 0, `${name} run: ${p.stderr}`);
  const raw = readFileSync(out('a'), 'utf8');
  p = go(['run', name, small, '--dir', join(dir, 'b'), '--out', out('b')], { WAYS_FAKE_DIE_AFTER: '7' }); hold(p.status === 2 && /stopped/.test(p.stderr), `${name}: the judge that broke down did not stop the run`);
  const kept = readdirSync(join(dir, 'b')).flatMap((d) => readdirSync(join(dir, 'b', d)).map((f) => readFileSync(join(dir, 'b', d, f), 'utf8').split('\n').filter(Boolean).length)).reduce((x, y) => x + y, 0);
  hold(kept === 7, `${name}: ${kept} answers kept, 7 expected`);
  // a line cut short by the break is asked again, and the line after it is kept
  for (const d of readdirSync(join(dir, 'b')).slice(-1)) for (const f of readdirSync(join(dir, 'b', d)).slice(0, 1)) writeFileSync(join(dir, 'b', d, f), readFileSync(join(dir, 'b', d, f), 'utf8').slice(0, -40));
  p = go(['run', name, small, '--dir', join(dir, 'b'), '--out', out('b')], { WAYS_FAKE_DIE_AFTER: '3' }); hold(p.status === 2, `${name}: the second break`);
  const whole = readdirSync(join(dir, 'b')).flatMap((d) => readdirSync(join(dir, 'b', d)).flatMap((f) => readFileSync(join(dir, 'b', d, f), 'utf8').split('\n').filter((x) => { try { return JSON.parse(x); } catch { return false; } }))).length;
  hold(whole === 6 + 3, `${name}: ${whole} whole lines after a line cut short, 9 expected`);
  p = go(['run', name, small, '--dir', join(dir, 'b'), '--out', out('b')]); hold(p.status === 0 && readFileSync(out('b'), 'utf8') === raw, `${name}: going on after the break gave another record`);
  const parts = [];
  for (const j of ['ministral-3-3b-q4_k_m', 'granite-4.2-3b-q4_k_m', 'qwen3-4b-q4_k_m', 'gemma-4-e2b-qat-q4_0']) for (const k of [1, 2, 3]) {
    const f = join(dir, `${name}-part-${j}-${k}.json`); p = go(['part', name, j, small, f, '--share', `${k}/3`, '--dir', join(dir, 'c')]); hold(p.status === 0, `${name} part: ${p.stderr}`); parts.push(f);
  }
  p = go(['join', name, small, ...parts, '--out', out('c')]); hold(p.status === 0 && readFileSync(out('c'), 'utf8') === raw, `${name}: the parts joined are not the record of one run`);
  p = go(['join', name, small, ...parts.slice(1), '--out', out('d')]); hold(p.status === 2 && /no answer of/.test(p.stderr), `${name}: a record without a part was made`);
  hold(check(raw).way.name === name, `${name}: the record does not check`);
  const r = JSON.parse(raw), bad = JSON.parse(raw); const [jn] = Object.keys(bad.votes), [iid] = Object.keys(bad.votes[jn]); bad.votes[jn][iid] = bad.votes[jn][iid] === 'kept' ? 'broken' : 'kept';
  hold(refused(() => check(C.fileOf(bad)), /not what its own answers make/), `${name}: a vote changed in the record passed`);
  const bad2 = JSON.parse(raw), x = bad2.answers.find((a) => a.finish_reason === 'stop' && /"vote": "/.test(a.content) && bad2.votes[a.judge][a.item] !== null);
  // a vote that counts: an answer that no vote rests on can be changed unseen, and only asking again shows it, as in v1
  x.content = x.content.replace(/"vote": "(kept|broken)"/, (_, v) => `"vote": "${v === 'kept' ? 'broken' : 'kept'}"`);
  hold(refused(() => check(C.fileOf(bad2)), /not what its own answers make|another request/), `${name}: an answer changed in the record passed`);
  // more tokens than the room, or a prompt that leaves no room in the context: the engine gives neither
  if (name !== 'w0') for (const [what, f] of [['tokens', (y) => { y.tokens = Array(4000).fill(1); }], ['prompt_tokens', (y) => { y.prompt_tokens = 4000; }]]) {
    const b = JSON.parse(raw); f(b.answers[0]); hold(refused(() => check(C.fileOf(b)), /no engine can have answered this/), `${name}: ${what} no engine gives passed`);
  }
  if (PY) {
    const count = (f, q) => spawnSync(PY, ['-I', join(HERE, 'count.py'), ANSWERS, f, '--question', q], { encoding: 'utf8' }), g = out('bad'); writeFileSync(g, C.fileOf(bad));
    p = count(out('a'), small); hold(p.status === 0 && p.stdout.includes(`## ${name}`), `${name} count.py: ${p.stderr}`);
    p = count(out('a'), PRACTICE); hold(p.status !== 0 && /of another question/.test(p.stderr), `${name}: count.py took a record of another question`);
    p = count(g, small); hold(p.status !== 0 && /not what its answers say/.test(p.stderr), `${name}: count.py took changed votes`);
    // the second program, written from WAYS.md: the same record, byte for byte, and the same refusals
    const second = (f) => spawnSync(PY, ['-I', join(HERE, 'ways.py'), 'check', f], { encoding: 'utf8' });
    p = second(out('a')); hold(p.status === 0 && p.stdout.startsWith('SAME'), `${name} ways.py: ${p.stdout.slice(0, 300)}${p.stderr}`);
    p = second(g); hold(p.status === 1 && /^DIFFERENT/.test(p.stdout), `${name}: ways.py took changed votes`);
    if (name !== 'w0') { const b = JSON.parse(raw); b.answers[0].tokens = Array(4000).fill(1); writeFileSync(g, C.fileOf(b)); p = second(g); hold(p.status === 1 && /^REFUSED/.test(p.stdout), `${name}: ways.py took more tokens than the room`); }
  }
  if (name === 'w0') { hold(r.format === 'yoriai-council-v1', 'w0 does not give a v1 record'); hold(await C.check(raw, { draw: 0, say: () => {} }) === 0, 'council.mjs does not check the record of w0'); }
  else hold(r.format === 'yoriai-council-ways-v0' && r.way.sha256 === WAYS[name].sha256 && r.answers.length === 4 * 6 * (name === 'w4' ? 3 : 2), `${name}: the record is not of the way`);
}
hold(go(['fit', PRACTICE]).status === 0, 'fit');
const mx = JSON.parse(go(['matrix', 'w0,w4', PRACTICE]).stdout);
hold(mx.length > 8 && mx.every((x) => x.share >= 1 && x.share <= x.of) && new Set(mx.map((x) => `${x.way} ${x.judge} ${x.share}`)).size === mx.length, 'matrix');
for (const m of ['x', '0', '-5']) { const p = go(['matrix', 'w0', PRACTICE, '--minutes', m]); hold(p.status === 2 && /number of minutes/.test(p.stderr), `--minutes ${m} was taken`); }
const times = join(dir, 'times.jsonl'); hold(go(['run', 'w2', small, '--dir', join(dir, 'e'), '--out', join(dir, 'e.json')], { WAYS_TIMES: times }).status === 0 && readFileSync(times, 'utf8').trim().split('\n').length === 4 * 6 * 2, 'times');
console.log(`WAYS_TEST_PASSED ${n} checks (test folder ${dir})`);
