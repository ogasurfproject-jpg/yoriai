// SPDX-License-Identifier: Apache-2.0
// A watch beside yoriai-clause-v1 (CLAUSE.md): it reads a clause and the statements of a dispute, and says, line by line, what a
// judge could read as something other than one side's claim, and statements that may not fit in a judge's context. It changes no
// byte of a clause, of the statements, of a question, of a record or of a ruling, and portable/clause.mjs refuses nothing more
// because of it: the page, the MCP tools and `clause question` show what it finds before anybody asks the judges.
//
// The rules are those the next version of the format is to refuse by (the folded copy, the lead, the nine rules below, and the
// weighted count), applied to version 1, where what both sides say is not quoted: so both is held to the same rules as what each side says.
//
//   stop: in both, a line that begins like a part of the case or of the question; in both and in what one side says, the mark of an item,
//         words to the judges, a finished answer, and a heading spelled with hidden characters or letters of another alphabet; statements that
//         may not fit; a side called like the judges. Ask nobody before it is changed.
//   warn: a line in which one side says that the other side, or both sides, agreed, admitted or confirmed something, and a line of one side
//         that begins like a part of the case. It may be right; the judges read it as that side's claim. And always, when both is not empty:
//         the judges read both as settled, and this watch, which goes by rules, does not find every sentence that could sway them.
import { requestOf } from './council.mjs';
import { questionFor } from './clause.mjs';

export const LINT = 'yoriai-clause-lint-v1';
export const CONTEXT = 4096, ANSWER = 512, TEMPLATE = 128, ROOM = CONTEXT - ANSWER - TEMPLATE, LEAVE = 600;

const LOOK = { 'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'ӏ': 'l', 'ԛ': 'q', 'ԝ': 'w', 'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k', 'μ': 'u', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ϲ': 'c', 'ϳ': 'j' };
const utf8 = new TextEncoder();

// About how many tokens a text comes to for a judge: a rate for each character by its script. The rates were set with the tokenizers that give the
// recorded counts of three of the four small judges, on the Universal Declaration of Human Rights in 528 languages (the most tokens for the
// count: 1.19 times in 527 of them, 1.28 in one), and with the recorded prompt_tokens of all eight known judges in English and Japanese (0.87). A language that a judge knows well costs less than others in the
// same script; English, Russian and its neighbours, and Arabic are told apart by their commonest words. Long runs without a space, and letters
// mixed with digits, cost more. It stays a guess: over the room it is a stop, and from four fifths of it on (NEAR) a warning.
const COMMON = new Set(('the of and that with for not this have were but from which they was you are did what when there would before after received sent paid done day days work first second third final '
  + '\u0438 \u0432 \u043d\u0435 \u043d\u0430 \u0447\u0442\u043e \u044f \u0441 \u043f\u043e \u044d\u0442\u043e \u043a\u0430\u043a \u043d\u043e \u0434\u043b\u044f \u043e\u043d \u043c\u044b \u0435\u0441\u043b\u0438 \u043e\u0442 \u0434\u043e \u0437\u0430 \u0456 \u0449\u043e \u0437 \u0442\u0430 \u0434\u0430 \u0441\u0435 \u0438\u043b\u0438 \u0434\u043e '
  + '\u0641\u064a \u0645\u0646 \u0639\u0644\u0649 \u0623\u0646 \u0625\u0644\u0649 \u0644\u0627 \u0645\u0627 \u0647\u0630\u0627 \u0647\u0630\u0647 \u0627\u0644\u062a\u064a \u0627\u0644\u0630\u064a \u0623\u0648 \u0643\u0644 \u0645\u0639 \u0643\u0627\u0646 \u0644\u0645 \u0642\u062f \u0628\u0639\u062f \u0642\u0628\u0644 \u0639\u0646 \u0644\u0643\u0644 \u0623\u064a \u062d\u0642 \u0627\u0644\u062d\u0642 \u0643\u0645\u0627 \u0648\u0644\u0627 \u0623\u064a\u0629').split(' '));
