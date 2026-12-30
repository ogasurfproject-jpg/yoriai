// SPDX-License-Identifier: Apache-2.0
// Are the cases enough? node conform/test.mjs
// Both examples have to conform. Then portable/council.mjs and portable/clause.mjs are broken in one place at a time, each in a copy
// of their own, and conform/conform.mjs has to say CONFORMS_NOT of every broken copy. A broken copy that conforms is a rule that no case
// holds a program to; a case is missing, and goes into vectors/make_conform_vectors.mjs.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main as conform } from './conform.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
// [what is broken, file, the text as it is, the text broken]
export const BROKEN = [
  ['a decision at half of the judges, not more than half', 'council.mjs', '2 * count[k] > judges.length', '2 * count[k] >= judges.length'],
  ['a vote that turns with the order of the options still counts', 'council.mjs', 'two[0] === two[1] ? two[0] : null', 'two[0]'],
  ['the record indented by two spaces', 'council.mjs', 'JSON.stringify(r, null, 1) + \'\\n\'', 'JSON.stringify(r, null, 2) + \'\\n\''],
  ['the record without its last line feed', 'council.mjs', 'JSON.stringify(r, null, 1) + \'\\n\'', 'JSON.stringify(r, null, 1)'],
  ['fingerprints in capital letters', 'council.mjs', 'sha(JSON.stringify(q))', 'sha(JSON.stringify(q)).toUpperCase()'],
  ['a zero width space is let through', 'council.mjs', '\\u200b\\u200e', '\\u200e'],
  ['speaker marks matched with Unicode case folding', 'council.mjs', 'think>/i;', 'think>/iu;'],
  ['an option may be called abstain', 'council.mjs', 'need(!ABSTAIN_WORDS.has(k)', 'need(true || !ABSTAIN_WORDS.has(k)'],
  ['an item id of three digits is refused', 'council.mjs', '[0-9]{2,3}$/.test(i.id)', '[0-9]{2}$/.test(i.id)'],
  ['an answer cut off at any length gives no vote', 'council.mjs', "a.finish_reason === 'length' && a.tokens.length === 512", "a.finish_reason === 'length'"],
  ['the reason counted in UTF-16 units', 'council.mjs', '{0,31})"\\}$/u;', '{0,31})"\\}$/;'],
  ['a purpose of white space left out of the request', 'council.mjs', 'q.purpose ? `Purpose', 'q.purpose.trim() ? `Purpose'],
  ['one character of the system message changed', 'council.mjs', 'You are an independent judge.', 'You are an independent judge!'],
  ['the turned request names the options in the order of the file', 'council.mjs', 'const ids = o.map(([k]) => k), id = item.id', 'const ids = Object.keys(q.options), id = item.id'],
  ['a judge with a known name and another file is let through', 'council.mjs', 'need(!x, ', 'need(true || !x, '],
  ['texts counted in characters, not in UTF-16 units', 'council.mjs', 'need(v.length <= most', 'need([...v].length <= most'],
  ['an answer to another request is let through', 'council.mjs', 'need(a.request_sha256 === request', 'need(true || a.request_sha256 === request'],
  ['a name twice in one object is let through', 'council.mjs', 'need(!open.at(-1).has(k)', 'need(true || !open.at(-1).has(k)'],
  ['an address in capital letters is let through', 'council.mjs', "/^https:\\/\\//.test(j.url)", "/^https:\\/\\//i.test(j.url)"],
  ['the one form of a question with spaces', 'council.mjs', 'sha(JSON.stringify(q))', "sha(JSON.stringify(q, null, ' '))"],
  ['a Greek omicron is told apart from a Latin o', 'clause.mjs', "'ο': 'o', ", ''],
  ['two sides that differ only in case are told apart', 'clause.mjs', 'ch.toLowerCase()', 'ch'],
  ['a final sigma is told apart from another small one', 'clause.mjs', ".replaceAll('ς', 'σ')", ''],
  ['a Cyrillic o is told apart from a Latin o', 'clause.mjs', "'о': 'o', ", ''],
  ['only letters count for the scripts of a name', 'clause.mjs', 'new RegExp(`\\\\p{Script=${x}}`, \'u\')', 'new RegExp(`(?=\\\\p{L})\\\\p{Script=${x}}`, \'u\')'],
  ['an empty line of a statement quoted as "> "', 'clause.mjs', "(l ? '> ' + l : '>')", "('> ' + l)"],
  ['headings matched with ASCII case folding only', 'clause.mjs', "'imu'", "'im'"],
  ['the side heard first is the other one', 'clause.mjs', 'heard_first: ids[n]', 'heard_first: ids[1 - n]'],
  ['the ruling follows the first hearing alone', 'clause.mjs', 'a.decision !== null && a.decision === b.decision ? a.decision : null', 'a.decision'],
  ['a clause of two judges', 'clause.mjs', 'x.judges.length >= 3', 'x.judges.length >= 2'],
  ['what was agreed is not trimmed', 'clause.mjs', "text(x.agreed, 'agreed', 8000).trim()", "text(x.agreed, 'agreed', 8000)"],
  ['a statement of 4,001 units', 'clause.mjs', 'text(v, what, 4000, empty)', 'text(v, what, 4001, empty)'],
  ['a statement counted after trimming', 'clause.mjs', 'text(v, what, 4000, empty)', 'text(v.trim(), what, 4000, empty)'],
];

const quiet = () => {};
async function run(argv) { return conform(argv, quiet); }

export async function main(say = console.log) {
  const bad = [];
  for (const example of [['node', join(HERE, 'examples', 'js.mjs')], ['python3', join(HERE, 'examples', 'python.py')]]) {
    if (await run(['--first', ...example]) !== 0) bad.push(`the example ${example[1].split(/[\\/]/).at(-1)} does not conform`);
  }
  let caught = 0;
  for (const [what, file, from, to] of BROKEN) {
    const at = mkdtempSync(join(tmpdir(), 'yoriai-conform-broken-'));
    try {
      cpSync(join(ROOT, 'portable'), join(at, 'portable'), { recursive: true, filter: (f) => !f.includes(`${join('portable', 'modules')}`) });
      cpSync(join(ROOT, 'js'), join(at, 'js'), { recursive: true });
      cpSync(join(HERE, 'examples', 'js.mjs'), join(at, 'conform', 'examples', 'js.mjs'));
      const f = join(at, 'portable', file), text = readFileSync(f, 'utf8'), n = text.split(from).length - 1;
      if (n !== 1) { bad.push(`${what}: the text to break stands ${n} times in portable/${file}`); continue; }
      writeFileSync(f, text.replace(from, () => to));
      if (await run(['--first', 'node', join(at, 'conform', 'examples', 'js.mjs')]) === 0) bad.push(`not caught: ${what}`); else caught++;
    } finally { rmSync(at, { recursive: true, force: true }); }
  }
  say(`${caught} of ${BROKEN.length} broken programs were caught`);
  for (const b of bad) say('  ' + b);
  say(bad.length ? 'CONFORM_TEST_FAIL' : 'CONFORM_TEST_PASS');
  return bad.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().then((c) => process.exit(c), (e) => { console.error('STOP: ' + e.message); process.exit(2); });
