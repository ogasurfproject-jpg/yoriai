// SPDX-License-Identifier: Apache-2.0
// The folder that build.mjs makes, served on this computer as Cloudflare Pages serves it: /ask for ask.html, and each path with the headers
// that _headers gives it (headersFor in ask-build.mjs).   node clause-page/serve.mjs FOLDER [PORT]
import http from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { headersFor } from "./ask-build.mjs";

const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png" };
// extra(req, res): a handler that may answer first (the test's control); log(path): every path asked for
export function serve(folder, { port = 0, extra, log } = {}) {
  const rules = readFileSync(join(folder, "_headers"), "utf8");
  const s = http.createServer((req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)); log?.(p);
    if (extra?.(req, res, p)) return;
    let f = join(folder, p === "/" ? "index.html" : p); if (!extname(f) && existsSync(f + ".html")) f += ".html";
    if (!f.startsWith(folder) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404, headersFor(rules, p)); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[extname(f)] ?? "application/octet-stream", ...headersFor(rules, p) }); res.end(readFileSync(f));
  });
  return new Promise((resolve) => s.listen(port, "127.0.0.1", () => resolve(s)));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const s = await serve(process.argv[2], { port: Number(process.argv[3] ?? 8124) }); console.log(`http://127.0.0.1:${s.address().port}/ask`); }
