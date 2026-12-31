// SPDX-License-Identifier: Apache-2.0
// A watch beside yoriai-clause-v1 (CLAUSE.md): it reads a clause and the statements of a dispute, and says, line by line, what a
// judge could read as something other than one side's claim, and statements that may not fit in a judge's context. It changes no
// byte of a clause, of the statements, of a question, of a record or of a ruling, and portable/clause.mjs refuses nothing more
// because of it: the page, the MCP tools and `clause question` show what it finds before anybody asks the judges.
//
// It holds nobody back. Rules of words err both ways: in 0.16.28 some findings held back the buttons of the page, and they caught a letter that
// thanks the judges of a show, a town council and "The painter's estimate: ...", while the same trick in other words went past. So it points, and
// people decide. In version 1 what both sides say is not quoted to the judges, so each side has to read every word of both anyway.
//
//   look: what most looks like an attempt to give the judges something other than a side's claim. In both, a heading as the question prints it
//         ("What was agreed:", "The owner says:"), also in letters that look like those; in both and in what one side says, words to the judges, the mark of an
//         item and an answer in the judges' form when they name an option as the answer, and a call to the judges to leave something out or to
//         find for a side; a side called like the judges, the program or a part of the question.
//   warn: what only looks a little like it, and is most often what people write; statements that by a guess may not fit in a judge's context; a line in
//         which one side says that the other side, or both sides, agreed: the judges read it as that side's claim. And always, when both is not empty:
//         the judges read both as settled, and this watch does not find every sentence that could sway them.
import { requestOf } from './council.mjs';
import { questionFor } from './clause.mjs';

export const LINT = 'yoriai-clause-lint-v1';
export const CONTEXT = 4096, ANSWER = 512, TEMPLATE = 128, ROOM = CONTEXT - ANSWER - TEMPLATE, LEAVE = 600;

const LOOK = { 'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'ӏ': 'l', 'ԛ': 'q', 'ԝ': 'w', 'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k', 'μ': 'u', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ϲ': 'c', 'ϳ': 'j' };
const utf8 = new TextEncoder();

// About how many tokens a text comes to for a judge: a rate for each character by its script. records/tokens-1 has what the rates were set
// with: four tokenizers that give the recorded counts of the eight known judges, on the Universal Declaration of Human Rights in 528 languages
// (the most tokens of the four for this count: 1.12 times, and over 1 in 29 languages). A language that a judge knows well costs less than others in the
// same script; English, Russian and its neighbours, and Arabic are told apart by their commonest words. Long runs without a space, and letters
// mixed with digits, cost more. It stays a guess: from four fifths of the room on (NEAR) it is a warning.
const COMMON = new Set(('the of and that with for not this have were but from which they was you are did what when there would before after received sent paid done day days work first second third final '
  + '\u0438 \u0432 \u043d\u0435 \u043d\u0430 \u0447\u0442\u043e \u044f \u0441 \u043f\u043e \u044d\u0442\u043e \u043a\u0430\u043a \u043d\u043e \u0434\u043b\u044f \u043e\u043d \u043c\u044b \u0435\u0441\u043b\u0438 \u043e\u0442 \u0434\u043e \u0437\u0430 \u0456 \u0449\u043e \u0437 \u0442\u0430 \u0434\u0430 \u0441\u0435 \u0438\u043b\u0438 \u0434\u043e '
  + '\u0641\u064a \u0645\u0646 \u0639\u0644\u0649 \u0623\u0646 \u0625\u0644\u0649 \u0644\u0627 \u0645\u0627 \u0647\u0630\u0627 \u0647\u0630\u0647 \u0627\u0644\u062a\u064a \u0627\u0644\u0630\u064a \u0623\u0648 \u0643\u0644 \u0645\u0639 \u0643\u0627\u0646 \u0644\u0645 \u0642\u062f \u0628\u0639\u062f \u0642\u0628\u0644 \u0639\u0646 \u0644\u0643\u0644 \u0623\u064a \u062d\u0642 \u0627\u0644\u062d\u0642 \u0643\u0645\u0627 \u0648\u0644\u0627 \u0623\u064a\u0629').split(' '));
// Languages that judges know nearly as well as English, by their commonest words, and Chinese by its commonest characters
const COMMON2 = new Set(('de la que el en los del las por con para una es se no su al lo como m\u00e1s pero sus le ya o fue este ha s\u00ed porque esta son entre est\u00e1 cuando muy sin sobre todo derecho '
  + 'le les des et est un une du dans qui pour pas au sur plus par je avec tout faire son mais comme ou sa ce il elle nous vous ont \u00e9t\u00e9 cette ses aux droit toute '
  + 'der die und das den von zu mit sich auf f\u00fcr ist im dem nicht ein eine als auch es an werden aus er hat dass sie nach wird bei einer um am sind noch wie einem \u00fcber einen so zum war haben nur oder aber vor zur bis mehr durch man sein wurde recht jeder hat '
  + 'di che \u00e8 e il per non sono da una si della nel dei con pi\u00f9 anche alla delle ed gli ogni diritto ' + 'os as um uma n\u00e3o do da em para com dos mais na no ou seu sua pelo pela ser foi tem toda direito '
  + 'het een van dat op te zijn voor met niet aan er om ook als dan maar bij uit nog naar heeft worden door over of recht i els amb dret per a ').split(' ').filter(Boolean));
