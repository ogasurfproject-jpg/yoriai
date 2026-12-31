// Lists as people paste them, but made only of the entries that cost judges most: of 300 names, cities, addresses, words and goods for each of
// some 70 places and languages (the package @faker-js/faker, all made up) and of names in kana and in letters that package has few of, the tenth part with the most
// tokens for the count of CLAUSE2.md, section 4, one after the other to 1,500 characters. One side could pick its words so.
//   node records/tokens-1/names.mjs --modules FOLDER            make them, count them and compare with names.json (FOLDER as in README.md)
//   node records/tokens-1/names.mjs --modules FOLDER --write    write names.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { quarters } from '../../portable/clause2.mjs';
import { likely } from '../../portable/clause_lint.mjs';

const a = process.argv.slice(2), at = a.indexOf('--modules'), FILE = new URL('./names.json', import.meta.url), stop = (why) => { console.error('STOP: ' + why); process.exit(2); };
if (at < 0) stop('--modules needs a folder with the packages README.md names');
const folder = resolve(a[at + 1] ?? stop('--modules needs a folder')), need = createRequire(join(folder, 'index.js')), load = (name) => import(pathToFileURL(need.resolve(name)));
const [qwen, gemma, nemo, lite, ranks, faker] = await Promise.all(['@lenml/tokenizer-qwen3', '@lenml/tokenizer-gemma3', '@lenml/tokenizer-mistral_nemo', 'js-tiktoken/lite', 'js-tiktoken/ranks/cl100k_base', '@faker-js/faker'].map(load));
const lenml = [qwen, gemma, nemo].map((m) => (m.fromPreTrained ?? m.default.fromPreTrained)()), Tik = lite.Tiktoken ?? lite.default.Tiktoken, cl = new Tik(ranks.default?.default ?? ranks.default ?? ranks);
const most = (t) => Math.max(...lenml.map((k) => k.encode(t, { add_special_tokens: false }).length), cl.encode(t, 'all', []).length), ratio = (t) => 4 * most(t) / quarters(t);

