// Does the portable judge give the same answers, to the last bit, on machines that have nothing in common?
//
//   node portable/cross.mjs names                                    the models of models.json, as JSON
//   node portable/cross.mjs run NAME FOLDER [--threads N] [--dir MODULES] [--every K] [--limit N] [--module KIND]
//        fetches the weights into FOLDER, checks their SHA-256, asks every K-th of the 180 questions, writes FOLDER/report.json
//        a machine that cannot do it leaves a report that says so
//   node portable/cross.mjs compare REPORT.json...                   each question: is every logit the same on every machine?
//   node portable/cross.mjs table REPORT.json...                     the same count as a table
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { open as openFile } from 'node:fs/promises';
import { cpus, release, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './judge.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODELS = JSON.parse(readFileSync(join(HERE, 'models.json'), 'utf8')).models;
// The request bytes are the recorded ones of the council of eight, the same for every model.
const BUNDLE = join(HERE, '..', 'records', 'attested-judge-2', 'bundle_qwen3-8b-q4_k_m.json');
const [cmd, ...a] = process.argv.slice(2);
const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const sha = (b) => createHash('sha256').update(b).digest('hex');

// Node.js does not know the name of an ARM processor on Linux; lscpu does.
function cpuName() {
  const m = cpus()[0]?.model.trim();
  if (m && m !== 'unknown') return m;
  try { return /^Model name:\s*(.+)$/m.exec(execFileSync('lscpu', { encoding: 'utf8' }))[1].trim(); } catch { return 'unknown'; }
}

async function weights(m, folder) {
  const path = join(folder, m.name + '.gguf');
  for (let k = 1; !existsSync(path + '.ok'); k++) {
    try {
      const r = await fetch(m.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const h = createHash('sha256'), f = await openFile(path, 'w');
      let n = 0;
      for await (const c of r.body) { h.update(c); await f.write(c); n += c.length; }
      await f.close();
      const got = h.digest('hex');
      if (n !== m.size || got !== m.sha256) throw new Error(`the file is not the pinned one: ${n} bytes, ${got}`);
      writeFileSync(path + '.ok', got);
    } catch (e) {
      console.log(`download ${k}: ${e.message}`);
      if (k === 5) throw e;
      await new Promise((d) => setTimeout(d, 10000 * k));
    }
  }
  const h = createHash('sha256');
  for await (const c of createReadStream(path)) h.update(c);
  if (h.digest('hex') !== m.sha256) throw new Error('the file on disk is not the pinned one');
  return path;
}

if (cmd === 'names') {
  console.log(JSON.stringify(MODELS.map((m) => m.name)));
} else if (cmd === 'run') {
  const m = MODELS.find((x) => x.name === a[0]);
  if (!m) throw new Error('no such model in models.json');
  const threads = Number(arg('--threads', Math.max(1, cpus().length - 1))), kind = arg('--module', m.module);
  const cpu = `${process.platform} ${process.arch}, ${cpuName()}`;
  console.log(`machine: ${cpu}, ${cpus().length} CPUs, ${(totalmem() / 2 ** 30).toFixed(0)} GiB, ${release()}, node ${process.version}, V8 ${process.versions.v8}`);
  const machine = { cpu, node: process.version, v8: process.versions.v8 };
  const leave = (r) => writeFileSync(join(a[1], 'report.json'), JSON.stringify(r, null, 1) + '\n');
  leave({ format: 'yoriai-portable-report-v1', model: m.name, machine, error: 'the run did not reach its end' });
  process.on('uncaughtException', (e) => {
    leave({ format: 'yoriai-portable-report-v1', model: m.name, machine, error: String(e?.message ?? e).slice(0, 300) });
    console.log('PORTABLE_RUN_STOPPED ' + (e?.stack ?? e));
    process.exit(0);
  });
  const path = await weights(m, a[1]);
  console.log(`weights: ${m.name} ${m.sha256}`);
  const j = await open(path, { kind, threads, dir: arg('--dir') });
  console.log(`module: ${kind} ${j.wasm_sha256}, ${threads} threads`);
  const all = JSON.parse(readFileSync(BUNDLE, 'utf8')), every = Number(arg('--every', 15)), limit = Number(arg('--limit', 180));
  const ids = JSON.parse(Buffer.from(all.job_b64, 'base64')).items.map((i) => i.id);
  const answers = [];
  for (let i = 0; i < ids.length && answers.length < limit; i += every) {
    const request = Buffer.from(all.exchanges[i].request_b64, 'base64').toString();
    const t = Date.now(), r = j.ask(request);
    if (r.error) throw new Error(`${ids[i]}: ${r.error}`);
    answers.push({ id: ids[i], request_sha256: sha(request), content: r.content, finish_reason: r.finish_reason, prompt_tokens: r.prompt_tokens,
      completion_tokens: r.completion_tokens, tokens_sha256: sha(JSON.stringify(r.tokens)), logits_sha256: r.logits_sha256, seconds: (Date.now() - t) / 1000 });
    console.log(`${ids[i]} ${r.logits_sha256.slice(0, 16)} ${answers.at(-1).seconds.toFixed(1)} s ${r.content.slice(0, 160)}`);
  }
  const report = { format: 'yoriai-portable-report-v1', model: m.name, weights_sha256: m.sha256, module: kind, wasm_sha256: j.wasm_sha256, js_sha256: j.js_sha256,
    threads, machine, answers };
  leave(report);
  console.log('REPORT ' + JSON.stringify(report));
  console.log(`PORTABLE_RUN_OK ${answers.length} answers`);
  process.exit(0);
} else if (cmd === 'compare' || cmd === 'table') {
  const by = new Map();
  for (const f of a) { const r = JSON.parse(readFileSync(f, 'utf8')); by.set(r.model, [...(by.get(r.model) ?? []), r]); }
  let same = 0, all = 0;
  const rows = [], off = [], odd = [];
  for (const [model, every] of [...by].sort()) {
    const rs = every.filter((r) => !r.error).sort((x, y) => (x.machine.cpu < y.machine.cpu ? -1 : 1));
    for (const r of every) if (r.error) off.push(`${model} on ${r.machine.cpu}: ${r.error}`);
    if (rs.length < 2) { off.push(`${model}: fewer than two machines gave answers, so nothing is compared`); continue; }
    if (new Set(rs.map((r) => r.wasm_sha256)).size !== 1 || new Set(rs.map((r) => r.weights_sha256)).size !== 1) throw new Error(`${model}: not the same module and weights everywhere`);
    const ids = [...new Set(rs.flatMap((r) => r.answers.map((x) => x.id)))];
    let n = 0, words = 0;
    for (const id of ids) {
      const xs = rs.map((r) => r.answers.find((x) => x.id === id)).filter(Boolean);
      const texts = new Set(xs.map((x) => x.content)).size, logits = new Set(xs.map((x) => x.logits_sha256)).size, asked = new Set(xs.map((x) => x.request_sha256)).size;
      if (asked !== 1) throw new Error(`${model} ${id}: not the same request everywhere`);
      if (texts === 1) words++;
      if (xs.length === rs.length && texts === 1 && logits === 1) n++;
      else odd.push(`${model} ${id}: ${xs.length} of ${rs.length} machines, ${texts} texts, ${logits} sets of logits`);
    }
    same += n;
    all += ids.length;
    rows.push({ model, module: rs[0].module, wasm: rs[0].wasm_sha256, ids: ids.length, n, words, machines: rs });
  }
  const verdict = `${same === all && all > 0 ? 'PORTABLE_SAME' : 'PORTABLE_DIFFERS'} ${same} of ${all} (question, model) pairs have the same text and the same bits in every logit on every machine`;
  if (cmd === 'compare') {
    for (const r of rows) {
      console.log(`\n${r.model}, module ${r.module} ${r.wasm.slice(0, 16)}: ${r.n} of ${r.ids}`);
      for (const x of r.machines) console.log(`  ${x.machine.cpu}, ${x.threads} threads, V8 ${x.machine.v8}, ${(x.answers.reduce((s, y) => s + y.seconds, 0) / x.answers.length).toFixed(0)} s a question`);
    }
    for (const x of [...odd, ...off]) console.log('  ' + x);
  } else {
    console.log('| model | machines | questions | same text on all | same bits in every logit on all |\n|---|---|---|---|---|');
    for (const r of rows) console.log(`| \`${r.model}\` | ${r.machines.map((x) => `${x.machine.cpu}, ${x.threads} threads`).join('<br>')} | ${r.ids} | ${r.words} | ${r.n} |`);
    for (const x of [...odd, ...off]) console.log(`\n- ${x}`);
  }
  console.log(`\n${verdict}`);
  if (cmd === 'compare' && !verdict.startsWith('PORTABLE_SAME')) process.exitCode = 1;
} else {
  console.error('usage: node portable/cross.mjs names | run NAME FOLDER | compare REPORT.json... | table REPORT.json...');
  process.exit(2);
}
