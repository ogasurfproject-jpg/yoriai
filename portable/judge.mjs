// The portable judge in Node.js: the same WebAssembly module a browser runs.
//
//   node portable/judge.mjs MODEL.gguf REQUESTS.jsonl [--module st32|mt32|mt64] [--threads N] [--dir MODULES]
//
// One request body a line in, one result a line out: the reply's text, its tokens, and the SHA-256 of the bits of every
// logit the tokens were chosen from. On standard error: the module's SHA-256, the machine and the time.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Node.js does not know the name of an ARM processor on Linux; lscpu does.
export function cpuName() {
  const m = cpus()[0]?.model.trim();
  if (m && m !== 'unknown') return m;
  try { return /^Model name:\s*(.+)$/m.exec(execFileSync('lscpu', { encoding: 'utf8' }))[1].trim(); } catch { return 'unknown'; }
}

export async function open(model, { kind = 'st32', threads = 1, ctx = 4096, dir, onPiece, onStep } = {}) {
  const at = dir ?? join(dirname(fileURLToPath(import.meta.url)), 'modules');
  const js = resolve(at, `yoriai-judge-${kind}.mjs`), wasm = resolve(at, `yoriai-judge-${kind}.wasm`);
  const make = (await import(pathToFileURL(js))).default;
  const m = await make({ threads: Math.max(0, threads - 1), wasmBinary: readFileSync(wasm), onPiece, onStep, printErr: (s) => console.error(s) });
  m.FS.mkdir('/model');
  m.FS.mount(m.FS.filesystems.NODEFS, { root: resolve(dirname(model)) }, '/model');
  const rc = m.ccall('yj_load', 'number', ['string', 'number', 'number'], ['/model/' + basename(model), threads, ctx]);
  if (rc !== 0) throw new Error(`the model did not load (${rc})`);
  const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
  return {
    wasm_sha256: sha(wasm), js_sha256: sha(js),
    ask: (request) => JSON.parse(m.ccall('yj_ask', 'string', ['string'], [request])),
    free: () => m.ccall('yj_free', null, [], []),
  };
}

const arg = (a, k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  if (a.length < 2) { console.error('usage: node portable/judge.mjs MODEL.gguf REQUESTS.jsonl [--module st32|mt32|mt64] [--threads N] [--dir MODULES]'); process.exit(2); }
  const t0 = Date.now();
  const kind = arg(a, '--module', 'st32'), threads = Number(arg(a, '--threads', '1'));
  const j = await open(a[0], { kind, threads, dir: arg(a, '--dir') });
  console.error(`${kind} ${j.wasm_sha256}, ${threads} thread(s), ${process.platform} ${process.arch}, ${cpus()[0]?.model ?? '?'}, node ${process.version}, loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (const line of readFileSync(a[1], 'utf8').split('\n')) {
    if (!line) continue;
    const t = Date.now();
    console.log(JSON.stringify(j.ask(line)));
    console.error(`  ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  process.exit(0);
}
