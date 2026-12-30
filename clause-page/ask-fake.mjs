// SPDX-License-Identifier: Apache-2.0
// For ask-test.mjs only, never in the folder that build.mjs makes: a stand-in for the glue of the engine (portable/modules/yoriai-judge-*.mjs).
// The test puts it in place of the glue after building, so that replay/worker.mjs runs as it is: it checks the signed record, fetches the file,
// hashes it, compares the engine's bytes, and then loads this instead of the engine. The stand-in answers at once and always the same, by
// what the first line of the judge's file says: vote=OPTION, vote=first (the first option as listed, so the answer turns with the order),
// or vote=long (an answer cut off after 512 tokens). What the test wants it to do besides comes from /fake-control.json: wait some
// milliseconds before each answer, fail to load, or stop at the N-th answer of one judge.

// What the stand-in answers to one request, as the engine's yj_ask gives it. Sha256: replay/sha256.mjs.
export function answerFor(rule, request, Sha256) {
  const hex = (s) => new Sha256().update(new TextEncoder().encode(s)).hex();
  const r = JSON.parse(request), user = r.messages.at(-1).content, id = /\nItems:\n\[([A-Z][0-9]{2,3})\]/.exec(user)[1];
  const listed = [...user.split("Options (id: meaning):\n")[1].split("\n\n")[0].matchAll(/^ {2}([a-z][a-z0-9_]{0,31}):/gm)].map((m) => m[1]);
  const want = /vote=([a-z_]+)/.exec(rule)[1], seed = parseInt(hex(rule + user).slice(0, 8), 16);
  const tokens = (n) => Array.from({ length: n }, (_, i) => (seed + i * 7919) % 150000);
  if (want === "long") return { content: `{"item": "${id}", "reason": "${"x".repeat(300)}`, finish_reason: "length", prompt_tokens: 400 + (seed % 50), completion_tokens: 512, prompt_tokens_sha256: hex(user), tokens: tokens(512), logits_sha256: hex("logits " + rule + user) };
  const vote = want === "first" ? listed[0] : want;
  const content = `{"item": "${id}", "reason": "The test judge votes ${vote}.", "vote": "${vote}"}`;
  return { content, finish_reason: "stop", prompt_tokens: 400 + (seed % 50), completion_tokens: 24, prompt_tokens_sha256: hex(user), tokens: tokens(24), logits_sha256: hex("logits " + rule + user) };
}

export default async function make() {
  const { Sha256 } = await import(new URL("../sha256.mjs", import.meta.url).href);
  const control = await fetch(new URL("/fake-control.json", import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  let file = null, rule = "", n = 0;
  const wait = (ms) => { if (ms) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
  return {
    FS: { mkdir() {}, filesystems: { WORKERFS: {} }, mount(_, { files }) { file = files[0]; } },
    ccall(name, _ret, _types, args) {
      if (name === "yj_load") { rule = new TextDecoder().decode(new FileReaderSync().readAsArrayBuffer(file.slice(0, 120))).split("\n")[1] ?? ""; return control.noload ? 1 : 0; }
      if (name === "yj_ask") {
        n++; wait(control.delay ?? 0);
        if (control.fail && rule.includes(`name=${control.fail}`) && n === control.at) return JSON.stringify({ error: "the test stopped it here" });
        return JSON.stringify(answerFor(rule, args[0], Sha256));
      }
      throw new Error(`the stand-in has no ${name}`);
    },
  };
}
