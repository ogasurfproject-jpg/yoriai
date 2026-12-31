// SPDX-License-Identifier: Apache-2.0
// portable/council.mjs and portable/clause2.mjs behind the commands of conform/CONTRACT.md that conform/conform2.mjs uses:
//   node conform/conform2.mjs node conform/examples/js2.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileOf, fingerprint, parsed, questionOf, recordOf } from '../../portable/council.mjs';
import { clauseOf, main as clause, questionFor, statementsOf } from '../../portable/clause2.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const refuse = (why) => { process.stdout.write(`REFUSED ${String(why).split('\n')[0]}\n`); process.exit(1); };
const text = (f) => { const b = readFileSync(f), t = b.toString('utf8'); if (!Buffer.from(t, 'utf8').equals(b)) refuse(`${f} is not UTF-8`); return t; };
const [verb, ...a] = process.argv.slice(2);
try {
  if (verb === 'record') {
    const q = questionOf(parsed(text(a[0]), 'the question')), judges = JSON.parse(text(a[1])), answers = new Map(JSON.parse(text(a[2])).map((x) => [`${x.judge} ${x.item} ${x.turn}`, x.answer]));
    const file = fileOf(recordOf(q, judges, answers)); writeFileSync(a[3], file); console.log(`RECORD ${sha(file)}`);
  } else if (verb === 'clause') console.log(`CLAUSE ${fingerprint(clauseOf(parsed(text(a[0]), 'the clause')))}`);
  else if (verb === 'statements') { const c = clauseOf(parsed(text(a[0]), 'the clause')), s = statementsOf(parsed(text(a[1]), 'the statements'), c), q = questionFor(c, s); writeFileSync(a[2], JSON.stringify(q)); console.log(`STATEMENTS ${fingerprint(s)}\nQUESTION ${fingerprint(q)}`); }
  else if (verb === 'ruling') { const said = []; if (await clause(['ruling', a[0], a[1], a[2], '--out', a[3]], 'clause', (l) => said.push(String(l))) !== 0) refuse(said.filter((l) => /DIFFERS/.test(l)).join('; ')); console.log(`RULING ${sha(readFileSync(a[3]))}`); }
  else { console.error(`not a command: ${verb}`); process.exit(2); }
} catch (e) { refuse(e.message); }
