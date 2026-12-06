// yoriai-convert-v1: the votes of a judge panel, read from the files that evaluation tools write (CONVERT.md).
//   fromPromptfoo(doc, { questionVar })   the results file of `promptfoo eval -o results.json`
//   fromInspect(doc, { scorers })          an Inspect AI eval log as JSON (--log-format json, or `inspect log dump`)
//   fromDeepeval(doc)                      a DeepEval test run as JSON (test_run_<time>.json in results_folder)
// All three return {votes: {voter: {question: label}}}, the input of yoriai-measure-v2, and throw Errors with the texts of
// CONVERT.md. python/yoriai_convert.py gives the same votes and the same errors on vectors/convert-v1.json.
// No dependencies beyond js/measure.js (its "%.3f"). Works in browsers, Node 18+ and Cloudflare Workers.
import { fmt, cpCmp } from "./measure.js";

export const CONVERT_V1 = "yoriai-convert-v1";
// promptfoo's model-graded assertions: each one is a judge. A "not-" prefix negates an assertion; its verdict is still a vote.
export const MODEL_GRADED = ["llm-rubric", "model-graded-closedqa", "model-graded-factuality", "factuality", "g-eval", "search-rubric",
  "agent-rubric", "answer-relevance", "context-faithfulness", "context-recall", "context-relevance", "conversation-relevance"];
const SAFE = 2 ** 53;
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// A score as a label: a string as it is; true and false; an integral number up to 2^53 as an integer; another number with
// three decimals, as yoriai-measure-v2 writes numbers. Anything else (null, NaN, a list, an object) is no vote.
export function label(v) {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "string") return v;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || Math.abs(v) > SAFE) return null;
    return Number.isInteger(v) ? String(v) : fmt(v);
  }
  return null;
}

// JSON values compared as values: key order does not matter, and true and false are not the numbers 1 and 0.
function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (obj(a)) {
    if (!obj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => own(b, k) && same(a[k], b[k]));
  }
  return typeof a === "number" && typeof b === "number" && a === b;
}

// Names for the voters: base for each source, numbered "name #1", "name #2", ... in the order the sources were first met
// wherever two sources would get the same name.
function numberNames(sources, base) {
  const count = new Map(), seen = new Map(), names = new Map();
  for (const s of sources) count.set(base.get(s), (count.get(base.get(s)) || 0) + 1);
  for (const s of sources) {
    const b = base.get(s);
    if (count.get(b) > 1) { seen.set(b, (seen.get(b) || 0) + 1); names.set(s, `${b} #${seen.get(b)}`); } else names.set(s, b);
  }
  return names;
}

function votesOf(sources, base, cells, empty) {
  const names = numberNames(sources, base), votes = {};
  for (const s of sources) if (!own(votes, names.get(s))) votes[names.get(s)] = {};
  for (const [s, q, lb] of cells) votes[names.get(s)][q] = lb;
  for (const v of Object.keys(votes)) if (!Object.keys(votes[v]).length) delete votes[v];
  if (!Object.keys(votes).length) throw new Error("no judges: " + empty);
  return { votes };
}

// ---- promptfoo ----
function pfResults(doc) {
  if (obj(doc) && obj(doc.results) && Array.isArray(doc.results.results)) return doc.results.results;
  if (obj(doc) && Array.isArray(doc.results)) return doc.results;
  if (Array.isArray(doc)) return doc;
  throw new Error("not a promptfoo results file: no list of results (write one with promptfoo eval -o results.json)");
}
const pfType = (a) => { const t = obj(a) && typeof a.type === "string" ? a.type : ""; return t.startsWith("not-") ? t.slice(4) : t; };
const pfIsJudge = (c) => obj(c) && obj(c.assertion) && MODEL_GRADED.includes(pfType(c.assertion));
// The judge verdicts of one result, in the order of its component results: the model-graded ones, and, at the place of an
// assert-set, those inside it that the top level does not already repeat (promptfoo lists a set's members both inside it and
// at the top level).
function pfJudges(result) {
  const g = result.gradingResult;
  const comps = obj(g) && Array.isArray(g.componentResults) ? g.componentResults : [];
  const top = comps.filter(pfIsJudge), found = [];
  const walk = (cs, depth) => {
    for (const c of cs) {
      if (!obj(c)) continue;
      if (pfIsJudge(c)) { if (depth === 0 || !top.some((t) => same(c, t))) found.push(c); }
      else if (Array.isArray(c.componentResults)) walk(c.componentResults, depth + 1);
    }
  };
  walk(comps, 0);
  return found;
}
// A name: a string that is not empty, as it is.
const text = (x) => typeof x === "string" && x !== "";
function pfName(a) {
  if (text(a.metric)) return a.metric;
  const p = a.provider;
  if (text(p)) return p;
  if (obj(p)) for (const k of ["label", "id"]) if (text(p[k])) return p[k];
  return pfType(a);
}
// A whole number (0, 1, 2.0, ...) up to 2^53; null for anything else, true and false included.
const whole = (x) => (typeof x === "number" && Number.isInteger(x) && Math.abs(x) <= SAFE ? x : null);

