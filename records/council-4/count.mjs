// SPDX-License-Identifier: Apache-2.0
// Counts the four records of this folder as PLAN.md fixed before the runs: node records/council-4/count.mjs [--check|--write]
// Written before sealed.json was opened. The right answers are those of sealed.json, which check.py works out from the data of each item. --check compares with results.json.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { measure } from '../../js/measure.js';
import { fileOf, fingerprint, questionOf, recordOf } from '../../portable/council.mjs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), FILES = { ja: 'koji60.json', en: 'koji60-en.json' }, COUNCILS = ['small', 'larger'];
const Q = Object.fromEntries(Object.entries(FILES).map(([l, f]) => [l, questionOf(JSON.parse(read(f)))])), ids = Q.ja.items.map((i) => i.id), OPTIONS = Object.keys(Q.ja.options);
if (JSON.stringify([ids, OPTIONS]) !== JSON.stringify([Q.en.items.map((i) => i.id), Object.keys(Q.en.options)])) throw new Error('the two files do not hold the same items and options');
const sealed = JSON.parse(read('sealed.json')), entry = (k) => (Array.isArray(sealed.items) ? sealed.items.find((x) => x.id === k) : (sealed.items ?? sealed)[k]);
const gold = Object.fromEntries(ids.map((k) => { const e = entry(k), g = typeof e === 'string' ? e : e?.gold ?? e?.answer; if (!OPTIONS.includes(g)) throw new Error(`sealed.json has no answer for ${k}`); return [k, g]; }));

// one-sided exact sign test: how often a fair coin gives at least `better` heads in better + worse throws. Whole numbers until the last step.
export function sign(better, worse) {
  const n = better + worse; let c = 1n, s = 0n; for (let i = n; i >= better; i--) { s += c; c = c * BigInt(i) / BigInt(n - i + 1); }
  return n ? Number(s * 10n ** 12n / 2n ** BigInt(n)) / 1e12 : 1;
}
export function wilson(x, n) {
  if (!n) return null; const z = 1.959963984540054, p = x / n, d = 1 + z * z / n, m = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(m - w) / d, (m + w) / d].map((v) => v.toFixed(3));
}
const reasonOf = (a) => { try { return JSON.parse(a.content).reason; } catch { return null; } };
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
function count(file, q) {
  const raw = read(file), r = JSON.parse(raw), judges = r.judges.map((j) => j.name);
  if (r.question_sha256 !== fingerprint(q)) throw new Error(`${file} answers another question`);
  if (fileOf(recordOf(r.question, r.judges, new Map(r.answers.map((a) => [`${a.judge} ${a.item} ${a.options === 'turned' ? 1 : 0}`, a])))) !== raw) throw new Error(`${file}: the record is not what its own answers make`);
  const said = Object.fromEntries(r.decisions.map((d) => [d.item, d.decision])), most = (k) => Math.max(...OPTIONS.map((o) => judges.filter((j) => r.votes[j][k] === o).length));
  const tally = (some) => { const a = some.filter((k) => said[k] !== null), right = a.filter((k) => said[k] === gold[k]).length; return { items: some.length, decided: a.length, right, wrong: a.length - right, not_decided: some.length - a.length }; };
  const by = (part) => { const kinds = [...new Set(ids.map((k) => entry(k)?.[part]))].filter((x) => x !== undefined).sort(); return kinds.length > 1 ? Object.fromEntries(kinds.map((x) => [x, tally(ids.filter((k) => entry(k)[part] === x))])) : undefined; };
  const all = tally(ids), m = measure({ options: OPTIONS, votes: r.votes }), written = (j) => { const w = r.answers.filter((a) => a.judge === j).map(reasonOf); return { in_japanese: w.filter((x) => x !== null && JAPANESE.test(x)).length, not_in_japanese: w.filter((x) => x !== null && !JAPANESE.test(x)).length, cut_off: w.filter((x) => x === null).length }; };
  return { said, out: { record_sha256: createHash('sha256').update(raw).digest('hex'), ...all, right_of_decided_95: wilson(all.right, all.decided), four_votes: tally(ids.filter((k) => most(k) === 4)), three_votes: tally(ids.filter((k) => most(k) === 3)),
    judges: Object.fromEntries(judges.map((j) => [j, { right: ids.filter((k) => r.votes[j][k] === gold[k]).length, wrong: ids.filter((k) => r.votes[j][k] !== null && r.votes[j][k] !== gold[k]).length, no_vote: ids.filter((k) => r.votes[j][k] === null).length, reasons: written(j) }])),
    effective_voters: m.effective_voters, by_level: by('step') ?? by('level'), by_kind: by('type') ?? by('kind') } };
}
const out = {};
for (const c of COUNCILS) {
  const two = Object.fromEntries(Object.keys(FILES).map((l) => [l, count(`${c}-${l}-record.json`, Q[l])])), ok = (l, k) => two[l].said[k] === gold[k], n = (ja, en) => ids.filter((k) => ok('ja', k) === ja && ok('en', k) === en).length;
  const pair = { right_in_both: n(true, true), only_in_english: n(false, true), only_in_japanese: n(true, false), in_neither: n(false, false) };
  out[c] = { ja: two.ja.out, en: two.en.out, pair, p_one_sided: sign(pair.only_in_english, pair.only_in_japanese).toFixed(6) };
}
const J = out.larger.ja;
out.said_before = { the_larger_council_loses_to_the_language: Number(out.larger.p_one_sided) < 0.05, aim_80_in_100_in_japanese_reached: J.decided > 0 && J.right / J.decided >= 0.8 };
const now = JSON.stringify(out, null, 1) + '\n';
if (process.argv[2] === '--write') writeFileSync(new URL('results.json', import.meta.url), now);
else if (process.argv[2] === '--check') { if (now !== read('results.json')) { console.log('COUNCIL_4_DIFFERS results.json is not what the records give'); process.exit(1); } } else console.log(now);
console.log('COUNCIL_4_COUNTED');
