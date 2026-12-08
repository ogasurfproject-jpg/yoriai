// YORIAI: how many independent judgements a panel of AI judges holds (yoriai-measure-v2).
//
//   import { measure } from "yoriai";
//   const answer = measure({ votes: { "judge-a": { q1: "yes" }, "judge-b": { q1: "yes" } } });
//
// measure() is offline: the reference implementation in this package, the very file that serves yoriai-ai.com.
// measureWithReceipt() sends the input to https://yoriai-ai.com, which records it in the public measurement log
// (yoriai-log-v1), and checks the signed receipt here, the answer computed again included; with publish: true the
// answer (never the input) is also published with a badge for a README, and checked against the log.
// select() says which judges to keep (yoriai-select-v1). fromPromptfoo(), fromInspect() and fromDeepeval() read the judges'
// votes from a promptfoo results file, an Inspect AI eval log or a DeepEval test run (yoriai-convert-v1), so a panel already
// run there can be measured as it is.
// The files under ref/ are the repository's own, byte for byte, at the commit ref/VENDORED.json names.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { measure, VERSION } from "./ref/js/measure.js";
import * as log from "./ref/js/log.js";
import * as witness from "./ref/js/witness.js";
import { select, SELECT_V1 } from "./ref/js/select.js";
import { fromPromptfoo, fromInspect, fromDeepeval, CONVERT_V1 } from "./ref/js/convert.js";

export { measure, VERSION, log, witness, select, SELECT_V1, fromPromptfoo, fromInspect, fromDeepeval, CONVERT_V1 };
export const SPEC = "yoriai-measure-v2";
export const BASE = "https://yoriai-ai.com";

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));

/** The log's public key pinned in this package (ref/log/key.json). */
export const pinnedKey = () => readJson("./ref/log/key.json").public_key;

/** The attestor addresses pinned in this package (ref/witness/attestors.json). */
export const pinnedAttestors = () => readJson("./ref/witness/attestors.json").attestors.map((a) => a.address);
/** The enclaves listed in this package (ref/witness/attestors.json, WITNESS.md section 13), each with its root
 *  certificate (and Intel's, when the entry names it) read as root_pem, for witness.checkWitness(record, {attestors,
 *  enclaves}). The checker refuses a root that is not the one root_sha256 names. */
export const listedEnclaves = () => (readJson("./ref/witness/attestors.json").enclaves || []).map((e) => ({
  ...e,
  root_pem: readFileSync(new URL("./ref/witness/" + e.root, import.meta.url), "utf8"),
  ...(e.ita && typeof e.ita === "object" ? { ita: { ...e.ita, root_pem: readFileSync(new URL("./ref/witness/" + e.ita.root, import.meta.url), "utf8") } } : {}),
}));

/** Checks a receipt of the public log: signature (against the pinned key unless key is given), leaf, inclusion in the
 * signed head, and with request and answer, the commitments and the answer computed again; when the request has
 * witnesses, also the service's report on them, computed again with the attestors and enclaves pinned in this package.
 * Returns [{ check, ok, why }]. */
export async function verifyReceipt(receipt, { request = null, answer = null, key = null } = {}) {
  const rows = await log.checkReceipt(receipt, { key: key ?? pinnedKey(), request, answer, attestors: pinnedAttestors(), enclaves: listedEnclaves() });
  return rows.map((r) => (Array.isArray(r) ? { check: r[0], ok: !!r[1], why: r[2] } : r));
}

/** A published answer (LOG.md, section 9): base/log/published/<index>, checked against base's log with the pinned key
 * (the entry in a signed head of the log as it stood just after it, and the answer and the salt shown with it, publish_salt
 * for an entry made since 0.23.0, the ones the entry committed to).
 * Returns { publication, checks: [{ check, ok, why }] }. */
