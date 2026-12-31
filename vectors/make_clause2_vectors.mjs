// Make vectors/clause-v2.json (yoriai-clause-v2, CLAUSE2.md) again: node vectors/make_clause2_vectors.mjs, or --check to see that the file is
// what comes out, byte for byte. Two kinds of cases: every case of vectors/clause-v1.json written as version 2 (the same texts, the format names
// of version 2 and way w0), which this program writes, and cases of version 2's own, whose clauses, statements, answers and records stand in the
// file itself. What each case has to give is what portable/clause2.mjs gives; a second program has to give the same.
// With --from-v1 REPORT.json it also writes which cases of version 1 end otherwise in version 2.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCase } from "./check_clause2_js.mjs";
import { clauseOf as clause1 } from "../portable/clause.mjs";
import { clauseOf, questionFor, statementsOf } from "../portable/clause2.mjs";
import { fingerprint, parsed } from "../portable/council.mjs";
import { WAYS, requestOf, wayOf } from "../ways/ways.mjs";

const FILE = new URL("./clause-v2.json", import.meta.url), had = readFileSync(FILE, "utf8"), doc = JSON.parse(had);
const v1 = JSON.parse(readFileSync(new URL("./clause-v1.json", import.meta.url), "utf8")), args = process.argv.slice(2), report = args.includes("--from-v1") ? args[args.indexOf("--from-v1") + 1] : null;
const V1 = "v1: ", W0 = `"way": {\n  "name": "w0",\n  "sha256": "${WAYS.w0.sha256}"\n }`;

// ---- a case of version 1 written as version 2
function asV2Text(t) {
  t = t.replaceAll('"yoriai-clause-v2"', '"yoriai-clause-v3"');   // version 1 used the name of version 2 for "another format"
  const end = t.lastIndexOf("}");
  return !t.includes('"yoriai-clause-v1"') || end < 0 ? t : t.slice(0, end).replace('"yoriai-clause-v1"', '"yoriai-clause-v2"').replace(/\s*$/, "") + `,\n ${W0}\n` + t.slice(end);
}
function convert(c) {
  const n = { name: V1 + c.name }, coded = c.clause_base64 !== undefined, bytes = coded ? Buffer.from(c.clause_base64, "base64") : Buffer.from(c.clause, "utf8"), was = bytes.toString("utf8");
  const ok = Buffer.from(was, "utf8").equals(bytes), now = ok ? asV2Text(was) : was;
  if (coded) n.clause_base64 = ok ? Buffer.from(now, "utf8").toString("base64") : c.clause_base64; else n.clause = now;
  if (c.statements !== undefined) {
    n.statements = c.statements.replaceAll('"yoriai-statements-v2"', '"yoriai-statements-v3"').replace('"yoriai-statements-v1"', '"yoriai-statements-v2"');
    try { n.statements = n.statements.replaceAll(fingerprint(clause1(parsed(was, "c"))), fingerprint(clauseOf(parsed(now, "c")))); } catch { /* a clause that either version refuses: its statements are not read */ }
  }
  for (const k of ["answers", "record", "check"]) if (c[k] !== undefined) n[k] = c[k];
  return n;
}

const own = doc.cases.filter((c) => !c.name.startsWith(V1)).map(({ expected, requests, ...c }) => c), kept = own[0].answers, tmp = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "yoriai-clause2-make-")), cases = [], changed = [], sha = (b) => createHash("sha256").update(b).digest("hex");
const quiet = console.error; console.error = () => {};
try {
  for (const c of [...v1.cases.map(convert), ...own]) {
    let expected; try { expected = await runCase(doc, c, tmp); } catch (e) {
      // the statements pass, and the case has no answers of its own: every judge finds kept, as in the first case of version 2's own
      if (c.answers !== undefined || c.record !== undefined) throw new Error(`${c.name}: ${e.message}`);
      c.answers = kept.slice(0, JSON.parse(c.clause).judges.length); expected = await runCase(doc, c, tmp);
    }
    // for conform/conform2.mjs: the SHA-256 of each request the answers of a case of w0 answer, in their order
    if (c.answers && expected.question_sha256) { const cl = clauseOf(parsed(c.clause ?? Buffer.from(c.clause_base64, "base64").toString("utf8"), "c")), q = questionFor(cl, statementsOf(parsed(c.statements, "s"), cl)), w = wayOf(cl.way.name); if (w.name === "w0") c.requests = q.items.flatMap((i) => [0, 1].map((turn) => sha(requestOf(w, 0, q, i, turn)))); }
    cases.push({ ...c, expected });
    if (c.name.startsWith(V1)) { const said = (e) => [e.stage, e.why ?? e.decision ?? e.check_word].join(" "), a = said(v1.cases.find((x) => V1 + x.name === c.name).expected), b = said(expected); if (a !== b) changed.push({ name: c.name.slice(V1.length), v1: a, v2: b }); }
  }
} finally { console.error = quiet; rmSync(tmp, { recursive: true, force: true }); }
const unknown = cases.find((c) => /^unknown: /.test(c.expected.why ?? "")); if (unknown) throw new Error(`${unknown.name}: ${unknown.expected.why}`);
const twice = cases.find((c, n) => cases.findIndex((x) => x.name === c.name) !== n); if (twice) throw new Error(`two cases are called ${twice.name}`);
const file = "{\n" + Object.entries({ ...doc, cases }).map(([k, v]) => (k === "cases" ? '"cases": [\n' + v.map((c) => JSON.stringify(c)).join(",\n") + "\n]" : JSON.stringify(k) + ": " + JSON.stringify(v))).join(",\n") + "\n}\n";
if (report) writeFileSync(report, JSON.stringify(changed, null, 1) + "\n");
const counts = `${cases.length} cases (${v1.cases.length} from version 1, ${own.length} of their own); ${changed.length} cases of version 1 end otherwise`;
if (args.includes("--check")) { console.log(file === had ? `CLAUSE2_VECTORS_SAME ${counts}` : `CLAUSE2_VECTORS_DIFFER ${counts}: run node vectors/make_clause2_vectors.mjs`); process.exit(file === had ? 0 : 1); }
writeFileSync(FILE, file); console.log(counts);