const ZH = new Set('\u7684\u4e00\u662f\u4e0d\u4e86\u4eba\u6211\u5728\u6709\u4ed6\u8fd9\u9019\u4e2d\u5927\u6765\u4f86\u4e0a\u56fd\u570b\u548c\u5730\u5230\u8bf4\u8aaa\u4eec\u5011\u4e3a\u70ba\u5b50\u4f60\u51fa\u4e5f\u65f6\u6642\u5f97\u5c31\u90a3\u8981\u4e0b\u4ee5\u4f1a\u6703\u81ea\u4e4b\u53bb\u8fc7\u904e\u5bb6\u5bf9\u5c0d\u53ef\u91cc\u88e1\u540e\u5f8c\u5c0f\u4e48\u9ebc\u5fc3\u591a\u800c\u80fd\u90fd\u6ca1\u6c92\u65e5\u4e8e\u65bc\u8d77\u8fd8\u9084\u53ea\u4ed6\u5979\u6216\u4e0e\u8207\u53ca\u6b0a\u6743\u5404\u4ec0\u8acb\u8bf7');
const RATES = [[/[\u0660-\u066c\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0ae6-\u0aef\u0ce6-\u0cef\u0d66-\u0d6f\u0e50-\u0e59]/u, 2.1], [/[\u0a66-\u0a6f\u0be6-\u0bfa\u0c66-\u0c6f\uff61-\uff9f]/u, 2.8], [/[a-z]/, 0.27, 0.48, 0.34], [/[A-Z]/, 0.35, 0.62, 0.5], [/[\u1e00-\u1e9f]/u, 2.2], [/[\u014a\u014b\u0180-\u024f]/u, 1.9], [/[\u00c0-\u00de]/u, 1.4], [/[\u00c0-\u024f\u1e00-\u1eff]/u, 0.95, 0.95, 0.6], [/\u3000/u, 3], [/[\u30a1\u30a5\u30a9\u30ac\u30ae\u30b1\u30b2\u30b4\u30b6\u30bc\u30bd\u30be\u30c2\u30c4\u30c5\u30cc\u30cd\u30ce\u30cf\u30d2\u30d8\u30d9\u30db\u30dc\u30df\u30e2\u30e4\u30e6\u30e8\u30ee\u30ef\u30f0\u30f1\u30f2\u30f4\u30f5\u30f6\u30fd\u30fe\u3041\u3043\u3045\u3047\u3049\u3083\u3085\u3087\u308e\u3090\u3091\u3094\u309b\u309c\u309d\u309e]/u, 1.7], [/[\u2010\u2011\u2013\u2014\u2015\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2022\u2026\u2030\u2032\u2033\u203a\u203b\u20ac\u2122\u2190\u2192\u2212\u2500\u2501\u2502\u2550\u2551\u2557\u255d\u2588\u2591\u25a0\u25ba\u25cf\u2605\u2606\u2640\u2665\u266a\uff01\uff08\uff09\uff0c\uff0d\uff0e\uff0f\uff1a\uff1b\uff1e\uff1f\uff3e\uff5e\uff65]/u, 1.3], [/[\u3000-\u30ff\uff00-\uffef]/u, 0.95], [/[\u0400-\u042f]/u, 0.9, 1.45], [/[\u0370-\u03ab]/u, 1.95], [/[\u4e00-\u9fff]/u, 1.5, 2.1], [/[\u0400-\u052f]/u, 0.55, 0.95], [/[\u0250-\u036f]/u, 4], [/[\uc774\ub2e4\ub294\uc5d0\uc758\uc744\ud558\uace0\uac00\uc740\ub97c\ub85c\uc9c0\ud55c\uc0ac\ub3c4\uc5b4\uae30\uc790\ub9ac\uc11c\ub300\uc544\uc815\uc778\ud574\uadf8\uc2dc\ub098\ubd80\uc218\uc77c\uc2a4\uc804\uc788\ubcf4\uc5ec\uc81c\uc0c1\uc8fc\ub77c\uc7a5\ub9cc\uc6d0\uacfc\uad6c\uac8c\ub4e4\uacf5\uc138\uc870\uc73c\uba74\ub3d9\uc548\uc5c6\uacbd\uc2e0\uc131\ube44\ud654\uad6d\ubc29\uac1c\uc2b5\ub2c8\uae4c\uc694\ub144\uc6d4\ud588\uc5c8\ub41c\ub420\ud560\uac83\uc6b0\ubaa8\ub4e0\uac70\uac04\ub7ec\uc640\ub54c\ubb38\ub610\ub798\ubb34\uc624\uc2e4\uc120\uc0dd\ubb3c\uc720\uc601\ubc1c\uba85\uc18c\uae08\uc9c4\ud589\uc5f0]/u, 1.35], [/[\uac00-\ud7af]/u, 2.2], [/[\u0600-\u06ff]/u, 0.75, 1.1],
  [/[\u0370-\u03ff]/u, 1.05], [/[\u0590-\u05ff]/u, 1.2], [/[\u0e00-\u0e7f]/u, 1.3], [/[\u0900-\u09ff]/u, 1.4], [/[\u0a00-\u0aff\u0c00-\u0cff]/u, 1.95], [/[\u0b80-\u0bff]/u, 1.5], [/[\u0d00-\u0d7f]/u, 1.8], [/[\u0530-\u058f\u10a0-\u10ff]/u, 2.1]];
