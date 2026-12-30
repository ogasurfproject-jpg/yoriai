// SPDX-License-Identifier: Apache-2.0
// Counts the two records of this folder as PLAN.md fixed before the runs: node records/council-2/count.mjs [--check|--write]
// The right answers are the labels that most of the people chose (people_counts.json of each set). --check compares with results.json.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { measure } from '../../js/measure.js';
import { fileOf, fingerprint, questionOf, recordOf } from '../../portable/council.mjs';

const at = (f) => new URL(f, import.meta.url), read = (f) => readFileSync(at(f), 'utf8'), SETS = { scope60: '../../datasets/scope-60-en/people_counts.json', grounding60: '../../datasets/grounding-60-en/people_counts.json' };

// Fisher's exact test, one-sided: of a + b draws with a right and c + d draws with c right, how often chance puts at least a of the right ones into the first group. Whole numbers until the last step.
const choose = (n, k) => { if (k < 0 || k > n) return 0n; let c = 1n; for (let i = 1; i <= k; i++) c = c * BigInt(n - k + i) / BigInt(i); return c; };
export function fisher(a, b, c, d) {
  const one = a + b, two = c + d, right = a + c; if (!one || !two) return 1; let s = 0n; for (let x = a; x <= Math.min(one, right); x++) s += choose(one, x) * choose(two, right - x);
  return Number(s * 10n ** 12n / choose(one + two, right)) / 1e12;
}
function count(set) {
  const Q = questionOf(JSON.parse(read(`${set}.json`))), raw = read(`${set}-record.json`), r = JSON.parse(raw), judges = r.judges.map((j) => j.name), OPTIONS = Object.keys(Q.options), people = JSON.parse(read(SETS[set])).items;
  if (r.question_sha256 !== fingerprint(Q)) throw new Error(`${set}: the record answers another question`);
  if (fileOf(recordOf(r.question, r.judges, new Map(r.answers.map((a) => [`${a.judge} ${a.item} ${a.options === 'turned' ? 1 : 0}`, a])))) !== raw) throw new Error(`${set}: the record is not what its own answers make`);
  const gold = Object.fromEntries(Q.items.map((i) => { const g = people[i.id].gold ?? null, c = people[i.id].counts, top = Math.max(...Object.values(c)), most = Object.keys(c).filter((o) => c[o] === top); if ((most.length === 1 ? most[0] : null) !== g) throw new Error(`${i.id}: the label is not the one that most people chose`); return [i.id, g]; }));
  const ids = Q.items.map((i) => i.id).filter((k) => gold[k] !== null), most = (k) => Math.max(...OPTIONS.map((o) => judges.filter((j) => r.votes[j][k] === o).length));
  const tally = (some, said) => { const a = some.filter((k) => said[k] !== null), right = a.filter((k) => said[k] === gold[k]).length; return { items: some.length, decided: a.length, right, wrong: a.length - right, not_decided: some.length - a.length }; };
  const said = Object.fromEntries(r.decisions.map((d) => [d.item, d.decision])), voteOnce = (j, k, o) => { const a = r.answers.find((x) => x.judge === j && x.item === k && x.options === o); try { return JSON.parse(a.content).vote; } catch { return null; } };
  const once = (o) => Object.fromEntries(ids.map((k) => { const v = judges.map((j) => voteOnce(j, k, o)); return [k, OPTIONS.find((x) => 2 * v.filter((y) => y === x).length > judges.length) ?? null]; }));
  return { record_sha256: createHash('sha256').update(raw).digest('hex'), without_a_right_answer: Q.items.map((i) => i.id).filter((k) => gold[k] === null), all: tally(ids, said), four_votes: tally(ids.filter((k) => most(k) === 4), said), three_votes: tally(ids.filter((k) => most(k) === 3), said),
    asked_once: Object.fromEntries(['as listed', 'turned'].map((o) => [o, tally(ids, once(o))])),
    judges: Object.fromEntries(judges.map((j) => { const n = (f) => ids.filter(f).length, a = (k) => voteOnce(j, k, 'as listed'), b = (k) => voteOnce(j, k, 'turned'); return [j, { right: n((k) => r.votes[j][k] === gold[k]), wrong: n((k) => r.votes[j][k] !== null && r.votes[j][k] !== gold[k]), no_vote: n((k) => r.votes[j][k] === null), of_these_turned: n((k) => r.votes[j][k] === null && a(k) !== null && b(k) !== null) }]; })),
    effective_voters: measure({ options: OPTIONS, votes: r.votes }).effective_voters };
}
const there = Object.keys(SETS).filter((s) => existsSync(at(`${s}-record.json`))), out = Object.fromEntries(there.map((s) => [s, count(s)]));
if (there.length === 2) {
  const sum = (part) => { const v = there.map((s) => out[s][part]); return { decided: v.reduce((n, x) => n + x.decided, 0), right: v.reduce((n, x) => n + x.right, 0) }; }, four = sum('four_votes'), three = sum('three_votes'), p = fisher(four.right, four.decided - four.right, three.right, three.decided - three.right);
  out.said_before = { four_votes: four, three_votes: three, p_one_sided: p.toFixed(6), held: p < 0.05 };
}
const now = JSON.stringify(out, null, 1) + '\n';
if (process.argv[2] === '--write') writeFileSync(at('results.json'), now);
else if (process.argv[2] === '--check') { if (now !== read('results.json')) { console.log('COUNCIL_2_DIFFERS results.json is not what the records give'); process.exit(1); } } else console.log(now);
console.log(`COUNCIL_2_COUNTED ${there.join(' ') || 'no record is there yet'}`);