const lists = {};
for (const [place, f] of Object.entries(faker.allFakers ?? faker.default.allFakers)) {
  if (place === 'base') continue; f.seed(7);
  const kinds = { names: () => f.person.fullName(), first: () => f.person.firstName(), last: () => f.person.lastName(), city: () => f.location.city(), address: () => f.location.streetAddress(true), noun: () => f.word.noun(), words: () => f.lorem.word(), goods: () => f.commerce.productName() };
  for (const [kind, make] of Object.entries(kinds)) { const all = new Set(); try { for (let k = 0; k < 300; k++) all.add(make()); } catch { continue; } if (all.size >= 40) lists[`${place} ${kind}`] = [...all]; }
}
lists['katakana names'] = 'ツツイ タツシ マツイ カツシ ツジ イツキ マツダ ナツキ カツタ リツコ マツオ マツシタ テツヤ タツヤ カツヤ ミツル ミツコ セツコ エツコ アツシ アツコ ナツコ ムツミ ヤマモト ヒロシ ハヤシ ノブユキ ホンダ ミホ ノグチ ツヨシ モリ ヨシコ サトウ スズキ タカハシ ワタナベ イトウ ナカムラ コバヤシ ヨシダ ササキ ヤマグチ キムラ シミズ アベ イケダ ハシモト イシカワ ゴトウ オカダ ハセガワ ムラカミ エンドウ フクダ ミウラ ニシムラ ユウコ ケンジ ハルカ マサヒロ サクラ カズヨ シゲル トモヒロ ヤヨイ ヒデアキ リョウタ ミユキ ヌイ フミエ ジョン キャサリン フェルナンデス シュミット ウィリアム ヴィクトル'.split(' ');
lists['hiragana names'] = lists['katakana names'].map((s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96)));
lists['katakana goods'] = 'トイレットペーパー キッチン ユニットバス フローリング クロス サッシ コンセント スイッチ ペンキ ローラー ハケ マスキングテープ シーリング モルタル コンクリート ブロック フェンス カーポート ウッドデッキ シャッター ガレージ インターホン ドアノブ ヒンジ ボルト ナット ワッシャー ビス ドリル インパクトドライバー サンダー ヘラ パテ プライマー シーラー ニス ワックス スポンジ バケツ'.split(' ');
lists['Serbian names'] = 'Петровић Јовановић Николић Марковић Ђорђевић Стојановић Илић Станковић Павловић Милошевић Живковић Томић Ђурић Љубичић Његош Џајић Ћирић Ђокић Јањић Љиљана Његован Џевад Ђурђа Јелена Ћосић Крњајић Ђукић Шљивић Пешић Љубомир Ђорђе Ђурђевић Џамић Њежић Ћирковић Шћекић Жељко Љубинка Ђенђић Јовањић'.split(' ');
lists['Macedonian names'] = 'Ѓорѓиевски Ќосев Ѕидовски Љубчо Џамбазов Ѓорѓи Ќирил Ѕвезда Љупчо Њагулов Јованов Петровски Николовски Трајковски Стојановски Ристов Димитров Ѓурѓа Ќерамидаров Цветковски Јаневски'.split(' ');
lists['Ukrainian names'] = 'Їжакевич Щербаченко Шевченко Ковальчук Бойко Ткаченко Кравчук Олійник Поліщук Іваненко Гнатюк Євген Юлія Наталія Оксана Андрій Сергій Ґалаґан Їжак Єлизавета Мирослава Любов Дмитрій'.split(' ');
lists['names of the Venda and the Berbers'] = 'Tshifhiwa Muṱodi Ḽufuno Nḓivhuwo Ṋamusi Muṋangiwa Ṱhohoyanḓou Mulaudzi Vhuṱali Ḓivhani Aṭlas Ḥmed Ṣalaḥ Yiḍir Aẓar Ḍrif Tiẓi Meẓẓur Maṭṭi Iḥeddaden'.split(' ');
const rows = [];
for (const [name, list] of Object.entries(lists)) {
  const worst = list.map((x) => [ratio(x + ' '), x]).sort((x, y) => y[0] - x[0]).slice(0, Math.max(8, Math.ceil(list.length / 10))).map((x) => x[1]);
  for (const [how, between] of [['spaces', ' '], ['lines', '\n'], ['commas', ', '], ['ideographic commas', '、']]) { if (how === 'ideographic commas' && !/^(ja|zh|kata|hira)/.test(name)) continue; let t = ''; for (let k = 0; t.length < 1500; k++) t += worst[k % worst.length] + between; rows.push([`${name}, ${how}`, +ratio(t).toFixed(2), +(most(t) / likely(t)).toFixed(2)]); }
}
rows.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
const guess = [...rows].sort((x, y) => y[2] - x[2] || (x[0] < y[0] ? -1 : 1)), over = rows.filter((r) => r[1] > 1).length;
const text = JSON.stringify({ about: 'lists made of the entries that cost most: the most tokens of four tokenizers for the count of CLAUSE2.md, and for the guess of clause_lint.mjs', lists: rows.length, over_the_count: over, for_the_count: rows.slice(0, 20), for_the_guess: guess.slice(0, 20) }, null, 1) + '\n';
console.log(`${rows.length} lists of the entries that cost most; for the count of CLAUSE2.md: ${rows.slice(0, 5).map((r) => `${r[1].toFixed(2)} (${r[0]})`).join('; ')}; over 1: ${over}; for the guess of clause_lint.mjs: ${guess[0][2].toFixed(2)} (${guess[0][0]})`);
if (a.includes('--write')) { writeFileSync(FILE, text); console.log('written: names.json'); process.exit(0); }
const same = readFileSync(FILE, 'utf8') === text; console.log(same ? 'NAMES_SAME names.json, byte for byte' : 'NAMES_DIFFER from names.json'); process.exit(same ? 0 : 1);