export async function published(index, { base = BASE, key = null } = {}) {
  const b = base.replace(/\/$/, ""), i = Number(index);
  const get = async (url) => {
    const res = await fetch(url, { headers: { accept: "application/json", "user-agent": "yoriai-js/" + VERSION } });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}: ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };
  const pub = await get(`${b}/log/published/${i}`), proof = await get(`${b}/log/proof/${i}?size=${i + 1}`);
  const rows = await log.checkPublication(pub, proof, { key: key ?? pinnedKey() });
  return { publication: pub, checks: rows.map(([check, ok, why]) => ({ check, ok, why })) };
}

/** Measures at base/measure with a receipt from the public log, and checks the receipt here. publish: true also
 * publishes the answer (never the input) with a badge for a README and checks the publication. For an entry made since
 * 0.23.0 the publication shows only the receipt's publish_salt, so the input stays as hidden as before; for an older
 * entry it shows the receipt's salt, and with the counts in the answer a vote table could often be found by trying the
 * few tables they allow. A publication cannot be withdrawn.
 * Throws when any check fails; returns the answer (with its receipt). */
export async function measureWithReceipt(args, { base = BASE, publish = false } = {}) {
  const body = { ...args, receipt: true, ...(publish ? { publish: true } : {}) };
  const res = await fetch(base.replace(/\/$/, "") + "/measure", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "yoriai-js/" + VERSION },
    body: JSON.stringify(body),
  });
  const answer = await res.json();
  if (answer.error) return answer;
  if (!answer.receipt || typeof answer.receipt !== "object") throw new Error("the service answered without a receipt");
  const failed = (await verifyReceipt(answer.receipt, { request: body, answer })).filter((c) => !c.ok);
  if (failed.length) throw new Error("the receipt does not check: " + failed.map((c) => `${c.check} (${c.why})`).join("; "));
  if (publish) {
    const pb = answer.receipt.published;
    if (!pb || !pb.page) throw new Error("the service did not publish the answer: " + ((pb && pb.error) || "no publication in the receipt"));
    const got = await published(answer.receipt.index, { base });
    const bad = got.checks.filter((c) => !c.ok);
    if (bad.length) throw new Error("the publication does not check: " + bad.map((c) => `${c.check} (${c.why})`).join("; "));
    const rc = answer.receipt, pub = got.publication;
    const fresh = rc.body !== null && typeof rc.body === "object" && Object.prototype.hasOwnProperty.call(rc.body, "publish_commitment");
    if (pub.leaf_hash !== rc.leaf_hash || (fresh ? pub.publish_salt !== rc.publish_salt : pub.salt !== rc.salt)) {
      throw new Error(`the publication at entry ${rc.index} is not this receipt's`);
    }
  }
  return answer;
}

/** The votes object from long-format rows, one per judgement: { voter: { question: label } }.
 * A row with an empty label is no answer; the same voter answering a question twice is an error. */
export function votesFromRows(rows, { voter = "voter", question = "question", label = "label" } = {}) {
  const votes = {};
  rows.forEach((r, k) => {
    for (const c of [voter, question, label]) if (!(c in r)) throw new Error(`row ${k + 1} has no column ${c}`);
    const lb = r[label];
    if (lb === null || lb === undefined || String(lb) === "") return;
    const v = String(r[voter]), q = String(r[question]);
    votes[v] ??= {};
    if (q in votes[v]) throw new Error(`voter ${JSON.stringify(v)} answered question ${JSON.stringify(q)} twice`);
    votes[v][q] = String(lb);
  });
  return votes;
}

/** The commit the vendored files come from and, for each, whether its bytes still have the recorded SHA-256. */
export function provenance() {
  const doc = readJson("./ref/VENDORED.json");
  const mismatched = [], missing = [];
  for (const [rel, want] of Object.entries(doc.files).sort()) {
    let bytes;
    try { bytes = readFileSync(new URL("./ref/" + rel, import.meta.url)); } catch { missing.push(rel); continue; }
    if (createHash("sha256").update(bytes).digest("hex") !== want) mismatched.push(rel);
  }
  return { commit: doc.commit, repository: doc.repository, files: Object.keys(doc.files).length, mismatched, missing };
}
