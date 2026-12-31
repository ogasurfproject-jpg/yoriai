// SPDX-License-Identifier: Apache-2.0
// What the page says, in English and in Japanese. build.mjs writes the fixed parts into index.html and ja.html; app.mjs takes the rest.
// The refusals themselves come from portable/clause.mjs in English; JA_REFUSAL says the ones a person meets most often in Japanese.

export const EN = {
  lang: "en", other: "ja.html", other_name: "日本語",
  title: "Agree now how a dispute will be decided. YORIAI",
  desc: "Write down with the other side how a dispute about your agreement will be decided, and by which open AI judges. Everything is worked out in this page; nothing you type leaves it.",
  brand: "Contract clause",
  h1: "Agree now how a dispute will be decided.",
  lede: "Before you sign, write down with the other side what you agreed, what will be asked if you disagree, and what follows from each answer. Four small open AI models answer, and both sides can work out the same ruling on their own computers.",
  honest_h: "What this is not",
  honest: [
    "It is not a court and not arbitration. A ruling binds nobody unless you both agree that it does.",
    "It does not look into facts. The judges read only what both sides wrote, and what only one side says is a claim, not a fact.",
    "The judges make mistakes, and often come to no decision. In two trials, each of 60 questions with a known answer, the small four decided 39 and 35, and 28 and 32 of those were right. The larger four decided 48 of the second 60, and 45 of those were right.",
    "If money or rights depend on it, ask a lawyer.",
    "Do not use it for a decision about a person, such as a job, a loan, a home or a place at school.",
  ],
  private: "Nothing you type or open leaves this page: it has no server to send to, and the browser is told not to connect anywhere. No cookies, no analytics, no fonts from elsewhere.",
  s1_h: "Write the clause", s1_p: "Fill in each part. The page says at once what would be refused. When everything holds, you get the fingerprint of the clause (64 characters) and the file clause.json. Both sides keep the same file; the fingerprint shows that it is the same.",
  f_title: "Title", f_title_hint: "Leave it empty if you may want to ask through GitHub (step 3).",
  f_side1: "First side", f_side2: "Second side", f_side_hint: "What the judges call each side, such as The buyer.",
  f_agreed: "What was agreed", f_agreed_hint: "The promise itself, as precisely as you can: who does what, by when, and how it is shown.",
  f_question: "What is asked if you disagree", f_question_hint: "One question, such as Did the painter keep what was agreed?",
  f_purpose: "How to judge", f_purpose_hint: "What counts and what does not.",
  opts_legend: "The answers, and what follows from each", opts_hint: "2 to 8 answers. Each has a short name in small letters, what it means, and what follows.",
  opt_id: "Short name", opt_means: "What it means", opt_then: "What follows",
  opt_add: "Add an answer", opt_remove: "Take this answer away",
  f_undecided: "If the judges come to no decision", f_undecided_hint: "What both sides do then, such as ask an inspector they both name.",
  judges_legend: "Judges",
  judges_small: "Four small judges (Mistral AI, IBM, Alibaba, Google; about 2 to 3.5 GB each)",
  judges_large: "Four larger judges (about 5 to 9 GB each; slower, and only with npx)",
  optional: "(may stay empty)",
  todo: "Still to fill in: ", refused: "This would be refused: ",
  plain: ({ tabs, hidden, tags, breaks }) => `Pasted text is made plain in the file: ${[tabs && `tabs made spaces: ${tabs}`, breaks && `other marks for the end of a line or a page made line ends: ${breaks}`, hidden && `characters that show nothing left out: ${hidden}`, tags && `marks such as <s> or [IMG], which a judge's program could take for its own, with a space put in: ${tags}`].filter(Boolean).join("; ")}.`,
  ok_clause: "The clause holds.", fp: "Fingerprint of the clause",
  save_clause: "Save clause.json", copy: "Copy the fingerprint", copied: "Copied.", show_file: "Show the file",
  s2_h: "Read a clause you were sent", s2_p: "Open the clause.json the other side sent you. The page reads it as npx yoriai clause read does, and says it in words. Compare the fingerprint with the one the other side gave you in another way, such as in the signed contract.",
  open_clause: "Open clause.json",
  r_parties: (title, parties, n) => `${title || "A clause"}: ${parties.join(" and ")}, ${n} judges.`,
  r_if: (k) => `If the answer is ${k}:`, r_none: "If the judges come to no decision:",
  r_judges: "The judges",
  j_known: "the judge this program knows by that name",
  j_unknown: "not one of the judges this program knows: check where it comes from",
  j_other: (p) => `NOT the judge this program knows by that name: its ${p} is another`,
  r_raw: "What npx yoriai clause read says",
  bad_file: "This file is refused: ",
  s3_h: "If you disagree", s3_p: "Each side writes what it says. The page makes statements.json and question.json; then the judges are asked in your browser, on a computer with Node.js, or through GitHub.",
  s3_none: "Write a clause in step 1 or open one in step 2 first.",
  s3_using: (fp, from) => `For the clause ${fp.slice(0, 16)}… (${from}).`, from1: "written in step 1", from2: "opened in step 2",
  f_both: "What both sides say", f_both_hint: "What neither side disputes. It may stay empty.",
  f_says: (name) => `What ${name} says`, f_says_hint: "Only this side's own words. A line that looks like a part of the case is refused.",
  ok_statements: "The statements hold.", ok_look: "The statements hold. Before anybody is asked, both of you read what is shown in red under the fields.", save_statements: "Save statements.json", save_question: "Save question.json",
  run_h: "Ask the judges on your computer",
  run_p: "With Node.js 24 installed, put clause.json and statements.json in one folder and type this line there. The judges are downloaded once (about 10 GB for the small four) and run on your computer; nothing is sent anywhere. It takes about half an hour. Each side can do it, and both get the same ruling.json, byte for byte.",
  ask_h: "Or ask them in your browser", ask_href: "ask.html", ask_link: "The page that asks the judges",
  ask_p: "Without installing anything: another page fetches the four small judges from their makers on Hugging Face and runs them in the browser. It needs a computer, not a phone. What you wrote stays in the browser, and the ruling.json is the same one.",
  issue_h: "Or ask through GitHub",
  issue_p: "On GitHub, the form Ask the council asks the same small four judges on GitHub's machines, and the answer comes as a comment with the record. Everything you write there is public: leave out names and anything private.",
  issue_yes: "The form makes exactly the question of your clause. Copy each part into the field of the same name:",
  issue_no: "The form cannot make the question of this clause, so its record would not fit:",
  issue_title: "it has a title (the form has none)", issue_large: "it names the larger judges (the form asks the small four)", issue_dash: "a text holds a line of three dashes, which the form reads as a new item", issue_other: "the form would read it otherwise",
  issue_link: "Open the form on GitHub",
  s4_h: "Check a ruling", s4_p: "Open the four files. The page works out whether the ruling follows from the clause, the statements and the record, as npx yoriai clause --check does. It does not run the judges, so it cannot say whether the answers in the record are their real answers.",
  f_clause_file: "clause.json", f_statements_file: "statements.json", f_record_file: "record.json", f_ruling_file: "ruling.json",
  check_btn: "Check", check_need: "Open all four files first.",
  follows: "The ruling follows from the clause, the statements and the record.",
  follows_n: (n) => `None of the ${n} answers in the record was asked again here: this page does not run the judges, so the answers may be made up. To ask them again on a computer with Node.js 24:`,
  differs: "This is not the ruling that follows from the clause, the statements and the record.",
  council_differs: "The record does not hold: ",
  decided: (k, o) => `Decided: ${k}. ${o}`, undecided: (o) => `Not decided. ${o}`,
  r_check_raw: "What npx yoriai clause --check says",
  src: "The code of this page", spec: "The rules of a clause (CLAUSE.md)",
};