// The votes of the model-graded assertions (llm-rubric and the like) of a promptfoo results file. A voter is one such
// assertion, named by its metric, else its grading provider's label or id, else its type; a question is one test (and
// prompt), "t<testIdx>" or the test variable questionVar; the label is "pass" or "fail". A grader error (metadata.graderError
// true, as promptfoo marks it) is no vote.
export function fromPromptfoo(doc, { questionVar = null } = {}) {
  const results = pfResults(doc);
  const multi = results.some((r) => obj(r) && r.promptIdx !== undefined && r.promptIdx !== null && whole(r.promptIdx) !== 0);
  const rows = [], seen = new Map();
  results.forEach((r, k) => {
    if (!obj(r)) throw new Error(`result ${k} is not an object`);
    if (whole(r.testIdx) === null) throw new Error(`result ${k} has no testIdx`);
    let q;
    if (questionVar !== null && questionVar !== undefined) {
      const v = obj(r.vars) && own(r.vars, questionVar) ? r.vars[questionVar] : null;
      q = label(v);
      if (q === null || q === "") throw new Error(`result ${k} has no test variable ${questionVar}`);
    } else q = `t${whole(r.testIdx)}`;
    if (multi) {
      const p = r.promptIdx !== undefined && r.promptIdx !== null ? whole(r.promptIdx) : 0;
      if (p === null) throw new Error(`result ${k} has a promptIdx that is not a whole number`);
      q += `.p${p}`;
    }
    seen.set(q, (seen.get(q) || 0) + 1);
    if (seen.get(q) > 1) q = `${q}#${seen.get(q)}`;
    rows.push([q, pfJudges(r)]);
  });
  const base = new Map(), sources = [], cells = [], key = new Map();
  for (const [q, judges] of rows) {
    const occur = new Map();
    for (const c of judges) {
      const b = pfName(c.assertion);
      occur.set(b, (occur.get(b) || 0) + 1);
      const id = JSON.stringify([b, occur.get(b)]);
      if (!key.has(id)) { key.set(id, id); base.set(id, b); sources.push(id); }
      if ((obj(c.metadata) && c.metadata.graderError === true) || typeof c.pass !== "boolean") continue;
      cells.push([id, q, c.pass ? "pass" : "fail"]);
    }
  }
  return votesOf(sources, base, cells, "the results hold no model-graded assertion (llm-rubric and the like) with a verdict");
}

// ---- Inspect AI ----
function insModels(spec) {
  const m = obj(spec) && obj(spec.options) ? spec.options.model : undefined;
  const items = Array.isArray(m) ? m : m !== undefined && m !== null ? [m] : [];
  const out = [];
  for (const x of items) {
    if (text(x)) out.push(x);
    else if (obj(x) && text(x.model)) out.push(x.model);
    else return [];
  }
  return out;
}
// The scorers of the log, by the key their scores carry: score_name, else the name made unique as Inspect does it
// (name, name1, name2, ... in the order of the scorers).
function insSpecs(doc) {
  const specs = obj(doc.eval) && Array.isArray(doc.eval.scorers) ? doc.eval.scorers : [];
  const byKey = new Map(), used = [];
  for (const s of specs) {
    if (!obj(s)) continue;
    let k = typeof s.score_name === "string" && s.score_name ? s.score_name : null;
    if (k === null) {
      if (typeof s.name !== "string" || !s.name) continue;
      k = s.name;
      for (let n = 1; used.includes(k); n++) k = `${s.name}${n}`;
    }
    used.push(k);
    byKey.set(k, s);
  }
  return byKey;
}

