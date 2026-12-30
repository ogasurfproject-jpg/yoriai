// SPDX-License-Identifier: Apache-2.0
// Only in a folder built with --vectors: runs vectors/check_clause_js.mjs, as it is in the repository, on vectors/clause-v1.json, with the
// modules exactly as the page loads them. The result stands in the page and in its title: CLAUSE_VECTORS_PASS or CLAUSE_VECTORS_FAIL.
import { put } from "node:fs";
import DATA from "./data.mjs";
import VECTORS from "./vectors/data.mjs";
import { run } from "./vectors/check_clause_js.mjs";

for (const [f, text] of Object.entries(DATA)) put(new URL(f, import.meta.url).pathname, text);
put(new URL("./vectors/clause-v1.json", import.meta.url).pathname, VECTORS);
const at = performance.now();
run().then(([total, bad]) => {
  const word = bad.length ? "CLAUSE_VECTORS_FAIL " + bad.slice(0, 10).join("; ") : "CLAUSE_VECTORS_PASS";
  document.getElementById("out").textContent = `browser clause: ${total - bad.length} of ${total} vectors match (${Math.round(performance.now() - at)} ms)\n${word}`; document.title = word;
}, (e) => { document.getElementById("out").textContent = "CLAUSE_VECTORS_FAIL " + e.message; document.title = "CLAUSE_VECTORS_FAIL"; });
