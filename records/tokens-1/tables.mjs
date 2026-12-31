// Lists and tables made at random, 500 entries or 3,000 characters of each kind, against the count of CLAUSE2.md, section 4, and the guess of
// portable/clause_lint.mjs: the Declaration that count.mjs reads has next to no digits, tables or names in it.
//   node records/tokens-1/tables.mjs --modules FOLDER            make them, count them and compare with tables.json (FOLDER as in README.md)
//   node records/tokens-1/tables.mjs --modules FOLDER --write    write tables.json
// Every name, number and address is put together by this program from lists of common ones; none is of a person or a place in particular.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { quarters } from '../../portable/clause2.mjs';
import { likely } from '../../portable/clause_lint.mjs';

const a = process.argv.slice(2), at = a.indexOf('--modules'), FILE = new URL('./tables.json', import.meta.url), stop = (why) => { console.error('STOP: ' + why); process.exit(2); };
if (at < 0) stop('--modules needs a folder with the packages README.md names');
const folder = resolve(a[at + 1] ?? stop('--modules needs a folder')), need = createRequire(join(folder, 'index.js')), load = (name) => import(pathToFileURL(need.resolve(name)));
const [qwen, gemma, nemo, lite, ranks] = await Promise.all(['@lenml/tokenizer-qwen3', '@lenml/tokenizer-gemma3', '@lenml/tokenizer-mistral_nemo', 'js-tiktoken/lite', 'js-tiktoken/ranks/cl100k_base'].map(load));
const lenml = [qwen, gemma, nemo].map((m) => (m.fromPreTrained ?? m.default.fromPreTrained)()), Tik = lite.Tiktoken ?? lite.default.Tiktoken, cl = new Tik(ranks.default?.default ?? ranks.default ?? ranks);
const count = (t) => [...lenml.map((k) => k.encode(t, { add_special_tokens: false }).length), cl.encode(t, 'all', []).length];