// The votes of an Inspect AI eval log (JSON). A voter is a scorer, or each grader of a scorer that reduced a panel
// (model_graded_qa or model_graded_fact with a list of models: the votes in its metadata "panel"); it is named by its
// model when the log names one model for it, else by the scorer's key ("key[i]" for the i-th grader). A question is a
// sample ("<id>", or "<id>#<epoch>" when the log has epochs after the first). scorers: the keys to read; all by default.
export function fromInspect(doc, { scorers = null } = {}) {
  const samples = obj(doc) ? doc.samples : undefined;
  if (!Array.isArray(samples) || !samples.length) {
    throw new Error("not an Inspect AI eval log with samples (write it with --log-format json, or run inspect log dump LOG.eval)");
  }
  if (scorers !== null && scorers !== undefined) {
    const keys = new Set();
    for (const s of samples) if (obj(s) && obj(s.scores)) for (const k of Object.keys(s.scores)) keys.add(k);
    const missing = scorers.filter((k) => !keys.has(k));
    if (missing.length) {
      const have = [...keys].sort(cpCmp).join(", ") || "none";
      throw new Error(`no scores named ${missing.join(", ")} in the log (it has ${have})`);
    }
  }
  const specs = insSpecs(doc);
  const multi = samples.some((s) => obj(s) && s.epoch !== undefined && s.epoch !== null && whole(s.epoch) !== 1);
  const base = new Map(), sources = [], cells = [], seen = new Set();
  samples.forEach((s, n) => {
    if (!obj(s)) throw new Error(`sample ${n} is not an object`);
    let q = typeof s.id === "string" ? s.id : whole(s.id) !== null ? String(whole(s.id)) : null;
    if (q === null || q === "") throw new Error(`sample ${n} has no id`);
    if (multi) {
      const e = s.epoch !== undefined && s.epoch !== null ? whole(s.epoch) : 1;
      if (e === null) throw new Error(`sample ${q} has an epoch that is not a whole number`);
      q += `#${e}`;
    }
    if (seen.has(q)) throw new Error(`sample ${q} appears twice`);
    seen.add(q);
    const scores = obj(s.scores) ? s.scores : {};
    for (const k of Object.keys(scores).sort(cpCmp)) { // by code point, so that the order of the file does not matter
      const sc = scores[k];
      if ((scorers !== null && scorers !== undefined && !scorers.includes(k)) || !obj(sc)) continue;
      const models = insModels(specs.get(k));
      const panel = obj(sc.metadata) ? sc.metadata.panel : undefined;
      if (obj(panel) && Array.isArray(panel.votes)) {
        const size = panel.votes.length;
        panel.votes.forEach((v, i) => {
          const id = JSON.stringify([k, i]);
          if (!base.has(id)) { base.set(id, models.length === size ? models[i] : `${k}[${i + 1}]`); sources.push(id); }
          const lb = label(v);
          if (lb !== null) cells.push([id, q, lb]);
        });
      } else {
        const id = JSON.stringify([k, -1]);
        if (!base.has(id)) { base.set(id, models.length === 1 ? models[0] : k); sources.push(id); }
        const lb = label(sc.value);
        if (lb !== null) cells.push([id, q, lb]);
      }
    }
  });
  return votesOf(sources, base, cells, "the log holds no scores with a value");
}

// ---- DeepEval ----
// The test cases of a DeepEval test run: those of testCases, then those of conversationalTestCases.
function deCases(doc) {
  const lists = obj(doc) ? [doc.testCases, doc.conversationalTestCases] : [];
  if (!lists.some(Array.isArray)) {
    throw new Error("not a DeepEval test run (save one with DisplayConfig(results_folder=...) or DEEPEVAL_RESULTS_FOLDER)");
  }
  return lists.filter(Array.isArray).flat();
}
// The judges among the entries of metricsData or classifications: objects whose name and evaluationModel are names.
const deEntries = (c, key) => (Array.isArray(c[key]) ? c[key].filter((e) => obj(e) && text(e.name) && text(e.evaluationModel)) : []);

// The votes of a DeepEval test run (the test_run_<time>.json DeepEval writes to results_folder or DEEPEVAL_RESULTS_FOLDER,
// or .deepeval/.latest_run_full.json). A voter is a metric or a classifier that names its evaluation model, named
// "<name> (<evaluationModel>)"; a question is a test case, named by its name. A metric votes "pass" or "fail" from its
// success, and has no vote when it recorded an error (DeepEval writes success false there); a classifier votes its label,
// and has no vote when it gave no label, gave more than one, or recorded an error.
export function fromDeepeval(doc) {
  const base = new Map(), sources = [], cells = [], seen = new Map();
  deCases(doc).forEach((c, k) => {
    if (!obj(c)) throw new Error(`test case ${k} is not an object`);
    if (!text(c.name)) throw new Error(`test case ${k} has no name`);
    let q = c.name;
    seen.set(q, (seen.get(q) || 0) + 1);
    if (seen.get(q) > 1) q = `${q}#${seen.get(q)}`;
    const occur = new Map();
    const source = (e) => {
      const b = `${e.name} (${e.evaluationModel})`;
      occur.set(b, (occur.get(b) || 0) + 1);
      const id = JSON.stringify([b, occur.get(b)]);
      if (!base.has(id)) { base.set(id, b); sources.push(id); }
      return id;
    };
    for (const e of deEntries(c, "metricsData")) {
      const id = source(e);
      if (typeof e.success === "boolean" && !text(e.error)) cells.push([id, q, e.success ? "pass" : "fail"]);
    }
    const groups = new Map();
    let last = null;
    for (const e of Array.isArray(c.classifications) ? c.classifications : []) {
      if (!(obj(e) && text(e.name))) last = null;
      else if (text(e.evaluationModel)) {
        const b = `${e.name} (${e.evaluationModel})`;
        if (!groups.has(b)) groups.set(b, []);
        groups.get(b).push(e);
        last = b;
      } else if (last !== null && groups.get(last)[0].name === e.name) {
        // A further label of the classifier just named: DeepEval writes the evaluation model on the first only.
        groups.get(last).push(e);
      } else last = null;
    }
    for (const g of groups.values()) {
      const id = source(g[0]);
      const labelled = g.filter((e) => text(e.label));
      if (labelled.length === 1 && !g.some((e) => text(e.error))) cells.push([id, q, labelled[0].label]);
    }
  });
  return votesOf(sources, base, cells, "the test run holds no metric or classifier with an evaluation model and a verdict");
}
