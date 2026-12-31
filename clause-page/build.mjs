// SPDX-License-Identifier: Apache-2.0
// Puts together the folder that is served as the clause page: node clause-page/build.mjs OUT [--vectors]
// portable/clause.mjs, portable/clause_lint.mjs, portable/council.mjs, portable/council_issue.mjs and js/measure.js are copied byte for byte, and so are the judge
// lists they read. They import node:crypto, node:fs and others, which a browser has not: an import map sends those names to the small
// files in clause-page/shim, which do the same for files kept in the page's memory and never touch a network. With --vectors the folder
// also holds vectors.html, which runs vectors/check_clause_js.mjs (byte for byte as well) on all of vectors/clause-v1.json in the browser.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EN, JA } from "./texts.mjs";
import { buildAsk } from "./ask-build.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), out = process.argv[2], vectors = process.argv.includes("--vectors");
if (!out || out.startsWith("--")) { console.error("usage: node clause-page/build.mjs OUT [--vectors]"); process.exit(2); }
const sha = (b) => createHash("sha256").update(b).digest("hex");
for (const d of ["", "portable", "js", "shim", ...(vectors ? ["vectors"] : [])]) mkdirSync(join(out, d), { recursive: true });

// the same bytes as in the repository; checked again after copying
const SAME = ["portable/clause.mjs", "portable/clause_lint.mjs", "portable/council.mjs", "portable/council_issue.mjs", "js/measure.js", ...(vectors ? ["vectors/check_clause_js.mjs"] : [])];
for (const f of SAME) copyFileSync(join(ROOT, f), join(out, f));
for (const f of ["globals.js", "crypto.mjs", "fs.mjs", "os.mjs", "path.mjs", "url.mjs", "none.mjs"]) copyFileSync(join(HERE, "shim", f), join(out, "shim", f));
for (const f of ["app.mjs", "texts.mjs", "page.css"]) copyFileSync(join(HERE, f), join(out, f));
// what the modules read with readFileSync, as text in a module: the page needs no request for it
const DATA = ["portable/models.json", "portable/larger.json", "portable/signed_answers.json"];
writeFileSync(join(out, "data.mjs"), `// made by clause-page/build.mjs from ${DATA.join(", ")}\nexport default ${JSON.stringify(Object.fromEntries(DATA.map((f) => ["./" + f, readFileSync(join(ROOT, f), "utf8")])), null, 1)};\n`);

const IMPORTS = { "node:crypto": "./shim/crypto.mjs", "node:fs": "./shim/fs.mjs", "node:os": "./shim/os.mjs", "node:path": "./shim/path.mjs", "node:url": "./shim/url.mjs",
  "node:child_process": "./shim/none.mjs", "node:readline": "./shim/none.mjs", "./portable/judge.mjs": "./shim/none.mjs", "./portable/repeat.mjs": "./shim/none.mjs" };
const importmap = JSON.stringify({ imports: IMPORTS });
const csp = `default-src 'none'; script-src 'self' 'sha256-${createHash("sha256").update(importmap).digest("base64")}'; style-src 'self'; img-src data:; connect-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const page = readFileSync(join(HERE, "page.html"), "utf8");
const fill = (T, other) => page.replace(/\{\{(\w+)\}\}/g, (_, k) => {
  if (k === "importmap") return importmap; if (k === "csp") return csp; if (k === "other_lang") return other;
  if (k === "honest") return T.honest.map((x) => `<li>${esc(x)}</li>`).join("");
  if (typeof T[k] !== "string") throw new Error(`page.html names ${k}, which texts.mjs does not say`); return esc(T[k]);
});
writeFileSync(join(out, "index.html"), fill(EN, "ja")); writeFileSync(join(out, "ja.html"), fill(JA, "en"));
// where a server reads headers from a file (as Cloudflare Pages does): the same policy, and that the page may not be framed
// The page that asks the judges (ask-build.mjs) has a policy of its own, given only to its own paths.
const ask = buildAsk({ HERE, ROOT, out, importmap, esc });
writeFileSync(join(out, "_headers"), `/*\n  Content-Security-Policy: ${csp}; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Cache-Control: no-cache\n${ask.headers}`);

if (vectors) {
  writeFileSync(join(out, "vectors", "data.mjs"), `export default ${JSON.stringify(readFileSync(join(ROOT, "vectors/clause-v1.json"), "utf8"))};\n`);
  copyFileSync(join(HERE, "vectors.mjs"), join(out, "vectors.mjs"));
  writeFileSync(join(out, "vectors.html"), `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<title>clause vectors</title>\n<link rel="icon" href="data:,">\n<script src="shim/globals.js"></script>\n<script type="importmap">${importmap}</script>\n<script type="module" src="vectors.mjs"></script>\n</head>\n<body><pre id="out">running</pre></body>\n</html>\n`);
}
for (const f of SAME) if (sha(readFileSync(join(ROOT, f))) !== sha(readFileSync(join(out, f)))) throw new Error(`${f} is not the same as in the repository`);
console.log(`CLAUSE_PAGE_BUILT ${out}\n${SAME.map((f) => `  ${sha(readFileSync(join(out, f)))}  ${f}`).join("\n")}`);