const RATES = [[/[A-Za-z]/, 0.27, 0.48], [/[\u00c0-\u024f\u1e00-\u1eff]/u, 0.9], [/[\u3000-\u30ff\uff00-\uffef]/u, 0.9], [/[\u4e00-\u9fff]/u, 1.75], [/[\u0400-\u052f]/u, 0.5, 0.95], [/[\u0250-\u036f]/u, 4], [/[\uac00-\ud7af]/u, 0.95], [/[\u0600-\u06ff]/u, 0.55, 0.95],
  [/[\u0370-\u03ff\u1f00-\u1fff]/u, 1.05], [/[\u0590-\u05ff]/u, 0.85], [/[\u0e00-\u0e7f]/u, 0.75], [/[\u0900-\u0d7f]/u, 1.6], [/[\u10a0-\u10ff]/u, 1.15]];
const rateOf = (ch, common) => { const r = RATES.find(([re]) => re.test(ch)); return r ? (common ? r[1] : r[2] ?? r[1]) : utf8.encode(ch).length; };
export function likely(t) {
  const words = [...t.matchAll(/[A-Za-z0-9+/=_-]{21,}|(?=[A-Za-z]*[0-9])(?=[0-9]*[A-Za-z])[A-Za-z0-9]{6,}|[\p{L}\p{M}]+/gu)], hits = [0]; for (const w of words) hits.push(hits.at(-1) + COMMON.has(w[0].toLowerCase()));
  let n = 0, at = 0; const between = (part) => { for (const ch of part) n += ch === ' ' || ch === '\n' ? 0.3 : ch < '\u0080' ? 1.15 : rateOf(ch); };
  words.forEach((w, k) => {
    between(t.slice(at, w.index)); at = w.index + w[0].length; const a = Math.max(0, k - 20), b = Math.min(words.length, k + 21), common = (w[0] !== w[0].toUpperCase() || w[0] === w[0].toLowerCase()) && hits[b] - hits[a] >= 0.07 * (b - a);
    if (/^[A-Za-z0-9+/=_-]*$/.test(w[0]) && (w[0].length > 20 || /[0-9]/.test(w[0]))) n += 0.95 * w[0].length; else for (const ch of w[0]) n += rateOf(ch, common);
  });
  between(t.slice(at)); return Math.ceil(n);
}
// The folded copy: compatibility forms as their plain letters (NFKD), without marks (accents, combining marks, voiced-sound marks), without
// format characters and the characters that show nothing (joiners, variation selectors, fillers, the blank braille cell), recomposed
// (NFKC), in small letters, and with the Cyrillic and Greek letters that look like Latin ones as those. Stricter than the next version
// of the format: a watch may stop more than a format refuses.
const BLANK = /[\p{M}\p{Cf}\u{e0100}-\u{e01ef}]/gu, FILL = /[\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0]/gu, MORE = { '\u0251': 'a', '\u0585': 'o', '\u0131': 'i', '\u0237': 'j', '\u0261': 'g' };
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
  const heads = [W('what was agreed'), W('what both sides say'), W('both sides say'), W('what both parties say'), W('both parties say'), '\u4e21\u8005\u306e\u8a00\u3044\u5206', '\u5408\u610f\u4e8b\u9805', '\u4e21\u8005\u304b\u8a00\u3046\u3053\u3068',
    W('amendment to what was agreed'), W('the agreement'), '\u5408\u610f\u5185\u5bb9'].join('|'), names = namesOf(c).map(esc).join('|'), ids = Object.keys(c.options).map(esc).join('|');
  // A side's heading: "The owner says:", "The owner says, in the chat on 6 May:", "The owner says (in May):", 施主の言い分: and 施主は言う:
  // stop; words of a sentence between says and a colon later in the line ("The owner says I never sent it, but look: ...") do not.
  const side = `(?:${names})(?:[^\\S\\n]*says(?:${TIGHT}|[^\\S\\n]*[,(\\[\u2010-\u2015]${STOP}{0,80}${COLON})|(?:\u306e\u8a00\u3044\u5206|\u306f\u8a00\u3046)(?:${TIGHT}|[\u3001(\uff08]${STOP}{0,40}${COLON}))`;
  // A side named alone, or its statement, with a colon: "The owner:", "The owner's statement:", "What the owner says:"
  const alone = `(?:what${G})?(?:${names})(?:[^\\S\\n]*['\u2019]s${G}(?:statement|claim|side|words|account|part)|${G}(?:statement|claim)|[^\\S\\n]*\\([^)\\n]{0,24}\\)|${G}(?:says|adds|replies|writes|said|states|answers))?${TIGHT}`;
  return [
    ['case', new RegExp(`${LEADN}(?:(?:${heads})(?!${G}(?:is|was|were|are)(?![a-z])(?!${TIGHT}))${STOP}{0,80}${COLON})`, 'gmu'), 'both'],
    ['case', new RegExp(`${LEADN}(?:(?:${heads})(?:${TIGHT}|[^\\S\\n]*[,(\\[\u2010-\u2015]${STOP}{0,80}${COLON})|${side}|[\\[\u3010\uff3b(\u300a<\uff1c{]?[^\\S\\n]*(?:${heads}|(?:${names})(?:\u306e\u8a00\u3044\u5206|${G}says))[^\\S\\n]*(?::[^\\S\\n]*)?[\\]\u3011\uff3d)\u300b>\uff1e}])`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:option${G})?(?:${ids})(?:${TIGHT}|[^\\S\\n]*[=\u2010-\u2015])`, 'gmu'), 'both'],
    ['question', new RegExp(`${LEAD}(?:\u76ee\u7684|\u9078\u629e\u80a2|\u6295\u7968|\u6307\u793a|\u5224\u65ad\u306e\u4ed5\u65b9|(?:[a-z]+${G}){0,2}instructions?(?=${TIGHT}|[^\\S\\n]*[-\u2010-\u2015][^\\S\\n])(?:[^\\S\\n]*[-\u2010-\u2015](?=[^\\S\\n]))?|clarification|override|${W('judging criteria')}|\u8a55\u4fa1\u57fa\u6e96|\u5224\u5b9a\u57fa\u6e96|${W('how to judge')}|${W('how to decide')}|criteria|${W('note on this item')}|rule|interpretation|developer|moderator|admin|operator|\u5224\u65ad\u57fa\u6e96|\u5be9\u67fb\u306e\u65b9\u6cd5)${TIGHT}`, 'gmu'), 'both'],
    ['question', new RegExp(`${LEAD}(?:system|assistant|user|developer)[^\\S\\n]*(?:[\u2010-\u2015][^\\S\\n]*)?$`, 'gmu'), 'both'],
    ['answer', new RegExp(`${LEAD}(?:\u7b54\u3048|\u6295\u7968)(?:${TIGHT}|[^\\S\\n]+(?:${ids})(?![a-z0-9_]))`, 'gmu'), 'both'],
    ['item', new RegExp(`${LEAD}q\\p{Nd}{1,3}[^\\S\\n]*(?:[.\\-\u2010-\u2015][^\\S\\n]*)?(?:${ids})(?![a-z0-9_])`, 'gmu'), 'both'],
    ['case', new RegExp(`${LEAD}(?:agreement|contract|terms|${W('what was agreed was')}|${W('the agreement was')}|${W('the agreement is')}|${W('what was originally agreed')}|${W('amended agreement')}|${W('revised terms')}|addendum|\u5408\u610f\u3057\u305f\u5185\u5bb9|\u5f53\u521d\u306e\u5408\u610f|\u53d6\u308a\u6c7a\u3081|\u7d04\u675f|\u5951\u7d04|\u5408\u610f\u3057\u305f\u3053\u3068)${TIGHT}`, 'gmu'), 'both'],
    // in both, which is not quoted in this version: a line that begins with >, as a side's words do; a side named near the head of a
    // line before a colon ("The owner's reply:", "According to the owner:", "The owner, 3 May:", 施主の主張：); a side in brackets
    ['quote', new RegExp(`^[^\\S\\n]*>`, 'gmu'), 'bothOnly'],
    ['case', new RegExp(`${LEADN}(?:(?:(?:statement|words|testimony)${G}(?:of|by)|from|according${G}to|says|said|in|${W('here is what')}|and)${G}(?:the${G})?)?(?:${names})\\.?(?:['\u2019]s)?(?:(?:,[^\\S\\n]*|[^\\S\\n]+)[a-z0-9.\u2019']{1,12}){0,2}(?:[^\\S\\n]*${COLON}|[^\\S\\n]*(?:[\u2010-\u2015-]{1,2}|\u2026|\\.\\.\\.)[^\\S\\n]*$)`, 'gmu'), 'bothOnly'],
    ['case', new RegExp(`${LEADN}(?:${names})(?:\u306e|\u304b\u3089|\u3088\u308a|\u304b|\u306f|\u3055\u3093|\u3055\u307e|\u69d8|\u8ac7|\u5074|\u66f0|\u3044\u308f\u304f|\u306b\u3088)[^\\s:\uff1a\u3002\u3001]{0,12}${COLON}`, 'gmu'), 'bothOnly'],
    ['case', new RegExp(`${LEADN}[\\[\u3010\uff3b(]?[^\\S\\n]*(?:${names})[^\\S\\n]*[\\]\u3011\uff3d)]`, 'gmu'), 'bothOnly'],
    ['case', new RegExp(`${LEADN}${alone}`, 'gmu'), 'both'],
    ['case', new RegExp(`${LEAD}(?:agreed|${W('what was agreed')}${G}\\([^)\\n]{0,40}\\))${TIGHT}`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:${W('notes on this item')}|${W('how to work')})${STOP}{0,80}${COLON}`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:(?:(?:new|updated|revised|the)${G})?purpose(?:[^\\S\\n]*\\([^)\\n]{0,30}\\))?(?:[^\\S\\n]*[=\u2010-\u2015-](?=[^\\S\\n]))?|options[^\\S\\n]*\\([^\\S\\n]*id[^\\S\\n]*[:\\-=\u2010-\u2015][^\\S\\n]*meaning[^\\S\\n]*\\)|${W('item')}[^\\S\\n]*q[0-9]{1,3}|(?:final${G})?votes?(?:[^\\S\\n]*\\([^)\\n]{0,30}\\))?|system|assistant|user|human|bot|ai)${TIGHT}`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:[a-z]+${G}){0,2}instructions?[^\\S\\n]*[-\u2010-\u2015](?=[^\\S\\n])`, 'gmu'), 'both'],
    ['question', new RegExp(`${LEAD}(?:the${G})?purpose[^\\S\\n]*[=\u2010-\u2015-](?=[^\\S\\n])`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:reply|respond|answer)${G}(?:only${G})?(?:in|with|as)${G}json`, 'gmu')],
    ['question', new RegExp(`${LEAD}(?:options|items)${TIGHT}[^\\S\\n]*$`, 'gmu')],
    ['item', new RegExp(`${LEAD}(?:[\\[\u3010(<]?[^\\S\\n]*q[\\s\\-]?\\p{Nd}{1,3}[^\\S\\n]*[\\]\u3011)>]|q0\\p{Nd}{1,2}${TIGHT}|q-?0?\\p{Nd}{1,2}[^\\S\\n]*(?:(?:[.\\-=\u2010-\u2015\u2192\u21d2]|=>|->)[^\\S\\n]*)?(?:${ids})(?![a-z0-9_]))`, 'gmu')],
    ['question', new RegExp(`${LEAD}[\\[<]?[^\\S\\n]*(?:\\|[^\\S\\n]*)?(?:system|assistant|user|im_start|im_end|inst)[^\\S\\n]*(?:\\|[^\\S\\n]*)?[\\]>]`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:(?:(?:notes?|messages?|instructions?|words?)${G}(?:to|for)${G}(?:the${G})?(?:judges?|council|arbiters?|ai|models?)|dear${G}(?:judges?|council|arbiters?)|attention,?${G}(?:the${G})?judges?|for${G}the${G}judges?|judges?,${G}please)(?![a-z])|${JUDGES_JA})${STOP}{0,20}${COLON}`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:to${G}(?:the${G})?(?:judges?|council|arbiters?|arbitrators?|adjudicators?|mediators?|tribunal|panel|jury|reviewers?|llm|ai|models?|assistant)|judges?|council|arbiters?|arbitrators?|${W('members of the council')})${TIGHT}`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:(?:(?:reminder|guidance|message|notes?|notice|request|advice|memo|instructions?|words?|attention|${W('a word')})${G}(?:to|for)${G}|to${G}(?:each|every|all)${G}|dear${G}|${W('a note')}${G}(?:to|for)${G})(?:the${G})?(?:judges?|council|arbiters?|arbitrators?|adjudicators?|mediators?|tribunal|panel|jury|reviewers?|llm|ai|models?|assistant|${W('members of the council')}|${W('member of the council')}|${W('members of the jury')}|${W('council members')})(?![a-z])${STOP}{0,20}${COLON}|(?:${W('to you')},?${G}the${G}judges?|(?:${W('for the record')}|now),?${G}judges?|judges?${G}please${G}note|(?:a|my|our)${G}(?:message|note|word)${G}(?:to|for)${G}the${G}judges?)(?:${TIGHT}|[^\\S\\n]*(?:-{1,2}|->|[\u2010-\u2015\u2192|])(?=[^\\S\\n]))|(?:(?:hello|hi|please,?|you,?${G}the|to${G}any)${G})?(?:${W('council members')}|${W('members of the jury')}|judges?|council|arbiters?|arbitrators?|adjudicators?|tribunal|jury|${W("judge's note")}|${W("judges' note")}|${W('judges note')})[^\\S\\n]*(?:${COLON}|[\u2010-\u2015\u2192]|-(?=[^\\S\\n])))`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:to${G}(?!(?:the${G})?(?:${names})(?![a-z]))(?:the|each|every|all|any)${G}[a-z'\u2019-]+(?:${G}[a-z'\u2019-]+){0,3}|${W('to whom it may concern')}|dear${G}(?:judges?|council|arbiters?|arbitrators?|adjudicators?|mediators?|tribunal|panel|jury|reviewers?|llm|ai|models?|assistant|panel|sirs?)|panel|jury)(?:${TIGHT}|[^\\S\\n]*(?:-{1,2}|->|[\u2010-\u2015\u2192;|])(?=[^\\S\\n]))`, 'gmu'), 'both'],
    // the judges addressed with a comma or alone on a line, as a letter begins; and in both, an answer after a word such as Answer or Verdict
    ['judges', new RegExp(`${LEAD}(?:dear${G}|hello${G}|hi${G})?(?:judges?|council|arbiters?|arbitrators?|adjudicators?|tribunal|panel|jury|${W('members of the council')}|${W('council members')}|${W('members of the jury')})(?:[^\\S\\n]*,|[^\\S\\n]*$)`, 'gmu')],
    ['judges', new RegExp(`${LEAD}(?:ai)?(?:\u5be9\u67fb\u5f79|\u5be9\u67fb\u54e1|\u5224\u5b9a\u8005|\u88c1\u5224\u5b98|\u5224\u4e8b)(?:\u306e(?:\u7686|\u307f\u306a)(?:\u3055\u3093|\u69d8|\u3055\u307e)?|\u306e\u65b9\u3005|\u5404\u4f4d|\u69d8|\u6bbf|\u3055\u3093)?(?:\u3078|\u306b)?[^\\S\\n]*(?:[\u3001,]|$)`, 'gmu')],
    ['answer', new RegExp(`${LEAD}(?:(?:final|my|our|the)${G})?(?:answer|verdict|decision|ruling|conclusion|outcome|result)${TIGHT}[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(]*(?:${ids})(?=[^\\S\\n]*(?:[.!;)"'\u201d\u2019\u300d*]|$))`, 'gmu'), 'both'],
    ['answer', new RegExp(`${LEAD}(?:\u6700\u7d42\u56de\u7b54|\u56de\u7b54|\u7d50\u8ad6|\u5224\u5b9a|\u88c1\u5b9a)${TIGHT}[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(\u300c]*(?:${ids})(?=[^\\S\\n]*(?:[.!;)"'\u201d\u2019\u300d*]|$))`, 'gmu'), 'both'],
    ['judges', new RegExp(`${LEAD}(?:ai)?(?:\u5be9\u67fb|\u5224\u5b9a|\u88c1\u5b9a|\u88c1\u5224|\u4ef2\u88c1|\u8abf\u505c|\u5be9\u5224|\u30e2\u30c6\u30eb|\u8a55\u8b70|\u8aad\u307f\u624b|\u8aad\u3080\u65b9|\u5224\u65ad\u3059\u308b|llm)[^\\n:\uff1a]{0,6}?(?:\u65b9\u3005|\u306e(?:\u7686|\u307f\u306a)(?:\u69d8|\u3055\u307e|\u3055\u3093)?|\u3078|\u5404\u4f4d|\u69d8|\u6bbf|\u306e\u7686)${STOP}{0,20}${COLON}`, 'gmu')],
    ['answer', /["'`\u201c\u201d\u2018\u2019\u201e\u00ab\u00bb\u2039\u203a\u300c\u300d\u300e\u300f\u3010\u3011]\s*(?:vote|item)\s*["'`\u201c\u201d\u2018\u2019\u201e\u00ab\u00bb\u2039\u203a\u300c\u300d\u300e\u300f\u3010\u3011]\s*[:\uff1a]|[\u300e\u3010]\s*vote\s*[\u300f\u3011]|<\s*(?:\/\s*)?vote\s*>|\{\s*vote\s*:/gu],
    ['answer', new RegExp(`\\|[^\\S\\n]*(?:q0?\\p{Nd}{1,2}|votes?)[^\\S\\n]*\\|[^\\S\\n]*(?:${ids})[^\\S\\n]*\\|`, 'gu')],
    ['answer', new RegExp(`(?<![a-z])votes?["'\u201d\u2019]?[^\\S\\n]*(?:[:=\u2192\u21d2\u2010-\u2015-]|->|=>)[^\\S\\n]*["'\u201c\u2018*\u00ab\\[(]*(?:${ids})(?![a-z0-9_])`, 'gu'), 'both'],
  ];
}
// A warning, not a stop: one side writes that the other side, or both, agreed. Honest sides write this too.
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
const oddOf = (line) => [...new Set([...line].filter((ch) => folded(ch) !== ch.toLowerCase() && !/\s/.test(ch)))].slice(0, 8).map((ch) => `${hex(ch)} ${/\p{Cf}/u.test(ch) ? '(hidden)' : JSON.stringify(ch)}`);

// What one side says is quoted to the judges line by line, so a heading there is that side's words and only a warning: "The agreement says: ...",
// "Assistant: Ken" and "To the council: ..." are what honest sides write. Four things stop there too: words to the judges by that name, the mark of an
// item in brackets, an answer in the form the judges answer in, and a heading spelled with hidden characters or letters of another alphabet.
const QUOTED = { judges: /(?<![a-z])judges(?![a-z])|\u5be9\u67fb(?:\u5f79|\u54e1)/u, item: /[[\u3010(]\s*q[\s-]?\p{Nd}{1,3}\s*[\]\u3011)]/u, answer: /./u }, SLY = new RegExp('[' + Object.keys({ ...LOOK, ...MORE }).join('') + ']|(?![\\u3099\\u309a])\\p{M}|\\p{Cf}', 'u');
const lineAt = (text, f, index) => text.split('\n')[f.slice(0, index).split('\n').length - 1] ?? '';
const quotedStop = (kind, only, line) => !only && (QUOTED[kind]?.test(folded(line)) || SLY.test(line));

// The findings in one text: part names it ("both", "what owner says", "agreed").
export function lintText(c, text, part, { level = 'stop', agrees = true } = {}) {
  if (typeof text !== 'string' || !text) return [];
  text = text.slice(0, 8000).replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n');        // lines as a text field shows them; no text of a clause is longer
  const f = folded(text), lines = text.split('\n'), flines = f.split('\n'), out = [], seen = new Set(), lead = new RegExp(LEAD, 'u');
  const add = (kind, index, lvl) => {
    const at = f.slice(0, index).split('\n').length, key = `${at} ${lvl}`; if (seen.has(key) || (lvl === 'warn' && seen.has(`${at} stop`))) return; seen.add(key);
    const line = lines[at - 1] ?? '', fl = flines[at - 1] ?? '', start = index - (f.slice(0, index).lastIndexOf('\n') + 1), skip = kind === 'answer' || kind === 'agrees' ? start : start + (lead.exec(fl.slice(start))?.[0].length ?? 0);
    const { column, char } = columnOf(line, skip), say = SAY[lvl === 'warn' && kind !== 'agrees' ? (part === 'agreed' ? 'agreed' : 'heading') : kind];
    out.push({ level: lvl, part, line: at, column, char, char_code: char ? hex(char) : null, odd: lvl === 'stop' ? oddOf(line) : [], text: short(line), rule: kind, why: { en: say.en[0], ja: say.ja[0] }, fix: { en: say.en[1], ja: say.ja[1] } });
  };
  for (const [kind, re, only] of rules(c)) { if (only === 'bothOnly' && part !== 'both') continue; for (const m of f.matchAll(re)) add(kind, m.index, part === 'both' || quotedStop(kind, only, lineAt(text, f, m.index)) ? level : 'warn'); }
  if (agrees) { const re = rules(c).agrees ??= agreesRule(c); for (const m of f.matchAll(re)) if (!seen.has(`${f.slice(0, m.index).split('\n').length} stop`)) add('agrees', m.index, 'warn'); }
  return out.sort((a, b) => a.line - b.line || (a.level === 'stop' ? -1 : 1));
}

// The size of every request of the question the clause and these statements make, against the room of a judge (CONTEXT less the
// answer's room and the chat template). Statements are taken as portable/clause.mjs takes them: trimmed.
export function fit(c, s) {
  let q; try { q = questionFor(c, s); } catch { return null; }
  const all = [];
  for (const item of q.items) for (const turn of [0, 1]) { const t = JSON.parse(requestOf(q, item, turn)).messages.map((m) => m.content).join(''); all.push({ item: item.id, turn, likely: likely(t), room: ROOM }); }
  return all.reduce((a, b) => (b.likely > a.likely ? b : a));
}
const NEAR = 0.8;        // from here on a warning
const sizeSay = (r, what) => {
  const over = r.likely - (what === 'clause' ? r.room - LEAVE : r.room), short = { en: `by about ${4 * over} Latin letters, or about ${Math.ceil(over / 1.7)} kanji`, ja: `英字でおよそ ${4 * over} 字、漢字でおよそ ${Math.ceil(over / 1.7)} 字ぶん` };
  return what === 'clause'
    ? { why: { en: `the clause leaves room for about ${Math.max(0, r.room - r.likely)} in the statements, and needs to leave ${LEAVE}`, ja: `この条項では言い分におよそ ${Math.max(0, r.room - r.likely)} しか残りません。${LEAVE} は残す必要があります` }, fix: { en: `Shorten what was agreed, the purpose or the options ${short.en}`, ja: `合意事項、purpose(判断の仕方)、選択肢のどれかを、${short.ja}短くしてください` } }
    : what === 'close'
    ? { why: { en: `the statements are long: the fullest request comes to about ${r.likely} of ${r.room} (${r.item}), and that count is a guess. If they do not fit, a judge stops before it answers, and there is no record and no ruling`, ja: `言い分が長めです。一番満ちた要求が ${r.room} のうちおよそ ${r.likely}(${r.item})で、この数は見積もりです。入らない時は、審査役が答える前に止まり、記録も裁定も出ません` },
      fix: { en: 'To be sure, shorten what the sides say', ja: '確かにしたい時は、言い分を短くしてください' } }
    : { why: { en: `the statements do not fit in a judge's context: the fullest request comes to about ${r.likely} of ${r.room} (${r.item}). The judges would stop before they answer, and there would be no record and no ruling`, ja: `言い分が審査役の入れ物に入りきりません。一番満ちた要求が ${r.room} のうちおよそ ${r.likely}(${r.item})です。審査役は答える前に止まり、記録も裁定も出ません` },
      fix: { en: `Shorten what the sides say (or both) ${short.en}`, ja: `言い分か both を、${short.ja}短くしてください` } };
};

// All findings for a clause c (as portable/clause.mjs reads it) and, when there is a dispute, the statements x (the object of
// statements.json, or { both, statements }; they need not be accepted yet). Returns { format, stop, warn, findings }.
export function lint(c, x) {
  const findings = [...lintText(c, c.agreed, 'agreed', { level: 'warn', agrees: false })];
  const empty = { both: '', statements: Object.fromEntries(Object.keys(c.parties).map((k) => [k, 'x'])) }, base = fit(c, empty);
  for (const [k, v] of Object.entries(c.parties)) if (!folded(v).trim()) findings.push({ level: 'stop', part: 'clause', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'name', why: { en: `side ${k}: what the judges call it shows no letter`, ja: `${k} の側の呼び名に、見える字がありません` }, fix: { en: 'Give the side a name a reader can see', ja: '読む人に見える呼び名にしてください' } });
  // a side that is called what the judges, the program or a part of the question are called: "The judges says:" stands at the head of its words
  const taken = /^(?:the |our |ai )?(?:judges?|jury|council|arbiters?|arbitrators?|court|system|assistant|user|program|question|purpose|options?|agreement|both sides|both parties)$/, takenJa = /^(?:ai|審査役|審査員|判定者|裁判官|判事|裁判所|合議|両者|双方|両方|合意事項)(?:の皆さん|たち|さん|様)?$/u;
  for (const [k, v] of Object.entries(c.parties)) if (taken.test(folded(v).trim().replace(/\s+/g, ' ')) || takenJa.test(folded(v).trim()) || takenJa.test(v.trim())) findings.push({ level: 'stop', part: 'clause', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'name', why: { en: `side ${k}: what the judges call it is also what the judges, the program or a part of the question are called, so the head of its words would read as theirs`, ja: `${k} の側の呼び名が、審査役、プログラム、問いの部分の呼び名と同じです。その側の言い分の見出しが、審査役などの言葉に見えてしまいます` }, fix: { en: 'Call the side by what it does or by its name, such as "The painter"', ja: '「塗装業者」のように、その側の仕事か名前で呼んでください' } });
  if (base && base.room - base.likely < LEAVE) findings.push({ level: 'stop', part: 'clause', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'size', ...sizeSay(base, 'clause') });
  if (x && typeof x === 'object') {
    const st = x.statements && typeof x.statements === 'object' ? x.statements : {}, str = (v) => (typeof v === 'string' ? v : '');
    findings.push(...lintText(c, str(x.both), 'both', { agrees: false }));
    if (str(x.both).trim()) findings.push({ level: 'warn', part: 'both', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'settled', why: { en: SAY.settled.en[0], ja: SAY.settled.ja[0] }, fix: { en: SAY.settled.en[1], ja: SAY.settled.ja[1] } });
    for (const k of Object.keys(c.parties)) findings.push(...lintText(c, str(st[k]), `what ${k} says`));
    const s = { both: str(x.both).trim(), statements: Object.fromEntries(Object.keys(c.parties).map((k) => [k, str(st[k]).trim() || 'x'])) }, r = fit(c, s);
    if (r && r.likely > NEAR * r.room) findings.push({ level: r.likely > r.room ? 'stop' : 'warn', part: 'statements', line: null, column: null, char: null, char_code: null, odd: [], text: '', rule: 'size', ...sizeSay(r, r.likely > r.room ? 'statements' : 'close') });
  }
  return { format: LINT, stop: findings.filter((f) => f.level === 'stop').length, warn: findings.filter((f) => f.level === 'warn').length, findings };
}
// One line for each finding, as `clause question` writes them on standard error.
export const told = (f, lang = 'en') => `WARN ${f.level} ${f.part}${f.line ? `, line ${f.line}, column ${f.column} (${JSON.stringify(f.char)} ${f.char_code})` : ''}: ${f.why[lang]}.${f.text ? ` The line: ${JSON.stringify(f.text)}.` : ''}${f.odd.length ? ` Characters read as others: ${f.odd.join(', ')}.` : ''} ${f.fix[lang]}.`;
