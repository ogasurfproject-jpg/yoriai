// Ordinary texts against version 2 (CLAUSE2.md): node vectors/check_clause2_ordinary.mjs. Each text of clause-v2-ordinary.json stands once as what
// both sides say and once as what one side says, with the line ends it has and with those of Windows, for sides with English and with Japanese
// names; none may be refused, and every line of the statements that the judges are given has to begin with >.
import { readFileSync } from "node:fs";
import { clauseOf, example, questionFor, statementsOf } from "../portable/clause2.mjs";
import { fingerprint } from "../portable/council.mjs";

const { texts } = JSON.parse(readFileSync(new URL("./clause-v2-ordinary.json", import.meta.url), "utf8")), e = example(), bad = [];
const clauses = [clauseOf(e), clauseOf({ ...e, parties: { owner: "\u65bd\u4e3b", painter: "\u5857\u88c5\u4f1a\u793e" } })];
let tried = 0;
for (const [language, , given] of texts) for (const c of clauses) for (const text of new Set([given, given.replace(/\r?\n/g, "\r\n")])) for (const both of [true, false]) {
  tried++;
  try {
    const s = statementsOf({ format: "yoriai-statements-v2", clause_sha256: fingerprint(c), both: both ? text : "", statements: { owner: both ? "The work is done." : text, painter: "The work is done." } }, c);
    const parts = new Set(["What both sides say:", ...Object.values(c.parties).map((n) => `One side, called "${n}", says:`), ""]);
    for (const item of questionFor(c, s).items) for (const l of item.text.slice(`What was agreed:\n${c.agreed}`.length).split("\n")) if (!l.startsWith("> ") && l !== ">" && !parts.has(l)) throw new Error(`a line that is not quoted: ${l}`);
  } catch (x) { bad.push(`${language} ${JSON.stringify(text).slice(0, 80)}: ${x.message}`); }
}
console.log(`${texts.length} ordinary texts in ${new Set(texts.map(([l]) => l)).size} languages and kinds, ${tried} times: ${bad.length} refused`);
for (const b of bad.slice(0, 20)) console.log("  " + b);
console.log(bad.length ? "CLAUSE2_ORDINARY_FAIL" : "CLAUSE2_ORDINARY_PASS"); process.exit(bad.length ? 1 : 0);
