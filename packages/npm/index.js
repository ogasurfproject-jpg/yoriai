// YORIAI: how many independent judgements a panel of AI judges holds (yoriai-measure-v2).
//
//   import { measure } from "yoriai";
//   const answer = measure({ votes: { "judge-a": { q1: "yes" }, "judge-b": { q1: "yes" } } });
//
// measure() is offline: the reference implementation in this package, the very file that serves yoriai-ai.com.
// measureWithReceipt() sends the input to https://yoriai-ai.com, which records it in the public measurement log
// (yoriai-log-v1), and checks the signed receipt here, the answer computed again included.
// The files under ref/ are the repository's own, byte for byte, at the commit ref/VENDORED.json names.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { measure, VERSION } from "./ref/js/measure.js";
import * as log from "./ref/js/log.js";
import * as witness from "./ref/js/witness.js";

export { measure, VERSION, log, witness };
export const SPEC = "yoriai-measure-v2";
export const BASE = "https://yoriai-ai.com";

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));

/** The log's public key pinned in this package (ref/log/key.json). */
export const pinnedKey = () => readJson("./ref/log/key.json").public_key;

/** The attestor addresses pinned in this package (ref/witness/attestors.json). */
export const pinnedAttestors = () => readJson("./ref/witness/attestors.json").attestors.map((a) => a.address);

/** Checks a receipt of the public log: signature (against the pinned key unless key is given), leaf, inclusion in the
 * signed head, and with request and answer, the commitments and the answer computed again.
 * Returns [{ check, ok, why }]. */
export async function verifyReceipt(receipt, { request = null, answer = null, key = null } = {}) {
  const rows = await log.checkReceipt(receipt, { key: key ?? pinnedKey(), request, answer, attestors: pinnedAttestors() });
  return rows.map((r) => (Array.isArray(r) ? { check: r[0], ok: !!r[1], why: r[2] } : r));
}

/** Measures at base/measure with a receipt from the public log, and checks the receipt here.
 * Throws when any check fails; returns the answer (with its receipt). */
export async function measureWithReceipt(args, { base = BASE } = {}) {
  const body = { ...args, receipt: true };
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