export const JA = {
  lang: "ja", other: "./", other_name: "English",
  title: "もめた時の決め方を、先に決めておく。 YORIAI",
  desc: "約束でもめた時に、何をどの AI の審査役に聞いて決めるかを、相手と先に書いておく頁です。計算はこの頁の中だけで行い、入れた文は外に出ません。",
  brand: "契約の条項",
  h1: "もめた時の決め方を、\n先に決めておく。",
  lede: "結ぶ前に、何を約束したか、もめたら何を聞くか、答えごとにどうなるかを、相手と一緒に書いておきます。公開の小さな AI 4 体が答え、両方の側が自分のパソコンで同じ裁定を出せます。",
  honest_h: "これは何でないか",
  honest: [
    "裁判でも仲裁でもありません。裁定に従うと両方が決めない限り、誰も縛りません。",
    "事実は調べません。審査役が読むのは両方が書いた文だけで、片方だけが言う事は主張であって事実ではありません。",
    "審査役は間違えます。決めきれない事もよくあります。答えの分かっている 60 問の試しを 2 回して、小さい 4 体が決めたのは 39 問と 35 問、そのうち正しかったのは 28 問と 32 問でした。大きい 4 体は、2 回目の 60 問のうち 48 問を決めて、45 問が正しい答えでした。",
    "お金や権利が掛かるなら、弁護士に聞いてください。",
    "人についての決定(採用、貸付、住まい、入学など)には使わないでください。",
  ],
  private: "入れた文も開いたファイルも、この頁の外には出ません。送る先のサーバーが無く、ブラウザにもどこにも繋がないよう伝えてあります。Cookie、アクセス解析、外の字体もありません。",
  s1_h: "約束を書く", s1_p: "それぞれの欄を埋めてください。初めに入っているのは英語の見本です。日本語でも書けますが、審査役の正しさを試したのは英語の問いだけです。断られる所があれば、その場で言います。全部が通ると、条項の指紋(64 字)と、clause.json というファイルが出ます。両方の側が同じファイルを持ち、同じ物である事は指紋で分かります。",
  f_title: "題", f_title_hint: "GitHub で頼む道(段 3)を使うかもしれないなら、空のままにしてください。",
  f_side1: "1 つ目の側", f_side2: "2 つ目の側", f_side_hint: "審査役がその側を何と呼ぶか。英語の文の中で読まれるので、The buyer のような英語が無難です。",
  f_agreed: "何を約束したか", f_agreed_hint: "約束そのものを、できるだけ正確に。誰が、何を、いつまでに、どう示すか。",
  f_question: "もめた時に何を聞くか", f_question_hint: "問いを 1 つ。例: Did the painter keep what was agreed?",
  f_purpose: "どう判断するか", f_purpose_hint: "何を数え、何を数えないか。",
  opts_legend: "答えと、答えごとにどうなるか", opts_hint: "答えは 2〜8 個。それぞれに小文字の英字の短い名、意味、どうなるかを書きます。",
  opt_id: "短い名", opt_means: "意味", opt_then: "どうなるか",
  opt_add: "答えを足す", opt_remove: "この答えを除く",
  f_undecided: "審査役が決めきれない時", f_undecided_hint: "その時に両方がする事。例: 両方が選んだ検査の人に頼み、費用は折半する。",
  judges_legend: "審査役",
  judges_small: "小さい 4 体(Mistral AI、IBM、Alibaba、Google。1 体 2〜3.5 GB ほど)",
  judges_large: "大きい 4 体(1 体 5〜9 GB ほど。遅く、npx だけで使えます)",
  optional: "(空でもよい)",
  todo: "まだ書いていない所: ", refused: "このままでは断られます: ",
  plain: ({ tabs, hidden, tags, breaks }) => `貼り付けた文は、ファイルの中では次のように直してあります。${[tabs && `空白に替えたタブ: ${tabs}`, breaks && `普通の改行に替えた、別の種類の改行や改ページ: ${breaks}`, hidden && `取り除いた、目に見えない文字: ${hidden}`, tags && `審査役のプログラムが自分の印と取り違えかねない印(<s> や [IMG] など)の中に入れた空白: ${tags}`].filter(Boolean).join("、")}。`,
  ok_clause: "条項は通ります。", fp: "条項の指紋",
  save_clause: "clause.json を保存", copy: "指紋を写す", copied: "写しました。", show_file: "ファイルの中身を見る",
  s2_h: "相手の条項を読む", s2_p: "相手から届いた clause.json を開いてください。npx yoriai clause read と同じように読み、人の言葉で示します。指紋は、署名した契約書など別の道で相手から聞いた物と比べてください。",
  open_clause: "clause.json を開く",
  r_parties: (title, parties, n) => `${title || "題の無い条項"}: ${parties.join(" と ")}、審査役 ${n} 体。`,
  r_if: (k) => `答えが ${k} なら:`, r_none: "審査役が決めきれない時:",
  r_judges: "審査役",
  j_known: "このプログラムがその名で知っている審査役です",
  j_unknown: "このプログラムが知らない審査役です。どこから来た物か確かめてください",
  j_other: (p) => `このプログラムがその名で知っている審査役ではありません(${p} が違います)`,
  r_raw: "npx yoriai clause read が出す文",
  bad_file: "このファイルは断られます: ",
  s3_h: "もめた時", s3_p: "両方の側が言い分を書きます。頁が statements.json と question.json を作ります。審査役には、ブラウザー、Node.js の入ったパソコン、GitHub のどれかで聞きます。",
  s3_none: "先に、段 1 で条項を書くか、段 2 で条項を開いてください。",
  s3_using: (fp, from) => `条項 ${fp.slice(0, 16)}… について(${from})。`, from1: "段 1 で書いた物", from2: "段 2 で開いた物",
  f_both: "両方が認める事", f_both_hint: "どちらも争わない事。空のままでもかまいません。",
  f_says: (name) => `${name} の言い分`, f_says_hint: "その側の言葉だけを書きます。条項のほかの部分に見える行は断られます。",
  ok_statements: "言い分は通ります。", ok_look: "言い分は通ります。審査役に聞く前に、欄の下に赤で出ている所を、二人とも読んでください。", save_statements: "statements.json を保存", save_question: "question.json を保存",
  run_h: "自分のパソコンで審査役に聞く",
  run_p: "Node.js 24 を入れたパソコンで、clause.json と statements.json を 1 つのフォルダーに置き、そこでこの 1 行を打ちます。審査役は 1 度だけ取ってきて(小さい 4 体で 10 GB ほど)自分のパソコンで動かし、どこにも送りません。30 分ほど掛かります。どちらの側が打っても、同じ ruling.json が 1 byte まで同じに出ます。",
  ask_h: "ブラウザーの中で聞く", ask_href: "ask-ja.html", ask_link: "審査役に聞く頁を開く",
  ask_p: "何も入れずに使えます。別の頁が、小さい 4 体の審査役を作り手の置き場(Hugging Face)から取ってきて、ブラウザーの中で動かします。スマホではなくパソコン向けです。書いた物はブラウザーの外へ出ず、出てくる ruling.json は同じ物です。",
  issue_h: "GitHub で頼む",
  issue_p: "GitHub のフォーム「Ask the council」は、同じ小さい 4 体に GitHub のコンピューターで聞き、答えは記録つきのコメントで返ります。そこに書いた物はすべて公開されます。名前や人に見せない事は書かないでください。",
  issue_yes: "このフォームで、この条項の問いがそのまま作れます。各部分を、同じ名の欄に写してください:",
  issue_no: "このフォームでは、この条項の問いが作れません。記録が条項に合わなくなります:",
  issue_title: "題がある(フォームには題の欄がありません)", issue_large: "大きい審査役を選んでいる(フォームは小さい 4 体に聞きます)", issue_dash: "文の中に - を 3 つ並べた行があり、フォームはそこで項目が分かれたと読みます", issue_other: "フォームが別の形に読みます",
  issue_link: "GitHub でフォームを開く",
  s4_h: "裁定を照らす", s4_p: "4 つのファイルを開いてください。裁定が条項・言い分・記録から出る物かを、npx yoriai clause --check と同じように確かめます。審査役は動かさないので、記録の答えが本当に審査役の答えかまでは言えません。",
  f_clause_file: "clause.json", f_statements_file: "statements.json", f_record_file: "record.json", f_ruling_file: "ruling.json",
  check_btn: "照らす", check_need: "先に 4 つのファイルを全部開いてください。",
  follows: "この裁定は、条項・言い分・記録から出る物です。",
  follows_n: (n) => `記録の ${n} 個の答えは、ここでは 1 つも聞き直していません。この頁は審査役を動かさないので、答えが作り物の事もありえます。聞き直すには、Node.js 24 の入ったパソコンで:`,
  differs: "これは、条項・言い分・記録から出る裁定ではありません。",
  council_differs: "記録が成り立ちません: ",
  decided: (k, o) => `決定: ${k}。${o}`, undecided: (o) => `決まらず。${o}`,
  r_check_raw: "npx yoriai clause --check が出す文",
  src: "この頁のコード", spec: "条項の決まり(CLAUSE.md、英語)",
};