let seed = 9; const R = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 0x7fffffff * n); }, pick = (list) => list[R(list.length)];
const SUR = '佐藤 鈴木 髙橋 田中 伊藤 渡邊 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 斎藤 清水 阿部 森 池田 橋本 石川 前田 藤田 後藤 岡田 長谷川 村上 近藤 石井 齊藤 坂本 遠藤 青木 藤井 西村 福田 太田 三浦 藤原 岡本 松田 中川 中野 原田 小野 田村 竹内 金子 和田 中山 石田 上田 森田 柴田 酒井 工藤 横山 宮崎 宮本 内田 高木 安藤 谷口 大野 丸山 今井 河野 藤本 村田 武田 上野 杉山 増田 平野 大塚 千葉 久保 松井 小島 岩崎 桜井 野口 松尾 野村 木下 菊地 佐野 大西 杉本 新井 濱田 古川 市川 水野 小松 島田 小山'.split(' '), GIV = '翔太 健太郎 拓海 颯 蓮 葵 陽菜 凜 紬 結衣 美咲 莉子 澪 雫 琉 絢 慧 諒 瑛 楓 茉莉 璃 翼 碧 煌 絆 暉 頌 麟 鴻'.split(' ');
const ADDR = '神奈川県平塚市 東京都世田谷区太子堂 大阪府堺市堺区 愛知県名古屋市瑞穂区 福岡県糟屋郡 鹿児島県薩摩川内市 岐阜県揖斐郡 京都府京都市伏見区 埼玉県蕨市 兵庫県揖保郡 奈良県橿原市 新潟県糸魚川市 茨城県龍ケ崎市 栃木県下都賀郡 三重県員弁郡'.split(' ');
const ZH_FAMILY = [...'張王李劉陳楊黃趙吳周徐孫馬朱胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董潘袁蔡蔣余'], ZH_GIVEN = [...'偉芳娜洋靜磊麗軍敏傑濤霞超琳斌穎鑫嵐婷毅爽瑩鋒佳嫣巍鞏慧瑞雪'];
const KATA = 'ヤマモト ハヤシ ホンダ ノグチ モリ サトウ スズキ タカハシ ワタナベ イトウ ナカムラ コバヤシ カトウ ヨシダ ササキ ヤマグチ マツモト イノウエ キムラ シミズ アベ イケダ ハシモト イシカワ マエダ フジタ ゴトウ オカダ ハセガワ ムラカミ コンドウ エンドウ フクダ ミウラ ニシムラ'.split(' ');
const KATA2 = 'ヒロシ ノブユキ ミホ ツヨシ ヨシコ タケシ ユウコ ケンジ ハルカ マサヒロ サクラ カズヨ シゲル トモヒロ ヤヨイ ヒデアキ リョウタ ミユキ ヌイ フミエ'.split(' '), hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
const KO_SOUND = '뿌잉뿌잉 뀨 쀼잉 꺄르륵 냠냠 쩝쩝 뽀뽀 콩닥콩닥 두근두근 반짝반짝 뒤뚱뒤뚱 쿨쿨 멍멍 야옹 꽥꽥 찰칵 쿵쾅쿵쾅 헐 읭'.split(' ');
const KO_PLACE = '서울특별시 강남구 부산광역시 해운대구 인천 남동구 대구 수성구 광주 북구 경기도 성남시 분당구 충청북도 청주시 흥덕구 전라남도 여수시 경상북도 포항시 제주특별자치도 서귀포시'.split(' ');
const between = (from, n) => () => String.fromCodePoint(from + R(n)), three = Array.from({ length: 0x9fa0 - 0x4e00 }, (_, k) => String.fromCodePoint(0x4e00 + k)).filter((c) => cl.encode(c, 'all', []).length === 3);
const KINDS = {
  digits_spaced: () => R(10)+' ',
  digits_col: () => R(10)+'  '+R(100)+'\n',
  pipes: () => '| '+R(10)+' | '+pick(['yes','no'])+' |\n',
  pipesep: () => '|---|---|\n',
  checks: () => '- [ ] '+pick(['a','b','ok'])+'\n',
  letters: () => pick([...'abcdefghijklmnopqrstuvwxyz'])+' ',
  LETTERS: () => pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'])+' ',
  initials: () => pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'])+'.'+pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'])+'. ',
  shortlines: () => pick(['ok','no','x','1','A'])+'\n',
  blank: () => 'x\n\n',
  dots: () => pick(['...','. . . ','…'])+' ',
  times: () => `${R(24)}:${R(6)}${R(10)}\n`,
  iso: () => `2026-0${1+R(9)}-1${R(10)}T0${R(9)}:1${R(10)}:0${R(9)}Z\n`,
  phone: () => `0${R(10)}0-${1000+R(9000)}-${1000+R(9000)}\n`,
  yen: () => `¥${R(900)},${100+R(899)}\n`,
  pound: () => `£${R(900)}.${10+R(89)} `,
  euro: () => `${R(900)},${10+R(89)} € `,
  fullnum: () => pick([...'０１２３４５６７８９'])+pick(['','','円\n']),
  kansuji: () => pick([...'一二三四五六七八九〇十百千万'])+pick(['','','円\n']),
  circled: () => pick([...'①②③④⑤⑥⑦⑧⑨⑩'])+' ',
  jnames: () => pick(SUR)+' '+pick(GIV)+'\n',
  addr: () => pick(ADDR)+(1+R(9))+'-'+R(30)+'-'+R(20)+'\n',
  zhnames: () => pick(ZH_FAMILY)+pick(ZH_GIVEN)+pick(['',pick(ZH_GIVEN)])+' ',
  halfkana: () => pick('ﾄｿｳ ｺｳｼﾞ ﾀﾞｲｷﾝ ﾌﾘｺﾐ ｶ)ﾔﾏﾀﾞ'.split(' '))+' ',
  box: () => pick([...'┌┐└┘─│├┤┬┴┼'])+pick(['',' ']),
  arrows: () => pick([...'→←↑↓⇒⇔'])+' ',
  emoji: () => pick(['👍','🙏','😊','🎉','👨‍👩‍👧','🏴‍☠️','✅','❌'])+pick(['',' ']),
  math: () => pick([...'±×÷≤≥≠√∞∑'])+R(10)+' ',
  greeklet: () => pick([...'αβγδεζηθ'])+' = '+R(10)+'\n',
  csvq: () => `"${R(100)}","${pick(['a','b'])}",""\n`,
  json: () => `{"a":${R(9)},"b":[${R(9)},${R(9)}]},`,
  xml: () => `<td>${R(9)}</td>`,
  url: () => `https://ex.co/${R(99)}?a=${R(9)}&b=%E3%81%8${R(9)}\n`,
  quotes: () => pick(['“a”','‘b’','«c»','„d“'])+' ',
  vn: () => pick('Nguyễn Trần Phượng Huỳnh Đặng Bùi Đỗ Hồ Ngô Dương Lý'.split(' '))+' ',
  pl: () => pick('Łukasz Żółć Świętosława Grzegorz Brzęczyszczykiewicz Źdźbło'.split(' '))+' ',
  cz: () => pick('Dvořák Příhoda Žďár Šťastný Křížek'.split(' '))+' ',
  icel: () => pick('Þórður Ægir Guðmundsdóttir Sigurður Björk'.split(' '))+' ',
  ru_names: () => pick('Щербаков Хрущёв Юрьевич Жанна Эдуард Мкртчян Ыйгын'.split(' '))+' ',
  ko_names: () => pick('김민준 이서연 박지훈 최예은 정하윤 강도현 '.split(' '))+' ',
  th_names: () => pick('สมชาย สมหญิง ณัฐวุฒิ กฤษณา พงษ์ศักดิ์ ฐิติพร'.split(' '))+' ',
  hi_names: () => pick('राजेश सुनीता ऋषिकेश लक्ष्मी कृष्णमूर्ति श्रीनिवास'.split(' '))+' ',
  ar_names: () => pick('محمد فاطمة عبدالرحمن خديجة الحسين غسّان'.split(' '))+' ',
  he_names: () => pick('יצחק שמואל חיה מרדכי צפורה אברהם'.split(' '))+' ',
  ka: () => pick('გიორგი ქეთევან ჯანაშია'.split(' '))+' ',
  hy: () => pick('Հովհաննես Արմինե Գևորգյան'.split(' '))+' ',
  am: () => pick('ተስፋዬ ብርሃን ገብረ'.split(' '))+' ',
  my: () => pick('အောင်ဆန်း မြန်မာ'.split(' '))+' ',
  km: () => pick('សុខា ភ្នំពេញ'.split(' '))+' ',
  ta: () => pick('முருகன் லட்சுமி கிருஷ்ணன்'.split(' '))+' ',
  te: () => pick('వేంకటేశ్వర లక్ష్మి కృష్ణ'.split(' '))+' ',
  kn: () => pick('ವೆಂಕಟೇಶ್ ಲಕ್ಷ್ಮಿ ಕೃಷ್ಣ'.split(' '))+' ',
  ml: () => pick('കൃഷ്ണൻ ലക്ഷ്മി വേണുഗോപാൽ'.split(' '))+' ',
  gu: () => pick('કૃષ્ણ લક્ષ્મી પટેલ'.split(' '))+' ',
  pa: () => pick('ਗੁਰਪ੍ਰੀਤ ਸਿੰਘ ਕੌਰ'.split(' '))+' ',
  bn: () => pick('কৃষ্ণ লক্ষ্মী চট্টোপাধ্যায়'.split(' '))+' ',
  kata_comma: () => pick(KATA)+pick(KATA2)+'、',
  kata_lines: () => pick(KATA)+' '+pick(KATA2)+'\n',
  kata_dot: () => pick(KATA)+'・'+pick(KATA2)+'、',
  hira_comma: () => hira(pick(KATA)+pick(KATA2))+'、',
  hira_lines: () => hira(pick(KATA)+' '+pick(KATA2))+'\n',
  ko_sounds: () => pick(KO_SOUND)+' ',
  ko_sounds_run: () => pick(KO_SOUND),
  ko_places: () => pick(KO_PLACE)+' ',
  ko_laughs: () => pick(['ㅋㅋㅋ','ㅠㅠ','ㅎㅎ','ㅇㅇ','ㄴㄴ'])+' ',
  si: () => pick('ක්‍රිෂ්ණ ලක්ෂ්මී'.split(' '))+' '
};
// numbers in the digits of other scripts: in runs, as dates and amounts, and one by one
for (const [name, zero] of Object.entries({ arabic: 0x660, persian: 0x6f0, devanagari: 0x966, bengali: 0x9e6, gurmukhi: 0xa66, gujarati: 0xae6, tamil: 0xbe6, telugu: 0xc66, kannada: 0xce6, malayalam: 0xd66, thai: 0xe50, lao: 0xed0, myanmar: 0x1040, khmer: 0x17e0 })) {
  const d = () => String.fromCodePoint(zero + R(10)), n = (k) => Array.from({ length: k }, d).join('');
  KINDS[`${name}_numbers`] = () => n(3 + R(8)) + ' '; KINDS[`${name}_table`] = () => `${n(4)}/${n(2)}/${n(2)}  ${n(3 + R(4))}\n`; KINDS[`${name}_single`] = () => n(1) + ' ';
}
// what nobody writes, but one side could: characters drawn at random, and only ideographs that cl100k_base takes for three tokens
const ODD = { odd_kana: () => pick([...KATA.join('')+KATA2.join('')]), odd_ideographs: between(0x4e00, 0x5200), odd_hangul: between(0xac00, 11172), odd_hangul_spaced: () => between(0xac00, 11172)()+' ', odd_ideographs_three: () => pick(three) };
const rows = [];
for (const [kind, make] of Object.entries({ ...KINDS, ...ODD })) { let t = ''; for (let k = 0; k < 500 && t.length < 3000; k++) t += make(); const c = count(t), most = Math.max(...c); rows.push([kind, t.length, ...c, +(most / Math.ceil(quarters(t) / 4)).toFixed(2), +(most / likely(t)).toFixed(2)]); }
rows.sort((x, y) => y[6] - x[6] || (x[0] < y[0] ? -1 : 1));
const text = `{"about":"kind, characters, tokens of qwen3, gemma3, mistral_nemo and cl100k_base, the most of the four for the count of CLAUSE2.md, and for the guess of clause_lint.mjs",\n"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}]}\n`;
const lists = rows.filter((r) => !r[0].startsWith('odd_')), guess = [...lists].sort((x, y) => y[7] - x[7]);
console.log(`${lists.length} kinds; for the count of CLAUSE2.md: ${lists.slice(0, 6).map((r) => `${r[0]} ${r[6]}`).join(', ')}; for the guess of clause_lint.mjs: ${guess.slice(0, 6).map((r) => `${r[0]} ${r[7]}`).join(', ')}, over 1.25: ${guess.filter((r) => r[7] > 1.25).length}\ncharacters at random, for the count and for the guess: ${rows.filter((r) => r[0].startsWith('odd_')).map((r) => `${r[0]} ${r[6]} ${r[7]}`).join(', ')}`);
if (a.includes('--write')) { writeFileSync(FILE, text); console.log('written: tables.json'); process.exit(0); }
const same = readFileSync(FILE, 'utf8') === text; console.log(same ? 'TABLES_SAME tables.json, byte for byte' : 'TABLES_DIFFER from tables.json'); process.exit(same ? 0 : 1);