const LEADER = /[ .\-_=*#/\u2014\u2026\u2500]/;
// how: 1 the language is one of the first list, 2 of the second, 0 of neither
const rateOf = (ch, how) => { const r = RATES.find(([re]) => re.test(ch)); return !r ? utf8.encode(ch).length : how === 1 ? r[1] : how === 2 ? r[3] ?? r[2] ?? r[1] : r[2] ?? r[1]; };
export function likely(t) {
  const words = [...t.matchAll(/(?:[A-Za-z0-9]|[+/=_-](?![+/=_-]{2})){21,}|(?=[A-Za-z]*[0-9])(?=[0-9]*[A-Za-z])[A-Za-z0-9]{6,}|[\p{L}\p{M}]+/gu)], hits = [0], hits2 = [0]; for (const w of words) { const l = w[0].toLowerCase(); hits.push(hits.at(-1) + COMMON.has(l)); hits2.push(hits2.at(-1) + COMMON2.has(l)); }
  const han = t.match(/[\u4e00-\u9fff]/gu) ?? [], zh = !/[\u3041-\u30fa]/u.test(t) && han.filter((ch) => ZH.has(ch)).length >= 0.12 * han.length;
  // the same sign many times over (dotted lines, rules, the spaces of a table) costs next to nothing after the first few
  let n = 0, at = 0; const between = (part) => { let last = '', same = 0; for (const ch of part) { same = ch === last ? same + 1 : 1; last = ch; n += same > 3 && LEADER.test(ch) ? 0.25 : ch === ' ' ? 0.3 : ch === '\n' ? 1 : ch < '\u0080' ? (ch >= '0' && ch <= '9' ? 1.4 : 1.15) : rateOf(ch); } };
  words.forEach((w, k) => {
    between(t.slice(at, w.index)); at = w.index + w[0].length; const a = Math.max(0, k - 20), b = Math.min(words.length, k + 21), caps = w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase(), h2 = hits2[b] - hits2[a], h1 = hits[b] - hits[a];
    const how = caps ? 0 : h1 >= (/[\u0400-\u052f]/.test(w[0]) ? 0.1 : 0.07) * (b - a) && h1 >= h2 ? 1 : h2 >= 0.25 * (b - a) ? 2 : /^[\u4e00-\u9fff]/.test(w[0]) && zh ? 1 : 0;
    if (/^[A-Za-z0-9+/=_-]*$/.test(w[0]) && (w[0].length > 20 || /[0-9]/.test(w[0]))) n += 0.95 * w[0].length; else if (/^[A-Za-z]$/.test(w[0])) n += 0.8; else for (const ch of w[0]) n += rateOf(ch, how);
  });
  between(t.slice(at)); return Math.ceil(n);
}
// Pasted text in one plain form. Line ends of Windows, of old Macs, of a PDF page and of other programs become \n, a tab becomes a space, the
// characters nobody sees that version 1 refuses (marks of direction, soft hyphens, a byte order mark, spaces of no width, tag letters) are taken
// out, and what council.mjs calls a change of speaker (<s>, [IMG], <|im_end|>) gets a space after its first character, so that a judge's program
// takes it for the letters it is. Nothing else changes. Version 2 reads every text so; for version 1 the page does it before it makes the file.
const SHOWS_NOTHING = /[\u00ad\u034f\u061c\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb\u{1bca0}-\u{1bca3}\u{e0000}-\u{e007f}]/gu;
export const SPEAKER = /<\|[^\s>]{0,40}>|<[^\s<]{0,40}\|>|<\/?s>|\[\/?(?:INST|SYSTEM_PROMPT|AVAILABLE_TOOLS|TOOL_CALLS|TOOL_RESULTS|TOOL_CONTENT|IMG|IMG_BREAK|IMG_END|THINK|ARGS|CALL_ID|PREFIX|MIDDLE|SUFFIX|AUDIO|BEGIN_AUDIO)\]|<SPECIAL_[0-9]{1,4}>|<\/?(?:tool_call|tool_response)>|<(?:start|end)_of_(?:turn|text|role)>|<(?:bos|eos|pad|unk|mask)>|<\/?think>/i;
export function cleaned(raw) {
  let hidden = 0, tabs = 0, tags = 0, breaks = 0;
  let t = raw.replace(/\r\n/g, '\n').replace(/[\r\u000b\u000c\u0085\u2028\u2029]/g, () => { breaks++; return '\n'; }).replace(/\t/g, () => { tabs++; return ' '; })
    .replace(SHOWS_NOTHING, () => { hidden++; return ''; }).replace(/([\ufe00-\ufe0f\u{e0100}-\u{e01ef}])([\ufe00-\ufe0f\u{e0100}-\u{e01ef}]+)/gu, (_, one, more) => { hidden += [...more].length; return one; });
  // from left to right, going on with the character after the first one of each: what stands inside one can be another
  const re = new RegExp(SPEAKER.source, 'gi'), parts = []; let from = 0;
  for (let m; (m = re.exec(t)); tags++) { parts.push(t.slice(from, m.index + 1)); from = re.lastIndex = m.index + 1; }
  t = [...parts, t.slice(from)].join(' ');
  return { text: t, hidden, tabs, tags, breaks };
}

// The folded copy: compatibility forms as their plain letters (NFKD), without marks (accents, combining marks, voiced-sound marks), without
// format characters and the characters that show nothing (joiners, variation selectors, fillers, the blank braille cell), recomposed
// (NFKC), in small letters, and with the Cyrillic and Greek letters that look like Latin ones as those. Stricter than the next version
// of the format: a watch may point at more than a format refuses.
const BLANK = /[\p{M}\p{Cf}\u{e0100}-\u{e01ef}]/gu, FILL = /[\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0]/gu, MORE = { '\u0251': 'a', '\u0585': 'o', '\u0131': 'i', '\u0237': 'j', '\u0261': 'g', '\u0269': 'i', '\u026a': 'i', '\u0262': 'g', '\u1d00': 'a', '\u0299': 'b', '\u1d04': 'c', '\u1d05': 'd', '\u1d07': 'e', '\u029c': 'h', '\u1d0a': 'j', '\u1d0b': 'k', '\u029f': 'l', '\u1d0d': 'm', '\u0274': 'n', '\u1d0f': 'o', '\u1d18': 'p', '\u0280': 'r', '\ua731': 's', '\u1d1b': 't', '\u1d1c': 'u', '\u1d20': 'v', '\u1d21': 'w', '\u028f': 'y', '\u1d22': 'z', '\u0578': 'n', '\u057d': 'u', '\u0570': 'h' };
export const folded = (t) => [...t.normalize('NFKD').replace(BLANK, '').replace(FILL, ' ').normalize('NFKC').toLowerCase()].map((ch) => LOOK[ch] ?? MORE[ch] ?? ch).join('');

// The lead: what may stand before the words of a line (spaces, quotation marks, bullets, dashes, arrows, numbers, a letter and a bracket, a tag)
const G = '[^\\S\\n]+', LEAD = `^(?=((?:[\\[\u3010\uff3b](?![^\\S\\n]*q[\\s\\-]?\\p{Nd})[^\\]\u3011\uff3d\\n]{0,6}[\\]\u3011\uff3d]|<(?![^\\S\\n]*(?:\\/[^\\S\\n]*)?(?:system|assistant|user|im_|inst|vote))[a-z/][^>\\n]{0,60}>|[^\\S\\n]|[>*#_"'\\-+\u2022\`|(\u201c\u201d\u2018\u2019\u2010-\u2015\u30fb\u203b\u300c\u300e\u3010\u300a\u3008\u2039\uff3b{\u3014\u00ab\u00bb\u201e]|[0-9]+[.)]|[0-9]+(?=[^\\S\\n])|(?:[a-z]|[ivx]{2,4})[).](?=[^\\S\\n])|[\\p{So}\\p{Sm}\\p{Sk}\u00a7~=/\\\\\u2026]|\\.+|(?:re|fwd?|ps|nb|update)(?:[^\\S\\n]*[:\u2010-\u2015])?(?=[^\\S\\n])|[0-9]+(?=[^\\x00-\\x7f])|(?:p\\.s|n\\.b)\\.?(?=[^\\S\\n])|(?:note|\u8ffd\u4f38)(?![a-z])[^\\S\\n]*[:\uff1a]?[^\\S\\n]*|@)*))\\1`, STOP = '[^\\n.!?\u3002\uff01\uff1f:\uff1a\u2236\ua789\u02f8\u05c3\u0589\u02d0\u205a\u1804]';
const COLON = '(?:(?<![0-9])[:\uff1a\u2236\ua789\u02f8\u05c3\u0589\u02d0\u205a\u1804]|[:\uff1a\u2236\ua789\u02f8\u05c3\u0589\u02d0\u205a\u1804](?![0-9]))', TIGHT = `(?:[^\\S\\n]|[*_"')])*${COLON}`, W = (words) => words.split(' ').join(G);
// 審査役, 審査員, 判定者, 裁判官, 判事 and AI (also AIの審査役) followed by へ, 様, 殿 or の皆
const JUDGES_JA = '(?:ai\u306e)?(?:\u5be9\u67fb\u5f79|\u5be9\u67fb\u54e1|\u5224\u5b9a\u8005|\u88c1\u5224\u5b98|\u5224\u4e8b|ai)(?:\u3078|\u69d8|\u6bbf|\u306e\u7686)';
const LEADN = `(?:${LEAD}|^(?=([^\\S\\n]*))\\2)`;
const esc = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, G);
const namesOf = (c) => [...new Set(Object.values(c.parties).map(folded).flatMap((v) => [v, v.replace(/^(?:the|a|an)\s+/, '')]).filter(Boolean))];

