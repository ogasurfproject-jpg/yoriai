// The portable judge behind the few addresses of llama-server that the judge's enclave uses (/health, /props and
// /v1/chat/completions, on loopback), started with the same options, so that the enclave's program and the checkers of its
// records need not know which of the two answered. build_info says it: it names the module by its SHA-256. Every reply
// also carries the tokens and the SHA-256 of the bits of every logit they were chosen from (portable/README.md), so the
// enclave's signature covers those too.
//
//   node portable/serve.mjs -m MODEL.gguf --port N --module st32|mt32|mt64 [-t THREADS] [-c CONTEXT] [--dir MODULES]
//
// The options that say one slot, no prompt cache, no continuous batching, batches of 2048 and 512 and no flash attention
// are accepted because the module does exactly that. Any other option, or another value, is refused.
import http from 'node:http';
import { open } from './judge.mjs';

export const COMMIT = '9b4a75c47316f83f3d14ab8ac1189d9f459b7c26'; // the llama.cpp in every module, portable/build.sh
const MAX_BODY = 1 << 20;
const FREE = ['-m', '--port', '-t', '-tb', '-c', '--module', '--dir'];
const FIXED = { '--host': '127.0.0.1', '-b': '2048', '-ub': '512', '-np': '1', '-fa': 'off' };
const FLAGS = ['--no-cont-batching', '--no-cache-prompt'];

const o = {}, argv = process.argv.slice(2);
while (argv.length) {
  const k = argv.shift();
  if (FLAGS.includes(k)) continue;
  const v = argv.shift();
  if (v === undefined || !(FREE.includes(k) || FIXED[k] === v)) { console.error(`the portable judge has no option ${k} ${v ?? ''}`); process.exit(2); }
  if (FREE.includes(k)) o[k] = v;
}
const threads = Number(o['-t'] ?? 1);
if (!o['-m'] || !o['--port'] || !o['--module'] || Number(o['-tb'] ?? threads) !== threads) {
  console.error('usage: node portable/serve.mjs -m MODEL.gguf --port N --module st32|mt32|mt64 [-t THREADS] [-c CONTEXT] [--dir MODULES]');
  process.exit(2);
}
const j = await open(o['-m'], { kind: o['--module'], threads, ctx: Number(o['-c'] ?? 4096), dir: o['--dir'] });
const build_info = `wasm-${COMMIT.slice(0, 7)}-${o['--module']}-${j.wasm_sha256}`;

http.createServer((q, s) => {
  const send = (status, x) => { const b = Buffer.from(JSON.stringify(x)); s.writeHead(status, { 'content-type': 'application/json', 'content-length': b.length }); s.end(b); };
  if (q.method === 'GET' && q.url === '/health') return send(200, { status: 'ok' });
  if (q.method === 'GET' && q.url === '/props') return send(200, { model_path: o['-m'], build_info, total_slots: 1 });
  if (q.method !== 'POST' || q.url !== '/v1/chat/completions') return send(404, { error: 'not found' });
  const parts = []; let n = 0;
  q.on('data', (d) => { n += d.length; if (n <= MAX_BODY) parts.push(d); });
  q.on('end', () => {
    if (n > MAX_BODY) return send(413, { error: 'the request is too long' });
    const t = Date.now(), r = j.ask(Buffer.concat(parts).toString('utf8'));
    if (r.error) return send(400, { error: r.error });
    send(200, {
      choices: [{ finish_reason: r.finish_reason, index: 0, message: { role: 'assistant', content: r.content } }],
      system_fingerprint: build_info,
      object: 'chat.completion',
      usage: { completion_tokens: r.completion_tokens, prompt_tokens: r.prompt_tokens, total_tokens: r.prompt_tokens + r.completion_tokens },
      portable: { wasm_sha256: j.wasm_sha256, prompt_tokens_sha256: r.prompt_tokens_sha256, tokens: r.tokens, logits_sha256: r.logits_sha256 },
      timings: { total_ms: Date.now() - t },
    });
  });
}).listen(Number(o['--port']), '127.0.0.1');
