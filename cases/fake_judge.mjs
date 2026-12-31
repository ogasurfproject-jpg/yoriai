// A judge without a model, for ways_test.mjs: it reads the grammar of each request and answers in its form, with words and
// votes drawn from the SHA-256 of the request, so the same request always gets the same answer. Prompt tokens are guessed
// from the bytes, and a request that would not fit in 4,096 tokens is refused as the engine refuses it.
//   node ways/fake_judge.mjs WASM_SHA256       (WAYS_FAKE_DIE_AFTER=N: stop after N answers, as a machine that breaks down)
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';

const sha = (b) => createHash('sha256').update(b).digest('hex');
let left = Number(process.env.WAYS_FAKE_DIE_AFTER ?? Infinity);

// A grammar of the shapes ways.mjs writes: rules of strings, character classes, names, groups, | and {m,n}.
export function grammarOf(text) {
  const rules = {};
  for (const line of text.split('\n')) { if (!line.trim()) continue; const m = /^(\w+) ::= (.*)$/.exec(line); if (!m) throw new Error('not a rule: ' + line); rules[m[1]] = m[2]; }
  const parse = (src) => {
    let i = 0;
    const ws = () => { while (src[i] === ' ') i++; };
    const alt = () => { const xs = [seq()]; ws(); while (src[i] === '|') { i++; xs.push(seq()); ws(); } return xs.length === 1 ? xs[0] : { alt: xs }; };
    const seq = () => { const xs = []; for (;;) { ws(); if (i >= src.length || src[i] === '|' || src[i] === ')') break; xs.push(rep(atom())); } return xs.length === 1 ? xs[0] : { seq: xs }; };
    const rep = (x) => { const m = /^\{(\d+)(?:,(\d+))?\}/.exec(src.slice(i)); if (!m) return x; i += m[0].length; return { rep: x, lo: Number(m[1]), hi: Number(m[2] ?? m[1]) }; };
    const atom = () => {
      if (src[i] === '"') { let e = i + 1; while (src[e] !== '"') e += src[e] === '\\' ? 2 : 1; const v = JSON.parse(src.slice(i, e + 1)); i = e + 1; return { lit: v }; }
      if (src[i] === '[') { let e = i + 1; while (src[e] !== ']') e += src[e] === '\\' ? 2 : 1; const c = new RegExp(src.slice(i, e + 1), 'u'); i = e + 1; return { cls: c }; }
      if (src[i] === '(') { i++; const x = alt(); if (src[i] !== ')') throw new Error('no )'); i++; return x; }
      const m = /^\w+/.exec(src.slice(i)); if (!m) throw new Error('not understood at ' + src.slice(i)); i += m[0].length; return { ref: m[0] };
    };
    const x = alt(); if (i !== src.length) throw new Error('left over: ' + src.slice(i)); return x;
  };
  return Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, parse(v)]));
}
const WORDS = ['the', 'promise', 'paid', 'by', '7 June 2026', 'deadline', '2026-06-07', '120', 'within', 'days', 'after', 'kept', 'so', 'and', 'text', 'Monday', '450', 'half', 'is', 'late'];
export function produce(g, seed) {
  let n = 0; const rnd = (k) => parseInt(sha(seed + ' ' + n++).slice(0, 8), 16) % k;
  const go = (x) => {
    if (x.lit !== undefined) return x.lit;
    if (x.ref) return go(g[x.ref]);
    if (x.seq) return x.seq.map(go).join('');
    if (x.alt) return go(x.alt[rnd(x.alt.length)]);
    if (x.rep) {
      if (x.rep.ref === 'char' || x.rep.cls) {   // text: words up to a length drawn between lo and hi, sometimes all of hi
        const cls = x.rep.cls ?? g[x.rep.ref].cls, want = rnd(5) === 0 ? x.hi : x.lo + rnd(Math.min(x.hi, 160) - x.lo + 1); let t = '';
        while (t.length < want) t += (t ? ' ' : '') + WORDS[rnd(WORDS.length)];
        t = t.slice(0, want); for (const c of t) if (!cls.test(c)) throw new Error('the class refuses ' + c); return t;
      }
      return Array.from({ length: x.lo + rnd(x.hi - x.lo + 1) }, () => go(x.rep)).join('');
    }
    throw new Error('a part of the grammar this judge cannot make');
  };
  return go(g.root);
}

if (process.argv[1] && process.argv[1].endsWith('fake_judge.mjs')) {
  console.log(JSON.stringify({ ready: process.argv[2] }));
  for await (const line of createInterface({ input: process.stdin })) {
    if (left-- <= 0) process.exit(3);
    const req = JSON.parse(JSON.parse(line)), h = sha(JSON.stringify(req)), bytes = Buffer.byteLength(req.messages.map((m) => m.content).join(''));
    const prompt = Math.round(60 + 0.26 * bytes);
    if (prompt + req.max_tokens > 4096) { console.log(JSON.stringify({ error: 'the request does not fit in the context' })); continue; }
    let content = produce(grammarOf(req.grammar), h), n = Math.ceil(content.length / 3) + 1, end = 'stop';
    if (parseInt(h.slice(8, 10), 16) < 8 || n > req.max_tokens) { n = req.max_tokens; content = content.slice(0, Math.min(content.length - 1, 3 * n)); end = 'length'; }   // about one answer in 32 is cut off
    console.log(JSON.stringify({ content, finish_reason: end, prompt_tokens: prompt, completion_tokens: n, prompt_tokens_sha256: sha('p' + h), tokens: Array.from({ length: n }, (_, k) => k), logits_sha256: sha('l' + h) }));
  }
}
