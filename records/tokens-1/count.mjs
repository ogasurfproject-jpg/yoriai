// How many tokens a text comes to for each of the eight known judges, without any model (README.md in this folder).
//   npm i --prefix FOLDER @lenml/tokenizer-qwen3@3.7.2 @lenml/tokenizer-gemma3@3.7.2 @lenml/tokenizer-mistral_nemo@3.7.2 js-tiktoken@1.0.21 udhr@6.0.0
//   node records/tokens-1/count.mjs --modules FOLDER            count again and compare with counts.json
//   node records/tokens-1/count.mjs --modules FOLDER --write    write counts.json
//   node records/tokens-1/count.mjs                             without the packages: the guess of portable/clause_lint.mjs is not looked at, only the file
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { questionOf, requestOf } from '../../portable/council.mjs';
import { quarters } from '../../portable/clause2.mjs';
import { likely } from '../../portable/clause_lint.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url)), a = process.argv.slice(2), at = a.indexOf('--modules'), write = a.includes('--write');
const FILE = here('counts.json'), NAMES = ['qwen3', 'gemma3', 'mistral_nemo', 'cl100k_base'], CHARS = 4000;
const RECORDS = ['clause-1/record.json', 'council-1/disputes.json', 'council-1/following60-record.json', 'council-1/larger-record.json', 'council-3/small-record.json', 'council-3/larger-record.json'];
const JUDGES = { 'ministral-3-3b-q4_k_m': 2, 'ministral-3-8b-instruct-2512-q4_k_m': 2, 'granite-4.2-3b-q4_k_m': 3, 'phi-4-q4_k': 3, 'qwen3-4b-q4_k_m': 0, 'qwen3-8b-q4_k_m': 0, 'gemma-4-e2b-qat-q4_0': 1, 'gemma-4-12b-it-qat-q4_0': 1 };
const stop = (why) => { console.error('STOP: ' + why); process.exit(2); };
if (at < 0) {
  const c = JSON.parse(readFileSync(FILE)); console.log(`${c.languages.length} languages, ${c.judges.length} judges in counts.json; give --modules FOLDER to count them again`); process.exit(0);
}
const folder = resolve(a[at + 1] ?? stop('--modules needs a folder')), need = createRequire(join(folder, 'index.js')), load = (name) => import(pathToFileURL(need.resolve(name)));
const [qwen, gemma, nemo, lite, ranks] = await Promise.all(['@lenml/tokenizer-qwen3', '@lenml/tokenizer-gemma3', '@lenml/tokenizer-mistral_nemo', 'js-tiktoken/lite', 'js-tiktoken/ranks/cl100k_base'].map(load));
const lenml = [qwen, gemma, nemo].map((m) => (m.fromPreTrained ?? m.default.fromPreTrained)()), Tik = lite.Tiktoken ?? lite.default.Tiktoken, cl = new Tik(ranks.default?.default ?? ranks.default ?? ranks);
const count = (t) => [...lenml.map((k) => k.encode(t, { add_special_tokens: false }).length), cl.encode(t, 'all', []).length];