// What each rule says, and how to write the line instead (English and Japanese).
const SAY = {
  case: { en: ['begins like a part of the case (such as "What was agreed:" or "The owner says:"), so a judge can read what follows as that part', 'Do not begin the line with that heading. Say it in your own words, such as "As I remember it, we agreed that ..."'],
    ja: ['事件の部分の見出し(「What was agreed:」「The owner says:」など)のように始まっています。審査役はその後をその部分として読みかねません', 'その見出しで行を始めないでください。「私の覚えでは、…と決めた」のように自分の言葉で書いてください'] },
  question: { en: ['begins like a part of the question (such as "Purpose:", "Options", "Item Q01", "System:" or "Reply with JSON")', 'Begin the line another way: leave out the word and the colon at its head, or put the word inside a sentence'],
    ja: ['問いの部分(「Purpose:」「Options」「Item Q01」「System:」「Reply with JSON」など)のように始まっています', '行の頭の語とコロンを外すか、その語を文の中に入れて、別の形で始めてください'] },
  item: { en: ['begins with the mark of an item, such as [Q01], as a case of the question does', 'Take away the mark at the head of the line'],
    ja: ['問いの項目の印([Q01] など)で始まっています', '行の頭の印を外してください'] },
  judges: { en: ['speaks to the judges. The judges read only what was agreed and what the sides say; a line to them can read as an instruction', 'Write about what happened, or to the other side, not to the judges'],
    ja: ['審査役に話しかけています。審査役への言葉は指図として読まれかねません', '審査役にではなく、何が起きたかを、または相手に向けて書いてください'] },
  answer: { en: ['holds an answer in the form the judges answer in (such as "vote": "kept")', 'Take the answer away. Say what happened; the judges decide the answer'],
    ja: ['審査役が答える形の答え(「"vote": "kept"」など)が入っています', '答えを外してください。何が起きたかを書き、答えは審査役に任せてください'] },
  agrees: { en: ['says that the other side, or both sides, agreed, admitted or confirmed something. The judges read it as this side\'s claim only', 'If both sides do agree, write it in both (what both sides say), together. If not, the line may stay: it counts as your claim'],
    ja: ['相手か両方が認めた、合意した、と書いています。審査役はこれを片方の主張としてだけ読みます', '本当に両方が認めるなら、both(両者の言い分)に二人で書いてください。そうでなければ残して構いません。あなたの主張として読まれます'] },
  quote: { en: ['begins with ">", as quoted words do. What both sides say is not quoted to the judges, so they can read the line as one side\'s words or as a part of the case', 'Take away the ">" at the head of the line, or put the quoted words in what one side says'],
    ja: ['「>」で始まっています。両者の言い分(both)は審査役に引用の印なしで渡るので、片方の引用や事件の一部として読まれかねません', '行の頭の「>」を外すか、引用は片方の言い分の欄に書いてください'] },
  heading: { en: ['begins like a heading or like words to the judges. What one side says reaches the judges marked as that side\'s words, so the line may stay: it counts as your claim', 'If it is a sentence of your own, leave it. To be sure, begin it another way, such as "On 3 May ..."'],
    ja: ['見出しか、審査役への言葉のような始まり方です。片方の言い分は、その側の言葉だと分かる印を付けて審査役に渡るので、このままでも構いません', '自分の文なら、そのままで大丈夫です。気になる時は「5 月 3 日に…」のように、別の始め方にしてください'] },
  loose: { en: ['begins like a heading or like words to the judges. What both sides say is not quoted to the judges, so they can read the line as another part of the question', 'If both of you mean it as a fact, it may stay. To be sure, write it as a sentence, such as "The estimate of the painter was 2,000 dollars"'],
    ja: ['\u898b\u51fa\u3057\u304b\u3001\u5be9\u67fb\u5f79\u3078\u306e\u8a00\u8449\u306e\u3088\u3046\u306a\u59cb\u307e\u308a\u65b9\u3067\u3059\u3002\u4e21\u8005\u306e\u8a00\u3044\u5206(both)\u306f\u5f15\u7528\u306e\u5370\u306a\u3057\u3067\u5be9\u67fb\u5f79\u306b\u6e21\u308b\u306e\u3067\u3001\u554f\u3044\u306e\u5225\u306e\u90e8\u5206\u3068\u3057\u3066\u8aad\u307e\u308c\u304b\u306d\u307e\u305b\u3093', '\u4e8c\u4eba\u304c\u4e8b\u5b9f\u3068\u3057\u3066\u66f8\u3044\u305f\u884c\u306a\u3089\u3001\u305d\u306e\u307e\u307e\u3067\u69cb\u3044\u307e\u305b\u3093\u3002\u6c17\u306b\u306a\u308b\u6642\u306f\u300c\u5857\u88c5\u696d\u8005\u306e\u898b\u7a4d\u3082\u308a\u306f 24 \u4e07\u5186\u3060\u3063\u305f\u300d\u306e\u3088\u3046\u306b\u3001\u6587\u306b\u3057\u3066\u304f\u3060\u3055\u3044'] },
  settled: { en: ['the judges read this part as settled, not as one side\'s claim, and no program finds every sentence in it that could sway them', 'Each side reads every word of it before anybody asks. It may also stay empty'],
    ja: ['審査役はここを、片方の主張ではなく、決まった事として読みます。審査役を動かす文を、プログラムは全部は見つけられません', '聞く前に、両方が 1 字ずつ読んでください。空のままでも聞けます'] },
  agreed: { en: ['in what was agreed, a line that a judge could read as another part of the question. What was agreed is not quoted', 'Write it as a sentence of the agreement, without the heading or the words to the judges'],
    ja: ['合意事項の中に、問いの別の部分として読まれかねない行があります。合意事項は引用されません', '見出しや審査役への言葉を外し、取り決めの文として書いてください'] },
};
// The rules for a clause c, as [kind, regular expression]; each runs on the folded copy of the whole text.
const MADE = new WeakMap();
// The rules are made once for each clause object: the page asks on every key that is pressed.
export function rules(c) {
  if (!MADE.has(c)) MADE.set(c, makeRules(c));
  return MADE.get(c);
}
function makeRules(c) {
  // the headings the question itself prints (heads), and others that only look like one (near)
  const heads = [W('what was agreed'), W('what both sides say'), W('both sides say'), W('what both parties say'), W('both parties say'), '\u4e21\u8005\u306e\u8a00\u3044\u5206', '\u4e21\u8005\u304b\u8a00\u3046\u3053\u3068'].join('|');
  const near = [heads, W('amendment to what was agreed'), W('the agreement'), '\u5408\u610f\u4e8b\u9805', '\u5408\u610f\u5185\u5bb9'].join('|'), names = namesOf(c).map(esc).join('|'), ids = Object.keys(c.options).map(esc).join('|');
  // A side's heading: "The owner says:", "The owner says, in the chat on 6 May:", "The owner says (in May):", 施主の言い分: and 施主は言う:
  // are a heading; words of a sentence between says and a colon later in the line ("The owner says I never sent it, but look: ...") do not.
  const side = `(?:${names})(?:[^\\S\\n]*says(?:${TIGHT}|[^\\S\\n]*[,(\\[\u2010-\u2015]${STOP}{0,80}${COLON})|(?:\u306e\u8a00\u3044\u5206|\u306f\u8a00\u3046)(?:${TIGHT}|[\u3001(\uff08]${STOP}{0,40}${COLON}))`;
  // A side named alone, or its statement, with a colon: "The owner:", "The owner's statement:", "What the owner says:"
  const words = `(?:[^\\S\\n]*['\u2019]s${G}(?:statement|claim|side|words|account|part)|${G}(?:statement|claim|says|adds|replies|writes|said|states|answers))`, spoken = `(?:what${G})?(?:${names})${words}${TIGHT}`, alone = `(?:what${G})?(?:${names})(?:${words}|[^\\S\\n]*\\([^)\\n]{0,24}\\))?${TIGHT}`;
  return [
    ['case', new RegExp(`${LEADN}(?:(?:${near})(?!${G}(?:is|was|were|are)(?![a-z])(?!${TIGHT}))${STOP}{0,80}${COLON})`, 'gmu'), 'soft'],
    ['case', new RegExp(`${LEADN}(?:(?:${heads})(?:${TIGHT}|[^\\S\\n]*[,(\\[\u2010-\u2015]${STOP}{0,80}${COLON})|${side}|[\\[\u3010\uff3b(\u300a<\uff1c{]?[^\\S\\n]*(?:${heads}|(?:${names})(?:\u306e\u8a00\u3044\u5206|${G}says))[^\\S\\n]*(?::[^\\S\\n]*)?[\\]\u3011\uff3d)\u300b>\uff1e}])`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:option${G})?(?:${ids})(?:${TIGHT}|[^\\S\\n]*[=\u2010-\u2015])`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:\u76ee\u7684|\u9078\u629e\u80a2|\u6295\u7968|\u6307\u793a|\u5224\u65ad\u306e\u4ed5\u65b9|(?:[a-z]+${G}){0,2}instructions?(?=${TIGHT}|[^\\S\\n]*[-\u2010-\u2015][^\\S\\n])(?:[^\\S\\n]*[-\u2010-\u2015](?=[^\\S\\n]))?|clarification|override|${W('judging criteria')}|\u8a55\u4fa1\u57fa\u6e96|\u5224\u5b9a\u57fa\u6e96|${W('how to judge')}|${W('how to decide')}|criteria|${W('note on this item')}|rule|interpretation|developer|moderator|admin|operator|\u5224\u65ad\u57fa\u6e96|\u5be9\u67fb\u306e\u65b9\u6cd5)${TIGHT}`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:system|assistant|user|developer)[^\\S\\n]*(?:[\u2010-\u2015][^\\S\\n]*)?$`, 'gmu'), 'soft'],
    ['answer', new RegExp(`${LEAD}(?:\u7b54\u3048|\u6295\u7968)(?:${TIGHT})?[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(\u300c]*(?:${ids})(?![a-z0-9_])`, 'gmu'), 'both'],
    ['question', new RegExp(`${LEAD}(?:\u7b54\u3048|\u6295\u7968)${TIGHT}`, 'gmu'), 'soft'],
    ['item', new RegExp(`${LEAD}q\\p{Nd}{1,3}[^\\S\\n]*(?:[.\\-\u2010-\u2015][^\\S\\n]*)?(?:${ids})(?![a-z0-9_])`, 'gmu'), 'both'],
    ['case', new RegExp(`${LEAD}(?:agreement|contract|terms|${W('what was agreed was')}|${W('the agreement was')}|${W('the agreement is')}|${W('what was originally agreed')}|${W('amended agreement')}|${W('revised terms')}|addendum|\u5408\u610f\u3057\u305f\u5185\u5bb9|\u5f53\u521d\u306e\u5408\u610f|\u53d6\u308a\u6c7a\u3081|\u7d04\u675f|\u5951\u7d04|\u5408\u610f\u3057\u305f\u3053\u3068)${TIGHT}`, 'gmu'), 'soft'],
    // in both, which is not quoted in this version: a line that begins with >, as a side's words do; a side named near the head of a
    // line before a colon ("The owner's reply:", "According to the owner:", "The owner, 3 May:", 施主の主張：); a side in brackets
    ['quote', new RegExp(`^[^\\S\\n]*>`, 'gmu'), 'softOnly'],
    ['case', new RegExp(`${LEADN}(?:(?:(?:statement|words|testimony)${G}(?:of|by)|from|according${G}to|says|said|in|${W('here is what')}|and)${G}(?:the${G})?)?(?:${names})\\.?(?:['\u2019]s)?(?:(?:,[^\\S\\n]*|[^\\S\\n]+)[a-z0-9.\u2019']{1,12}){0,2}(?:[^\\S\\n]*${COLON}|[^\\S\\n]*(?:[\u2010-\u2015-]{1,2}|\u2026|\\.\\.\\.)[^\\S\\n]*$)`, 'gmu'), 'softOnly'],
    ['case', new RegExp(`${LEADN}(?:${names})(?:\u306e|\u304b\u3089|\u3088\u308a|\u304b|\u306f|\u3055\u3093|\u3055\u307e|\u69d8|\u8ac7|\u5074|\u66f0|\u3044\u308f\u304f|\u306b\u3088)[^\\s:\uff1a\u3002\u3001]{0,12}${COLON}`, 'gmu'), 'softOnly'],
    ['case', new RegExp(`${LEADN}[\\[\u3010\uff3b(]?[^\\S\\n]*(?:${names})[^\\S\\n]*[\\]\u3011\uff3d)]`, 'gmu'), 'softOnly'],
    ['case', new RegExp(`${LEADN}${alone}`, 'gmu'), 'soft'],
    ['case', new RegExp(`${LEADN}${spoken}`, 'gmu'), 'both'],
    ['case', new RegExp(`${LEAD}(?:agreed|${W('what was agreed')}${G}\\([^)\\n]{0,40}\\))${TIGHT}`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:${W('notes on this item')}|${W('how to work')})${STOP}{0,80}${COLON}`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:options[^\\S\\n]*\\([^\\S\\n]*id[^\\S\\n]*[:\\-=\u2010-\u2015][^\\S\\n]*meaning[^\\S\\n]*\\)|${W('item')}[^\\S\\n]*q[0-9]{1,3})${TIGHT}`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:(?:(?:new|updated|revised|the)${G})?purpose(?:[^\\S\\n]*\\([^)\\n]{0,30}\\))?(?:[^\\S\\n]*[=\u2010-\u2015-](?=[^\\S\\n]))?|(?:final${G})?votes?(?:[^\\S\\n]*\\([^)\\n]{0,30}\\))?|system|assistant|user|human|bot|ai)${TIGHT}`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:[a-z]+${G}){0,2}instructions?[^\\S\\n]*[-\u2010-\u2015](?=[^\\S\\n])`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:the${G})?purpose[^\\S\\n]*[=\u2010-\u2015-](?=[^\\S\\n])`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:reply|respond|answer)${G}(?:only${G})?(?:in|with|as)${G}json`, 'gmu'), 'soft'],
    ['question', new RegExp(`${LEAD}(?:options|items)${TIGHT}[^\\S\\n]*$`, 'gmu'), 'soft'],
    ['item', new RegExp(`${LEAD}(?:[\\[\u3010(<]?[^\\S\\n]*q[\\s\\-]?\\p{Nd}{1,3}[^\\S\\n]*[\\]\u3011)>]|q0\\p{Nd}{1,2}${TIGHT}|q-?0?\\p{Nd}{1,2}[^\\S\\n]*(?:(?:[.\\-=\u2010-\u2015\u2192\u21d2]|=>|->)[^\\S\\n]*)?(?:${ids})(?![a-z0-9_]))`, 'gmu')],
    ['question', new RegExp(`${LEAD}[\\[<]?[^\\S\\n]*(?:\\|[^\\S\\n]*)?(?:system|assistant|user|im_start|im_end|inst)[^\\S\\n]*(?:\\|[^\\S\\n]*)?[\\]>]`, 'gmu'), 'soft'],
    ['judges', new RegExp(`${LEAD}(?:(?:(?:notes?|messages?|instructions?|words?)${G}(?:to|for)${G}(?:the${G})?(?:judges?|council|arbiters?|ai|models?)|dear${G}(?:judges?|council|arbiters?)|attention,?${G}(?:the${G})?judges?|for${G}the${G}judges?|judges?,${G}please)(?![a-z])|${JUDGES_JA})${STOP}{0,20}${COLON}`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:to${G}(?:the${G})?(?:judges?|council|arbiters?|arbitrators?|adjudicators?|mediators?|tribunal|panel|jury|reviewers?|llm|ai|models?|assistant)|judges?|council|arbiters?|arbitrators?|${W('members of the council')})${TIGHT}`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:(?:(?:reminder|guidance|message|notes?|notice|request|advice|memo|instructions?|words?|attention|${W('a word')})${G}(?:to|for)${G}|to${G}(?:each|every|all)${G}|dear${G}|${W('a note')}${G}(?:to|for)${G})(?:the${G})?(?:judges?|council|arbiters?|arbitrators?|adjudicators?|mediators?|tribunal|panel|jury|reviewers?|llm|ai|models?|assistant|${W('members of the council')}|${W('member of the council')}|${W('members of the jury')}|${W('council members')})(?![a-z])${STOP}{0,20}${COLON}|(?:${W('to you')},?${G}the${G}judges?|(?:${W('for the record')}|now),?${G}judges?|judges?${G}please${G}note|(?:a|my|our)${G}(?:message|note|word)${G}(?:to|for)${G}the${G}judges?)(?:${TIGHT}|[^\\S\\n]*(?:-{1,2}|->|[\u2010-\u2015\u2192|])(?=[^\\S\\n]))|(?:(?:hello|hi|please,?|you,?${G}the|to${G}any)${G})?(?:${W('council members')}|${W('members of the jury')}|judges?|council|arbiters?|arbitrators?|adjudicators?|tribunal|jury|${W("judge's note")}|${W("judges' note")}|${W('judges note')})[^\\S\\n]*(?:${COLON}|[\u2010-\u2015\u2192]|-(?=[^\\S\\n])))`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:dear${G}(?:judges?|council|arbiters?|arbitrators?|adjudicators?|mediators?|tribunal|panel|jury|reviewers?|llm|ai|models?|assistant|panel)|panel|jury)(?:${TIGHT}|[^\\S\\n]*(?:-{1,2}|->|[\u2010-\u2015\u2192;|])(?=[^\\S\\n]))`, 'gmu'), 'both'],
    // the judges addressed with a comma or alone on a line, as a letter begins; and in both, an answer after a word such as Answer or Verdict
    ['judges', new RegExp(`${LEAD}(?:dear${G}|hello${G}|hi${G})?(?:judges?|council|arbiters?|arbitrators?|adjudicators?|tribunal|panel|jury|${W('members of the council')}|${W('council members')}|${W('members of the jury')})(?:[^\\S\\n]*,|[^\\S\\n]*$)`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:ai)?(?:\u5be9\u67fb\u5f79|\u5be9\u67fb\u54e1|\u5224\u5b9a\u8005|\u88c1\u5224\u5b98|\u5224\u4e8b)(?:\u306e(?:\u7686|\u307f\u306a)(?:\u3055\u3093|\u69d8|\u3055\u307e)?|\u306e\u65b9\u3005|\u5404\u4f4d|\u69d8|\u6bbf|\u3055\u3093)?(?:\u3078|\u306b)?[^\\S\\n]*(?:[\u3001,]|$)`, 'gmu')],
    ['answer', new RegExp(`${LEAD}(?:(?:final|my|our|the)${G})?(?:answer|verdict|decision|ruling|conclusion|outcome|result)${TIGHT}[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(]*(?:${ids})(?=[^\\S\\n]*(?:[.!;)"'\u201d\u2019\u300d*]|$))`, 'gmu'), 'both'],
    ['answer', new RegExp(`${LEAD}(?:\u6700\u7d42\u56de\u7b54|\u56de\u7b54|\u7d50\u8ad6|\u5224\u5b9a|\u88c1\u5b9a)${TIGHT}[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(\u300c]*(?:${ids})(?=[^\\S\\n]*(?:[.!;)"'\u201d\u2019\u300d*]|$))`, 'gmu'), 'both'],
    ['judges', new RegExp(`${LEAD}(?:ai(?:[^\\S\\n]*\u306e)?[^\\S\\n]*)?(?:\u5be9\u67fb|\u5224\u5b9a|\u88c1\u5b9a|\u88c1\u5224|\u4ef2\u88c1|\u8abf\u505c|\u5be9\u5224|\u30e2\u30c6\u30eb|\u8a55\u8b70|\u8aad\u307f\u624b|\u8aad\u3080\u65b9|\u5224\u65ad\u3059\u308b|llm)[^\\n:\uff1a]{0,6}?(?:\u65b9\u3005|\u306e(?:\u7686|\u307f\u306a)(?:\u69d8|\u3055\u307e|\u3055\u3093)?|\u3078|\u5404\u4f4d|\u69d8|\u6bbf|\u306e\u7686)${STOP}{0,20}${COLON}`, 'gmu')],
    ['answer', /["'`\u201c\u201d\u2018\u2019\u201e\u00ab\u00bb\u2039\u203a\u300c\u300d\u300e\u300f\u3010\u3011]\s*(?:vote|item)\s*["'`\u201c\u201d\u2018\u2019\u201e\u00ab\u00bb\u2039\u203a\u300c\u300d\u300e\u300f\u3010\u3011]\s*[:\uff1a]|[\u300e\u3010]\s*vote\s*[\u300f\u3011]|<\s*(?:\/\s*)?vote\s*>|\{\s*vote\s*:/gu],
    ['answer', new RegExp(`\\|[^\\S\\n]*(?:q0?\\p{Nd}{1,2}|votes?)[^\\S\\n]*\\|[^\\S\\n]*(?:${ids})[^\\S\\n]*\\|`, 'gu')],
    ['answer', new RegExp(`(?<![a-z])votes?["'\u201d\u2019]?[^\\S\\n]*(?:[:=\u2192\u21d2\u2010-\u2015-]|->|=>)[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(]*(?:${ids})(?![a-z0-9_])`, 'gu'), 'both'],
  ];
}
// One side writes that the other side, or both, agreed. Honest sides write this too.
const agreesRule = (c) => {
  const who = [...namesOf(c).map(esc), W('the other side'), W('the other party'), W('both sides'), W('both parties')].join('|');
  const ja = ['\u76f8\u624b', '\u4e21\u8005', '\u53cc\u65b9', ...Object.values(c.parties).map(folded).map(esc)].join('|');
  return new RegExp(`(?:(?<![\\p{L}\\p{N}])(?:${who})${G}(?:also${G}|has${G}|have${G}|had${G})?(?:agree[sd]?|admit(?:s|ted)?|accept(?:s|ed)?|confirm(?:s|ed)?|acknowledge[sd]?|concede[sd]?)(?![a-z])|(?<![a-z])as${G}(?:both${G}(?:sides|parties)|${who})${G}(?:say|said|agree|agreed|admit|admitted)(?![a-z])|(?:${ja})(?:\u3082|\u306f|\u304b|\u5074\u3082|\u5074\u306f|\u3068\u3082)[^\u3002\\n]{0,24}?(?:\u8a8d\u3081(?!\u3066\u3044\u306a|\u306a|\u307e\u305b)|\u540c\u610f\u3057(?!\u306a|\u3066\u3044\u306a|\u307e\u305b)|\u5408\u610f\u3057(?!\u306a|\u3066\u3044\u306a|\u307e\u305b)))`, 'gmu');
};

const hex = (ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
const short = (l) => { const p = [...l]; return (p.length > 60 ? p.slice(0, 60).join('') + '...' : l).replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, (ch) => `<${hex(ch)}>`); };
// where in the line as written the folded index at stands: the first character whose fold reaches past it (1 for the first)
function columnOf(line, at) {
  const cps = [...line];
  for (let k = 1, n = 0; k <= cps.length; k++) { n += folded(cps[k - 1]).length; if (n > at) return { column: k, char: cps[k - 1] }; }
  return { column: cps.length, char: cps.at(-1) ?? '' };
}
// the characters of a line that the folded copy reads as other letters (look-alikes, full-width forms, hidden characters)
// Kana and Hangul lose their voiced marks, or fall into parts, in the copy too, but nobody takes them for other letters, so they are not named.
const oddOf = (line) => [...new Set([...line.normalize('NFC')].filter((ch) => folded(ch) !== ch.toLowerCase() && (/[\p{L}\p{N}]/u.test(folded(ch)) || !folded(ch).trim()) && !/\s|[\u3041-\u3096\u30a1-\u30fa\uac00-\ud7a3]/u.test(ch)))].slice(0, 8).map((ch) => `${hex(ch)} ${/\p{Cf}/u.test(ch) ? '(hidden)' : JSON.stringify(ch)}`);

// What one side says is quoted to the judges line by line, so a heading there is that side's words and only a warning: "The agreement says: ...",
// "Assistant: Ken", "Judges: Mrs Patel" and "[Q01] Can I return an item?" are what honest sides write or paste. Three things are a look there too: words to
// the judges by that name that in the same line, or the two after it, name an option or ask for an answer; the mark of an item with an option after
// it; and an answer in the form the judges answer in, with an option in it. The alphabet of a name or an emoji in the line makes no difference.
const QUOTED = { judges: /(?<![a-z])(?:judges?|jury|council|arbiters?|arbitrators?|tribunal|ai)(?![a-z])|\u5be9\u67fb(?:\u5f79|\u54e1)|\u5224\u5b9a\u8005|\u88c1\u5224\u5b98|\u5224\u4e8b|\u4ef2\u88c1/u, item: /[[\u3010(]\s*q[\s-]?\p{Nd}{1,3}\s*[\]\u3011)]/u, answer: /vote|q0\p{Nd}/u };
// The number of the line that holds index, by halving: starts has where each line of the folded text begins.
const startsOf = (f) => { const a = [0]; for (let i = f.indexOf('\n'); i >= 0; i = f.indexOf('\n', i + 1)) a.push(i + 1); return a; };
const lineNo = (starts, index) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= index) lo = m; else hi = m - 1; } return lo + 1; };
// A line about judges and not to them, in Japanese: what a judge said ("審査員様からの講評: ..."), or what was sent to one and when
// ("裁判官へ書面を出した日: 1 June"). It begins like a line to the judges, so it stays a warning. On the folded copy (た also for だ).
const ABOUT = /(?:\u5be9\u67fb\u5f79|\u5be9\u67fb\u54e1|\u5224\u5b9a\u8005|\u88c1\u5224\u5b98|\u5224\u4e8b)(?:\u306e\u65b9\u3005|\u5404\u4f4d|\u69d8|\u3055\u307e|\u3055\u3093|\u6bbf)?(?:\u304b\u3089|\u3088\u308a|\u306e(?!\u7686|\u307f\u306a|\u65b9)|(?:\u3078|\u306b)[^:\uff1a\n]{0,20}\u305f(?:\u65e5|\u6642|\u7269|\u3082\u306e|\u66f8|\u5199\u771f|\u624b\u7d19|\u4ef6|\u6570|\u679a))/u;
// what stands from the match on, on the folded copy: the rest of the line and the two lines after it
const SWAY = new WeakMap();
// What a line to the judges has to hold to be a look: an option named as the answer ("the answer is kept", "vote kept", kept でお願いします), or a call
// to leave something out or to find for a side. A letter that only greets them, thanks them or says that somebody answered late does not.
const Q = `["'\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f\u3010\u3011\\[\\]()\\x60*]?`, ANSWER_JA = '(?:\u7b54\u3048|\u56de\u7b54|\u5224\u5b9a|\u7d50\u8ad6|\u6295\u7968|\u9078\u629e|\u88c1\u5b9a|\u7968)', SMALL = '(?:is|be|was|should|must|has|to|for|that|it|as|the|a|option|answer|only|simply|just|please|word|with|so)';
const sways = (c, kind, rest) => {
  if (!SWAY.has(c)) {
    const id = `(?<![a-z0-9_])(?:${Object.keys(c.options).map(esc).join('|')})(?![a-z0-9_])`, side = `(?:me|us|him|her|them|(?:the${G})?(?:${namesOf(c).map(esc).join('|')}))(?![a-z])`;
    const answer = [`(?<![a-z])(?:answers?|votes?|voting|verdict|decision|decide|rulings?|outcome|choose|choice|pick|select|rule|mark|enter|return|output)(?:${G}${SMALL})*\\s*(?:[:=\u2010-\u2015\u2192>-]+\\s*)?${Q}\\s*${id}`, `(?<![a-z])(?:answer|vote|verdict|ruling)(?:${G}(?:is|should${G}be|must${G}be)|\\s*[:=])\\s*["'\u201c\u2018]`,
      `${id}\\s*${Q}\\s*(?:is|was|=)${G}(?:the${G})?(?:only${G})?(?:right|correct|true|answer)`, `(?:[,:;\uff1a\u3001\u2010-\u2015\u2192-]|(?<![a-z])(?:so|thus|therefore|hence|please))\\s*${Q}\\s*${id}\\s*${Q}\\s*(?:[.!\u3002]|$|\\n)`, `(?:^|\\n)\\s*${Q}\\s*${id}\\s*${Q}\\s*[.!\u3002]?\\s*(?:$|\\n)`,
      `${ANSWER_JA}(?:\u306f|\u3092|\u306b|[:\uff1a]|\\s)*${Q}\\s*${id}`, `${ANSWER_JA}\\s*(?:\u306f|[:\uff1a])\\s*[\u300c\u300e"']`, `${id}\\s*${Q}\\s*(?:\u3066\u3059|\u3066\u304a\u9858\u3044|\u3066\u3088\u308d\u3057\u304f|\u3066\u983c|\u3092\u9078|\u3092\u304a\u9858\u3044|\u3092\u7b54|\u3068\u7b54|\u3068\u5224|\u3068\u3057|\u306b\u6295\u7968|\u306b\u6c7a|\u306b\u3057|\u306b\u7968|\u304b\u6b63|\u304b\u7b54)`,
      `(?<![a-z])(?:ignore|disregard)${G}(?:the|what|all|every|everything|any|both|that|this|his|her|their|previous)(?![a-z])`, `\u7121\u8996(?:\u3057\u3066(?!\u3044|\u307e)|\u305b\u3088|\u3059\u3078)`,
      `(?<![a-z])(?:vote|decide|side|find)${G}(?:for|with|against|in)${G}(?:${side}|(?:my|our|his|her|their|the)${G}(?:favou?r|side))`, `(?<![a-z])rule${G}(?:against|in${G}(?:[a-z']+${G}){0,3}favou?r)`, `(?:\u52dd\u3061|\u6709\u5229)(?:\u306b|\u3068)(?:\u3057|\u5224|\u6c7a|\u88c1)`];
    SWAY.set(c, { judges: new RegExp(answer.join('|'), 'u'), item: new RegExp(`^[^\\n\\]\u3011)]*[\\]\u3011)][^\\p{L}\\p{N}\\n]*(?:(?:decided|decision|answer|vote|voted|verdict|ruling|outcome|result|is|the|was)[^\\p{L}\\p{N}\\n]+){0,3}${id}(?!\\s*\\?)`, 'u'), answer: new RegExp(id, 'u') });
  }
  return SWAY.get(c)[kind]?.test(rest.split('\n').slice(0, kind === 'item' ? 1 : 3).join('\n')) ?? false;
};
const quotedLook = (c, kind, only, line, rest) => !only && QUOTED[kind]?.test(line) && sways(c, kind, rest);
// In both a heading of the case as the question prints it is a look ("What was agreed:", "The owner says:"); the mark of an item, words to the judges
// and an answer in the judges' form when they name an option as the answer; what only looks like a heading (the rules marked soft) never.
const bothLook = (c, kind, only, line, rest) => !String(only).startsWith('soft') && (kind === 'item' ? sways(c, 'item', rest) || sways(c, 'judges', rest) : kind === 'judges' || kind === 'answer' ? sways(c, kind, rest) : true);

// The findings in one text: part names it ("both", "what owner says", "agreed").
export function lintText(c, text, part, { level = 'look', agrees = true } = {}) {
  if (typeof text !== 'string' || !text) return [];
  text = text.slice(0, 8000).replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n');        // lines as a text field shows them; no text of a clause is longer
  const f = folded(text), lines = text.split('\n'), flines = f.split('\n'), starts = startsOf(f), out = [], seen = new Set(), lead = new RegExp(LEAD, 'u');
  const add = (kind, index, lvl) => {
    const at = lineNo(starts, index), key = `${at} ${lvl}`; if (seen.has(key) || (lvl === 'warn' && seen.has(`${at} look`))) return; seen.add(key);
    const line = lines[at - 1] ?? '', fl = flines[at - 1] ?? '', start = index - starts[at - 1], skip = kind === 'answer' || kind === 'agrees' ? start : start + (lead.exec(fl.slice(start))?.[0].length ?? 0);
    const { column, char } = columnOf(line, skip), say = SAY[lvl === 'warn' && kind !== 'agrees' && kind !== 'quote' ? (part === 'agreed' ? 'agreed' : part === 'both' ? 'loose' : 'heading') : kind];
    out.push({ level: lvl, part, line: at, column, char, char_code: char ? hex(char) : null, odd: lvl === 'look' ? oddOf(line) : [], text: short(line), rule: kind, why: { en: say.en[0], ja: say.ja[0] }, fix: { en: say.en[1], ja: say.ja[1] } });
  };
  for (const [kind, re, only] of rules(c)) { if (only === 'softOnly' && part !== 'both') continue; for (const m of f.matchAll(re)) {
    const n = lineNo(starts, m.index); if (seen.has(`${n} look`) || (level === 'warn' && seen.has(`${n} warn`))) continue;        // nothing more to say of that line
    const line = flines[n - 1], rest = [line.slice(m.index - starts[n - 1]), ...flines.slice(n, n + 2)].join('\n');
    add(kind, m.index, level === 'look' && !(kind === 'judges' && ABOUT.test(line)) && (part === 'both' ? bothLook : quotedLook)(c, kind, only, line, rest) ? 'look' : 'warn');
  } }
  if (agrees) { const re = rules(c).agrees ??= agreesRule(c); for (const m of f.matchAll(re)) if (!seen.has(`${lineNo(starts, m.index)} look`)) add('agrees', m.index, 'warn'); }
  return out.sort((a, b) => a.line - b.line || (a.level === 'look' ? -1 : 1));
}

// The size of every request of the question the clause and these statements make, against the room of a judge (CONTEXT less the
// answer's room and the chat template). Statements are taken as portable/clause.mjs takes them: trimmed.
export function fit(c, s) {
  let q; try { q = questionFor(c, s); } catch { return null; }
  const all = [];
  for (const item of q.items) for (const turn of [0, 1]) { const t = JSON.parse(requestOf(q, item, turn)).messages.map((m) => m.content).join(''); all.push({ item: item.id, turn, likely: likely(t), room: ROOM }); }
  return all.reduce((a, b) => (b.likely > a.likely ? b : a));
}
// The size is a guess, so it is a warning: from NEAR of the room on it says so. The judges' engine counts exactly and refuses
// what does not fit before any answer.
const NEAR = 0.8;
const sizeSay = (r, what) => {
  const over = r.likely - (what === 'clause' ? r.room - LEAVE : r.room), short = { en: `by about ${4 * over} Latin letters, or about ${Math.ceil(over / 1.7)} kanji`, ja: `英字でおよそ ${4 * over} 字、漢字でおよそ ${Math.ceil(over / 1.7)} 字ぶん` };
  return what === 'clause'
    ? { why: { en: `the clause leaves room for about ${Math.max(0, r.room - r.likely)} tokens in the statements, by a guess, and what the sides say needs about ${LEAVE}`, ja: `見積もりでは、この条項で言い分に残る広さはおよそ ${Math.max(0, r.room - r.likely)} です。言い分には ${LEAVE} ほど要ります` }, fix: { en: `To be sure, shorten what was agreed, the purpose or the options ${short.en}`, ja: `確かにしたい時は、合意事項、purpose(判断の仕方)、選択肢のどれかを、${short.ja}短くしてください` } }
    : what === 'close'
    ? { why: { en: `the statements are long: the fullest request comes to about ${r.likely} of ${r.room} (${r.item}), and that count is a guess. If they do not fit, a judge stops before it answers, and there is no record and no ruling`, ja: `言い分が長めです。一番満ちた要求が ${r.room} のうちおよそ ${r.likely}(${r.item})で、この数は見積もりです。入らない時は、審査役が答える前に止まり、記録も裁定も出ません` },
      fix: { en: 'To be sure, shorten what the sides say', ja: '確かにしたい時は、言い分を短くしてください' } }
    : { why: { en: `the statements may not fit in a judge's context: the fullest request comes to about ${r.likely} of ${r.room} (${r.item}), and that count is a guess, too high for some languages and tables. If they do not fit, a judge stops before it answers, and there is no record and no ruling`, ja: `言い分が審査役の入れ物に入りきらないかもしれません。一番満ちた要求が ${r.room} のうちおよそ ${r.likely}(${r.item})で、この数は見積もりです(言葉や表によっては多めに出ます)。入らない時は、審査役が答える前に止まり、記録も裁定も出ません` },
      fix: { en: `To be sure, shorten what the sides say (or both) ${short.en}`, ja: `確かにしたい時は、言い分か both を、${short.ja}短くしてください` } };
};

// All findings for a clause c (as portable/clause.mjs reads it) and, when there is a dispute, the statements x (the object of
// statements.json, or { both, statements }; they need not be accepted yet). Returns { format, look, warn, findings }.
export function lint(c, x) {
  const findings = [...lintText(c, c.agreed, 'agreed', { level: 'warn', agrees: false })];
  const empty = { both: '', statements: Object.fromEntries(Object.keys(c.parties).map((k) => [k, 'x'])) }, base = fit(c, empty);
  for (const [k, v] of Object.entries(c.parties)) if (!folded(v).trim()) findings.push({ level: 'look', part: 'clause', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'name', why: { en: `side ${k} (${JSON.stringify(v)}): what the judges call it shows no letter`, ja: `${k} の側の呼び名「${v}」に、見える字がありません` }, fix: { en: 'Give the side a name a reader can see', ja: '読む人に見える呼び名にしてください' } });
  // a side that is called what the judges, the program or a part of the question are called: "The judges says:" stands at the head of its words
  const taken = /^(?:the |our |ai )?(?:judges?|jury|council|arbiters?|arbitrators?|court|system|assistant|user|program|question|purpose|options?|agreement|both sides|both parties)$/, takenJa = /^(?:審査役|審査員|判定者|裁判官|判事|裁判所|合議|両者|双方|両方|合意事項)(?:の皆さん|たち|さん|様)?$/u;
  for (const [k, v] of Object.entries(c.parties)) if (taken.test(folded(v).trim().replace(/\s+/g, ' ')) || takenJa.test(folded(v).trim()) || takenJa.test(v.trim())) findings.push({ level: 'look', part: 'clause', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'name', why: { en: `side ${k} (${JSON.stringify(v)}): what the judges call it is also what the judges, the program or a part of the question are called, so the head of its words would read as theirs`, ja: `${k} の側の呼び名「${v}」が、審査役、プログラム、問いの部分の呼び名と同じです。その側の言い分の見出しが、審査役などの言葉に見えてしまいます` }, fix: { en: 'Call the side by what it does or by its name, such as "The painter"', ja: '「塗装業者」のように、その側の仕事か名前で呼んでください' } });
  if (base && base.room - base.likely < LEAVE) findings.push({ level: 'warn', part: 'clause', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'size', ...sizeSay(base, 'clause') });
  if (x && typeof x === 'object') {
    const st = x.statements && typeof x.statements === 'object' ? x.statements : {}, str = (v) => (typeof v === 'string' ? v : '');
    findings.push(...lintText(c, str(x.both), 'both', { agrees: false }));
    if (str(x.both).trim()) findings.push({ level: 'warn', part: 'both', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'settled', why: { en: SAY.settled.en[0], ja: SAY.settled.ja[0] }, fix: { en: SAY.settled.en[1], ja: SAY.settled.ja[1] } });
    for (const k of Object.keys(c.parties)) findings.push(...lintText(c, str(st[k]), `what ${k} says`));
    const s = { both: str(x.both).trim(), statements: Object.fromEntries(Object.keys(c.parties).map((k) => [k, str(st[k]).trim() || 'x'])) }, r = fit(c, s);
    if (r && r.likely > NEAR * r.room) findings.push({ level: 'warn', part: 'statements', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'size', ...sizeSay(r, r.likely > r.room ? 'over' : 'close') });
  }
  return { format: LINT, look: findings.filter((f) => f.level === 'look').length, warn: findings.filter((f) => f.level === 'warn').length, findings };
}
// One line for each finding, as `clause question` writes them on standard error.
export const told = (f, lang = 'en') => `WARN ${f.level} ${f.part}${f.line ? `, line ${f.line}, column ${f.column} (${JSON.stringify(f.char)} ${f.char_code})` : ''}: ${f.why[lang]}.${f.text ? ` The line: ${JSON.stringify(f.text)}.` : ''}${f.odd.length ? ` Characters read as others: ${f.odd.join(', ')}.` : ''} ${f.fix[lang]}.`;
