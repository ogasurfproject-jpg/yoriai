// SPDX-License-Identifier: Apache-2.0
// The built folder on this computer, with the headers of _headers: node replay/serve.mjs FOLDER [PORT]
import http from 'node:http'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'

const TYPE = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }
export function serve (folder, port = 8123) {
  const headers = Object.fromEntries(readFileSync(join(folder, '_headers'), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
  const s = http.createServer((q, r) => {
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); const f = join(folder, p === '/' || p === '\\' ? 'index.html' : p)
    try { const z = statSync(f); if (!z.isFile()) throw new Error(); r.writeHead(200, { ...headers, 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'content-length': z.size }); createReadStream(f).pipe(r) } catch { r.writeHead(404, headers); r.end() }
  })
  return new Promise((resolve) => s.listen(port, '127.0.0.1', () => resolve(s)))
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const port = Number(process.argv[3] ?? 8123); await serve(process.argv[2], port); console.log(`http://127.0.0.1:${port}/`) }