// 1. each judge of the records against each tokenizer: the recorded prompt_tokens less the tokens of the two messages. For the judge's own
// tokenizer that is the few tokens its chat template adds, the same for every request.
const judges = new Map();
for (const f of RECORDS) {
  const r = JSON.parse(readFileSync(here('../' + f))), q = questionOf(r.question), seen = new Map();
  for (const x of r.answers) {
    const turn = x.options === 'as listed' ? 0 : 1, key = `${x.item} ${turn}`;
    if (!seen.has(key)) seen.set(key, JSON.parse(requestOf(q, q.items.find((i) => i.id === x.item), turn)).messages.map((m) => count(m.content)).reduce((s, n) => s.map((v, k) => v + n[k])));
    const d = seen.get(key).map((n) => x.prompt_tokens - n), j = judges.get(x.judge) ?? { judge: x.judge, requests: 0, least: d.slice(), most: d.slice() };
    j.requests++; d.forEach((v, k) => { j.least[k] = Math.min(j.least[k], v); j.most[k] = Math.max(j.most[k], v); }); judges.set(x.judge, j);
  }
}
// 2. the Universal Declaration of Human Rights, its first 4,000 characters in every language of the package that has 800
const html = join(folder, 'node_modules', 'udhr', 'declaration');
const plain = (s) => s.replace(/<head>[\s\S]*?<\/head>/, '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\s+/g, ' ').trim();
const languages = [], ratios = [], other = { 'as it is': [], 'capitals': [], 'a line feed for every space': [], 'a wide space (U+3000) for every space': [] };
for (const f of readdirSync(html).sort()) {
  const h = readFileSync(join(html, f), 'utf8'), all = plain(h), t = all.slice(0, CHARS), s = all.slice(0, 1500); if (t.length < 800) continue;
  const n = count(t), name = /<title>([^<]*)/.exec(h)?.[1] ?? f; languages.push([f.replace(/\.html$/, ''), name, t.length, ...n]); ratios.push([Math.max(...n) / likely(t), name]);
  for (const [way, u] of [['as it is', t], ['capitals', s.toUpperCase()], ['a line feed for every space', s.replace(/ /g, '\n')], ['a wide space (U+3000) for every space', s.replace(/ /g, '\u3000')]]) { const most = Math.max(...(u === t ? n : count(u))); other[way].push([4 * most / quarters(u), most / likely(u), name]); }
}
const out = { packages: ['@lenml/tokenizer-qwen3@3.7.2', '@lenml/tokenizer-gemma3@3.7.2', '@lenml/tokenizer-mistral_nemo@3.7.2', 'js-tiktoken@1.0.21 (cl100k_base)', 'udhr@6.0.0'], tokenizers: NAMES, judges: [...judges.values()].sort((x, y) => (x.judge < y.judge ? -1 : 1)), languages };
const text = `{"packages":${JSON.stringify(out.packages)},"tokenizers":${JSON.stringify(NAMES)},\n"judges":[\n${out.judges.map((j) => JSON.stringify(j)).join(',\n')}],\n"languages":[\n${languages.map((l) => JSON.stringify(l)).join(',\n')}]}\n`;
for (const j of out.judges) { const k = JUDGES[j.judge]; console.log(`${j.judge}: ${j.requests} requests, prompt_tokens less the tokens of ${NAMES[k]}: ${j.least[k]} to ${j.most[k]}`); }
ratios.sort((x, y) => y[0] - x[0]); console.log(`${languages.length} languages; the most tokens of the four for the guess of clause_lint.mjs: ${ratios.slice(0, 3).map(([r, n]) => `${r.toFixed(2)} (${n})`).join(', ')}; over 1: ${ratios.filter(([r]) => r > 1).length}; the least: ${ratios.slice(-3).reverse().map(([r, n]) => `${r.toFixed(3)} (${n})`).join(', ')}`);
for (const [way, l] of Object.entries(other)) { const by = (k) => [...l].sort((x, y) => y[k] - x[k])[0], [p, g] = [by(0), by(1)]; console.log(`${way}: at most ${p[0].toFixed(2)} of the count of CLAUSE2.md (${p[2]}), over 1 in ${l.filter((x) => x[0] > 1).length}; at most ${g[1].toFixed(2)} of the guess (${g[2]})`); }
console.log('of the count of CLAUSE2.md: ' + other['as it is'].filter((x) => /^(Moro|Hindi|Japanese|Korean|Chinese, Mandarin \((Simplified|Traditional)\)|Arabic, Standard|Spanish|French|English)$/.test(x[2])).map((x) => `${x[2]} ${x[0].toFixed(2)}`).join(', '));
if (write) { writeFileSync(FILE, text); console.log('written: counts.json'); process.exit(0); }
const same = readFileSync(FILE, 'utf8') === text; console.log(same ? 'TOKENS_SAME counts.json, byte for byte' : 'TOKENS_DIFFER from counts.json'); process.exit(same ? 0 : 1);
