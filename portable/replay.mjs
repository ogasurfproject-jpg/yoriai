// Is this really what that model answers? The signed answers of an enclave that ran the portable judge, worked out again
// here, on whatever computer this is, and compared to the last bit.
//
//   node portable/replay.mjs BUNDLE.json WEIGHTS.gguf [--threads N] [--every K] [--from I] [--limit N] [--out REPORT.json] [--dir MODULES]
//   node portable/replay.mjs summary REPORT.json...
//
// WEIGHTS.gguf is downloaded from the publisher the record names when it is not there. It is used only when its size and
// SHA-256 are the recorded ones, and the module only when its SHA-256 is the recorded one. Then the recorded request bytes
// are asked again, and for each answer three things are compared: the text, the tokens, and the SHA-256 of the bits of
// every logit the tokens were chosen from. Nothing of ours has to be believed for this. That the enclave signed the
// records is another check: python/yoriai_attested_judge.py or js/attested_judge.js.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename } from 'node:path';
import { cpuName, open } from './judge.mjs';
import { weights } from './weights.mjs';

const a = process.argv.slice(2), arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const stop = (s) => { console.error('STOP: ' + s); process.exit(2); };

// The answers of a bundle, each with the bytes sent, the bytes that came back and what they hold; stops on a byte that
// does not hash to its record.
function answersOf(bundle) {
  if (bundle?.format !== 'yoriai-attested-judge-bundle-v1') stop('not a bundle of the attested judge');
  const boot = bundle.records[0]?.body, m = /^wasm-([0-9a-f]{7})-(st32|mt32|mt64)-([0-9a-f]{64})$/.exec(boot?.llama?.build_info ?? '');
  if (!m) stop(`this run did not use the portable judge (${boot?.llama?.build_info}); python/yoriai_judge_replay.py is for it`);
  const ex = new Map(bundle.exchanges.map((e) => [e.seq, e]));
  const out = [];
  for (const r of bundle.records) {
    if (r.kind !== 'answer' || r.body.output_sha256 === null) continue;
    const e = ex.get(r.seq), request = Buffer.from(e.request_b64, 'base64'), response = Buffer.from(e.response_b64, 'base64');
    if (sha(request) !== r.body.request_sha256 || sha(response) !== r.body.response_sha256) stop(`record ${r.seq}: the bytes are not the ones it names`);
    const j = JSON.parse(response), text = j.choices[0].message.content;
    if (sha(Buffer.from(text)) !== r.body.output_sha256) stop(`record ${r.seq}: the text is not the one it names`);
    out.push({ item: r.body.item, seq: r.seq, request: request.toString('utf8'), text, tokens: j.portable.tokens, logits_sha256: j.portable.logits_sha256 });
  }
  return { boot, module: m[2], wasm_sha256: m[3], answers: out };
}

if (a[0] === 'summary') {
  const by = new Map();
  let same = 0, all = 0;
  for (const f of a.slice(1)) {
    const r = JSON.parse(readFileSync(f, 'utf8'));
    for (const x of r.answers) {
      all++; same += x.same;
      const k = `${r.model} ${x.item}`;
      by.set(k, (by.get(k) ?? new Set()).add(`${r.machine.cpu}`));
    }
    console.log(`${r.model}: ${r.answers.filter((x) => x.same).length} of ${r.answers.length} on ${r.machine.cpu}`);
  }
  console.log(`${same === all && all ? 'REPLAYS_SAME' : 'REPLAYS_DIFFER'} ${same} of ${all} replays gave the signed text, tokens and logits; ${by.size} different answers`);
  process.exit(same === all && all ? 0 : 1);
}
if (a.length < 2) stop('usage: node portable/replay.mjs BUNDLE.json WEIGHTS.gguf [--threads N] [--every K] [--from I] [--limit N] [--out REPORT.json]');
const raw = readFileSync(a[0]), run = answersOf(JSON.parse(raw)), w = run.boot.weights;
const threads = Number(arg('--threads', Math.max(1, cpus().length - 1))), every = Number(arg('--every', 1)), from = Number(arg('--from', 0)), limit = Number(arg('--limit', 1e9));
const cpu = `${process.platform} ${process.arch}, ${cpuName()}`;
console.log(`machine: ${cpu}, node ${process.version}, V8 ${process.versions.v8}`);
await weights(w, a[1]);
console.log(`weights: ${w.name}, SHA-256 ${w.sha256}, the file the record names`);
const j = await open(a[1], { kind: run.module, threads, dir: arg('--dir') });
if (j.wasm_sha256 !== run.wasm_sha256) stop(`the module here is ${j.wasm_sha256}, the run's was ${run.wasm_sha256}`);
console.log(`module: ${run.module}, SHA-256 ${j.wasm_sha256}, the one the record names; ${threads} threads`);
const rows = [];
for (let i = from; i < run.answers.length && rows.length < limit; i += every) {
  const x = run.answers[i], t = Date.now(), r = j.ask(x.request);
  const text = r.content === x.text, tokens = JSON.stringify(r.tokens) === JSON.stringify(x.tokens), logits = r.logits_sha256 === x.logits_sha256;
  rows.push({ item: x.item, seq: x.seq, text, tokens, logits, same: text && tokens && logits, logits_sha256: r.logits_sha256 ?? null, seconds: (Date.now() - t) / 1000, ...(r.error ? { error: r.error } : {}) });
  const o = rows.at(-1);
  console.log(`${x.item} ${o.same ? 'same' : `DIFFERS (text ${text}, tokens ${tokens}, logits ${logits})`} ${(o.logits_sha256 ?? '').slice(0, 16)} ${o.seconds.toFixed(1)} s ${x.text.slice(0, 120)}`);
}
const same = rows.filter((x) => x.same).length;
if (arg('--out')) {
  writeFileSync(arg('--out'), JSON.stringify({ format: 'yoriai-portable-replay-v1', bundle: basename(a[0]), bundle_sha256: sha(raw), model: w.name, weights_sha256: w.sha256, module: run.module,
    wasm_sha256: j.wasm_sha256, js_sha256: j.js_sha256, threads, machine: { cpu, node: process.version, v8: process.versions.v8 }, same, of: rows.length, answers: rows }, null, 1) + '\n');
}
console.log(`${same === rows.length && rows.length ? 'PORTABLE_REPLAY_SAME' : 'PORTABLE_REPLAY_DIFFERS'} ${same} of ${rows.length} answers: the signed text, the signed tokens and the same bits in every logit`);
process.exit(same === rows.length && rows.length ? 0 : 1);
