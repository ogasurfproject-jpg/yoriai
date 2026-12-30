// SPDX-License-Identifier: Apache-2.0
// Counts the two records of this folder as PLAN.md fixed before the runs: node records/council-3/count.mjs [--check|--write]
// The right answers are those of sealed.json, which check.py works out from the data of each item. --check compares with results.json.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { measure } from '../../js/measure.js';
import { fileOf, fingerprint, questionOf, recordOf } from '../../portable/council.mjs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), COUNCILS = { small: 'small-record.json', larger: 'larger-record.json' };
const sealed = JSON.parse(read('sealed.json')), Q = questionOf(JSON.parse(read('disputes60.json'))), ids = Q.items.map((i) => i.id), OPTIONS = Object.keys(Q.options);
const entry = (k) => (Array.isArray(sealed.items) ? sealed.items.find((x) => x.id === k) : (sealed.items ?? sealed)[k]), gold = Object.fromEntries(ids.map((k) => { const e = entry(k), g = typeof e === 'string' ? e : e?.gold ?? e?.answer; if (!OPTIONS.includes(g)) throw new Error(`sealed.json has no answer for ${k}`); return [k, g]; }));

// one-sided exact sign test: how often a fair coin gives at least `better` heads in better + worse throws. Whole numbers until the last step.
export function sign(better, worse) {
  const n = better + worse; let c = 1n, s = 0n; for (let i = n; i >= better; i--) { s += c; c = c * BigInt(i) / BigInt(n - i + 1); }
  return n ? Number(s * 10n ** 12n / 2n ** BigInt(n)) / 1e12 : 1;
}
export function wilson(x, n) {
  if (!n) return null; const z = 1.959963984540054, p = x / n, d = 1 + z * z / n, m = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(m - w) / d, (m + w) / d].map((v) => v.toFixed(3));
}
const once = (r, judges, o) => Object.fromEntries(ids.map((k) => { const v = judges.map((j) => JSON.parse(r.answers.find((a) => a.judge === j && a.item === k && a.options === o).content).vote); return [k, OPTIONS.find((x) => 2 * v.filter((y) => y === x).length > judges.length) ?? null]; }));
function count(file) {
  const raw = read(file), r = JSON.parse(raw), judges = r.judges.map((j) => j.name);
  if (r.question_sha256 !== fingerprint(Q)) throw new Error(`${file} answers another question`);
  if (fileOf(recordOf(r.question, r.judges, new Map(r.answers.map((a) => [`${a.judge} ${a.item} ${a.options === 'turned' ? 1 : 0}`, a])))) !== raw) throw new Error(`${file}: the record is not what its own answers make`);
  const said = Object.fromEntries(r.decisions.map((d) => [d.item, d.decision])), most = (k) => Math.max(...OPTIONS.map((o) => judges.filter((j) => r.votes[j][k] === o).length));
  const tally = (some, what = said) => { const a = some.filter((k) => what[k] !== null), right = a.filter((k) => what[k] === gold[k]).length; return { items: some.length, decided: a.length, right, wrong: a.length - right, not_decided: some.length - a.length }; };
  const by = (part) => { const kinds = [...new Set(ids.map((k) => entry(k)?.[part]))].filter((x) => x !== undefined).sort(); return kinds.length > 1 ? Object.fromEntries(kinds.map((x) => [x, tally(ids.filter((k) => entry(k)[part] === x))])) : undefined; };
  const all = tally(ids), m = measure({ options: OPTIONS, votes: r.votes });
  return { said, out: { record_sha256: createHash('sha256').update(raw).digest('hex'), ...all, right_of_decided_95: wilson(all.right, all.decided), four_votes: tally(ids.filter((k) => most(k) === 4)), three_votes: tally(ids.filter((k) => most(k) === 3)),
    judges: Object.fromEntries(judges.map((j) => [j, { right: ids.filter((k) => r.votes[j][k] === gold[k]).length, wrong: ids.filter((k) => r.votes[j][k] !== null && r.votes[j][k] !== gold[k]).length, no_vote: ids.filter((k) => r.votes[j][k] === null).length }])),
    effective_voters: m.effective_voters, by_level: by('step'), by_kind: by('type'),
    // counted after the runs, not in the plan: the same answers, each judge believed the first time
    believed_once: Object.fromEntries(['as listed', 'turned'].map((o) => { const v = once(r, judges, o); return [o, tally(ids, v)]; })) } };
}
const one = count(COUNCILS.small), two = count(COUNCILS.larger), ok = (c, k) => c.said[k] === gold[k];
const better = ids.filter((k) => ok(two, k) && !ok(one, k)).length, worse = ids.filter((k) => ok(one, k) && !ok(two, k)).length, p = sign(better, worse);
const now = JSON.stringify({ small: one.out, larger: two.out, said_before: { only_the_larger_right: better, only_the_small_right: worse, p_one_sided: p.toFixed(6), held: p < 0.05, aim_85_in_100_reached: two.out.decided > 0 && two.out.right / two.out.decided >= 0.85 } }, null, 1) + '\n';
if (process.argv[2] === '--write') writeFileSync(new URL('results.json', import.meta.url), now);
else if (process.argv[2] === '--check') { if (now !== read('results.json')) { console.log('COUNCIL_3_DIFFERS results.json is not what the records give'); process.exit(1); } } else console.log(now);
console.log('COUNCIL_3_COUNTED');
