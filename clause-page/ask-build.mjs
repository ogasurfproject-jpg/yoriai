// SPDX-License-Identifier: Apache-2.0
// The page that asks the judges, ask.html and ask-ja.html, in the folder that build.mjs makes. It is the same folder as the clause page, but not
// the same policy: the clause page may connect nowhere, and this page has to fetch the judges from Hugging Face and needs shared memory for them.
// So the policy of this page is given only to its own paths (rules of _headers, as Cloudflare Pages reads them: every rule that matches adds its
// headers in order, and ! takes away what an earlier rule added), and each of its HTML files names the same policy itself.
// Copied byte for byte and checked again: replay/worker.mjs, replay/sha256.mjs, js/attested_judge.js and what it imports, the engines of
// portable/modules that the small judges use, and the signed records of records/attested-judge-3 that name those engines.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EN, JA } from "./ask-texts.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
export const ASK_PATHS = ["/ask", "/ask.html", "/ask-ja", "/ask-ja.html", "/council/*"];
export const HF = "https://huggingface.co https://*.huggingface.co https://*.hf.co";
export const askPolicy = (importmap) => `default-src 'none'; script-src 'self' 'sha256-${createHash("sha256").update(importmap).digest("base64")}' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; connect-src 'self' ${HF}; img-src data:; font-src 'none'; form-action 'none'; base-uri 'none'`;

export function buildAsk({ HERE, ROOT, out, importmap, esc }) {
  const csp = askPolicy(importmap), same = [];
  for (const d of ["council", "council/js", "council/modules", "council/bundles"]) mkdirSync(join(out, d), { recursive: true });
  const copy = (from, to) => { copyFileSync(join(ROOT, from), join(out, to)); same.push([from, to]); };
  copy("replay/worker.mjs", "council/worker.mjs"); copy("replay/sha256.mjs", "council/sha256.mjs");
  const todo = ["attested_judge.js"], done = new Set();
  while (todo.length) {
    const f = todo.pop(); if (done.has(f)) continue; done.add(f); copy(`js/${f}`, `council/js/${f}`);
    for (const m of readFileSync(join(ROOT, "js", f), "utf8").matchAll(/^(?:import|export)[^'"\n]*from\s*['"]\.\/([\w.-]+)['"]/gm)) todo.push(m[1]);
  }
  for (const k of ["mt32", "mt64"]) for (const e of ["mjs", "wasm"]) copy(`portable/modules/yoriai-judge-${k}.${e}`, `council/modules/yoriai-judge-${k}.${e}`);
  const from = "records/attested-judge-3", bundles = [];
  for (const f of readdirSync(join(ROOT, from)).filter((x) => /^bundle_.*\.json$/.test(x)).sort()) {
    const boot = JSON.parse(readFileSync(join(ROOT, from, f), "utf8")).records[0].body, m = /^wasm-[0-9a-f]{7}-(mt32|mt64)-([0-9a-f]{64})$/.exec(boot.llama.build_info);
    if (!m) continue; copy(`${from}/${f}`, `council/bundles/${f}`); bundles.push({ file: f, model: boot.weights.sha256, kind: m[1], wasm: m[2] });
  }
  copy(`${from}/check_policy.json`, "council/bundles/check_policy.json");
  writeFileSync(join(out, "council/bundles.json"), JSON.stringify(bundles, null, 1) + "\n");
  for (const f of ["ask.mjs", "ask-texts.mjs", "ask.css"]) copyFileSync(join(HERE, f), join(out, f));
  const page = readFileSync(join(HERE, "ask.html"), "utf8");
  const fill = (T, other) => page.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (k === "importmap") return importmap; if (k === "csp") return csp; if (k === "other_lang") return other;
    if (k === "honest") return T.honest.map((x) => `<li>${esc(x)}</li>`).join("");
    if (typeof T[k] !== "string") throw new Error(`ask.html names ${k}, which ask-texts.mjs does not say`); return esc(T[k]);
  });
  writeFileSync(join(out, "ask.html"), fill(EN, "ja")); writeFileSync(join(out, "ask-ja.html"), fill(JA, "en"));
  for (const [a, b] of same) if (sha(readFileSync(join(ROOT, a))) !== sha(readFileSync(join(out, b)))) throw new Error(`${b} is not the same as ${a} in the repository`);
  // the rules for this page's paths: the clause page's policy is taken away, and this one given, with the two headers that shared memory needs
  return { csp, same, headers: ASK_PATHS.map((p) => `${p}\n  ! Content-Security-Policy\n  Content-Security-Policy: ${csp}; frame-ancestors 'none'\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Embedder-Policy: require-corp\n  Cross-Origin-Resource-Policy: same-origin\n`).join("") };
}

// The headers a path gets from a _headers file, as Cloudflare Pages gives them: the rules in their order, each one that matches first takes away
// the headers it names with !, then adds its own; a header that an earlier rule set is added to, after a comma. test.mjs and drive.mjs serve
// the folder with this, and say how many policies each page gets.
export function headersFor(text, path) {
  const rules = []; let r = null;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) { r = { re: new RegExp("^" + line.trim().replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), unset: [], set: [] }; rules.push(r); continue; }
    const t = line.trim(); if (t.startsWith("!")) r.unset.push(t.slice(1).trim().toLowerCase()); else { const i = t.indexOf(":"); r.set.push([t.slice(0, i).trim(), t.slice(i + 1).trim()]); }
  }
  const h = new Map();
  for (const x of rules) if (x.re.test(path)) { for (const k of x.unset) h.delete(k); for (const [k, v] of x.set) h.set(k.toLowerCase(), [...(h.get(k.toLowerCase()) ?? []), v]); }
  return Object.fromEntries([...h].map(([k, v]) => [k, v.join(", ")]));
}