// what each part is called in a refusal of portable/clause.mjs, and the refusals people meet most, in Japanese; any other stays in English
const PART = [[/^judge (\d+): maker$/, "審査役 $1 の作り手"], [/^judge (\d+): url$/, "審査役 $1 の置き場"], [/^agreed$/, "何を約束したか"], [/^question$/, "何を聞くか"], [/^purpose$/, "どう判断するか"], [/^title$/, "題"], [/^undecided$/, "決めきれない時"], [/^option (\w+)$/, "答え $1 の意味"], [/^outcome (\w+)$/, "答え $1 の結果"], [/^both$/, "両方が認める事"], [/^what (.+) says$/, "$1 の言い分"]];
const part = (w) => { for (const [re, j] of PART) if (re.test(w)) return w.replace(re, j); return w; };
const at = (line) => (line ? `の ${line} 行目` : "");
export const JA_REFUSAL = [
  [/^.+: an id in small letters/, () => "側の名は、字か数字で始めて 60 字までにしてください。使えるのは字、数字、空白と . ' - です。"],
  [/^the two sides are called the same/, () => "2 つの側の名が同じか、見分けがつきません(大小、アクセント、形の似た字は同じと見ます)。"],
  [/^.+: what the judges call it mixes/, () => "側の名に、ラテン文字・キリル文字・ギリシャ文字が混じっています。1 つの体系の字だけにしてください。"],
  [/^(.+) has to be a text$/, (m) => `「${part(m[1])}」を書いてください。`],
  [/^(.+) is longer than (\d+) characters(?:: the question adds (\d+) characters of its own to it)?$/, (m) => `「${part(m[1])}」が長すぎます(${m[2]} 字まで${m[3] ? `。問いを組む時に ${m[3]} 字が足されます` : ""})。`],
  [/^(.+) holds half a character(?:, in line (\d+))?$/, (m) => `「${part(m[1])}」${at(m[2])}に壊れた字があります。`],
  [/^(.+) holds a control character(?:.*, in line (\d+)$)?/, (m) => `「${part(m[1])}」${at(m[2])}に制御文字があります(使えるのは改行だけです。タブと Windows の改行もここに入ります)。`],
  [/^(.+) holds a character that nobody sees \((U\+[0-9A-F]+)\)(?:, in line (\d+))?$/, (m) => `「${part(m[1])}」${at(m[3])}に見えない字(${m[2]})があります。`],
  [/^(.+) holds "(.*)", which judges read as a change of speaker(?:, in line (\d+))?$/, (m) => `「${part(m[1])}」${at(m[3])}に「${m[2]}」があります。審査役が話し手の替わり目と読む印なので使えません。`],
  [/^a question needs 2 to 8 options$/, () => "答えは 2〜8 個にしてください。"],
  [/^option id (\S*): small letters/, (m) => `答えの短い名「${m[1]}」は、小文字の英字で始め、小文字の英字・数字・_ だけにしてください。`],
  [/^option id (\S+) means that a judge did not vote$/, (m) => `「${m[1]}」は「票が無い」の意味に取られる語なので、答えの名には使えません。`],
  [/^outcomes has to say what follows from each option/, () => "答えごとに、どうなるかを書いてください。"],
  [/^(.+) holds a line that begins like a part of the case/, (m) => `「${part(m[1])}」に、条項の見出し(例 What was agreed:)のように始まる行があります。言い分の中に、ほかの部分のふりをする行は書けません。`],
  [/^the statements are about another clause/, () => "この言い分は、別の条項についての物です。"],
  [/is not UTF-8$/, () => "UTF-8 の文字ではありません。"],
];

