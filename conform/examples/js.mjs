// SPDX-License-Identifier: Apache-2.0
// portable/council.mjs and portable/clause.mjs behind the command line of conform/CONTRACT.md:
//   node conform/conform.mjs node conform/examples/js.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { check, fileOf, fingerprint, parsed, questionOf, recordOf, requestOf } from '../../portable/council.mjs';
import { clauseOf, main as clause, questionFor, statementsOf } from '../../portable/clause.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const refuse = (why) => { process.stdout.write(`REFUSED ${String(why).split('\n')[0]}\n`); process.exit(1); };
const text = (f) => { const b = readFileSync(f), t = b.toString('utf8'); if (!Buffer.from(t, 'utf8').equals(b)) refuse(`${f} is not UTF-8`); return t; };
const question = (f) => questionOf(parsed(text(f), 'the question'));
const [verb, ...a] = process.argv.slice(2);
try {
  if (verb === 'question') { const q = question(a[0]); console.log([`FINGERPRINT ${fingerprint(q)}`, ...q.items.flatMap((i) => [0, 1].map((t) => `REQUEST ${sha(requestOf(q, i, t))}`))].join('\n')); }
  else if (verb === 'request') { const q = question(a[0]), i = q.items[Number(a[1])], t = Number(a[2]); if (!/^\d+$/.test(a[1]) || !i || ![0, 1].includes(t) || !/^[01]$/.test(a[2])) refuse('no such item or turn'); process.stdout.write(requestOf(q, i, t)); }
  else if (verb === 'record') {
    const q = question(a[0]), judges = JSON.parse(text(a[1])), answers = new Map(JSON.parse(text(a[2])).map((x) => [`${x.judge} ${x.item} ${x.turn}`, x.answer]));
    const file = fileOf(recordOf(q, judges, answers)); writeFileSync(a[3], file); console.log(`RECORD ${sha(file)}`);
  } else if (verb === 'check-record') { const said = []; if (await check(text(a[0]), { draw: 0, say: (l) => said.push(String(l)) }) !== 0) refuse(said.at(-1)); console.log(`COUNTED ${sha(readFileSync(a[0]))}`); }
  else if (verb === 'clause') console.log(`CLAUSE ${fingerprint(clauseOf(parsed(text(a[0]), 'the clause')))}`);
  else if (verb === 'statements') { const c = clauseOf(parsed(text(a[0]), 'the clause')), s = statementsOf(parsed(text(a[1]), 'the statements'), c), q = questionFor(c, s); writeFileSync(a[2], JSON.stringify(q)); console.log(`STATEMENTS ${fingerprint(s)}\nQUESTION ${fingerprint(q)}`); }
  else if (verb === 'ruling') { const said = []; if (await clause(['ruling', a[0], a[1], a[2], '--out', a[3]], 'clause', (l) => said.push(String(l))) !== 0) refuse(said.filter((l) => /DIFFERS/.test(l)).join('; ')); console.log(`RULING ${sha(readFileSync(a[3]))}`); }
  else { console.error(`not a command: ${verb}`); process.exit(2); }
} catch (e) { refuse(e.message); }