// What portable/clause_lint.mjs finds, said under the field it is about: in the page's language first, then in the other. No finding
// holds a button back: a look stands in red, a warning in black.
const LINT_WORDS = {
  en: { look: "Read this before anybody is asked", warn: "Read this", line: (l, c) => `line ${l}, column ${c}`, quote: (t) => `The line: "${t}".`, odd: (o) => `Characters read as others: ${o}.`, end: "." },
  ja: { look: "審査役に聞く前に、二人とも読んでください", warn: "気を付けてください", line: (l, c) => `${l} 行目の ${c} 字目`, quote: (t) => `その行は「${t}」です。`, odd: (o) => `別の字と読まれる字: ${o}。`, end: "。" },
};
export function lintSaid(f, lang) {
  const w = LINT_WORDS[lang], end = (s) => (/[.。!?」)]$/.test(s) ? s : s + w.end), ja = lang === "ja";
  const head = f.line ? (ja ? `${w[f.level]}。${w.line(f.line, f.column)}: ` : `${w[f.level]}, ${w.line(f.line, f.column)}: `) : ja ? `${w[f.level]}。` : `${w[f.level]}: `;
  return [head + end(f.why[lang]), end(f.fix[lang]), f.text ? w.quote(f.text) : "", f.odd?.length ? w.odd(f.odd.join(", ")) : ""].filter(Boolean).join(ja ? "" : " ");
}
// the findings under one field, each in the page's language first and then in the other; the field is marked while one of them is a look
export function lintShow(box, findings, first, field, partOf) {
  const other = first === "ja" ? "en" : "ja";
  box.replaceChildren(...findings.map((f) => {
    const d = document.createElement("div"); d.className = "finding " + f.level; Object.assign(d.dataset, { rule: f.rule, part: f.part, line: f.line ?? "" });
    for (const lang of [first, other]) { const p = document.createElement("p"); p.lang = lang; p.textContent = (partOf ? partOf(f.part, lang) : "") + lintSaid(f, lang); d.append(p); }
    return d;
  }));
  box.hidden = !findings.length;
  if (field) field.setAttribute("aria-invalid", String(findings.some((f) => f.level === "look")));
}
