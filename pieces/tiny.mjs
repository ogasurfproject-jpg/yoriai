// SPDX-License-Identifier: Apache-2.0
// A small model with random weights and the steps of a real one, for the test: node pieces/tiny.mjs OUT.gguf [mistral3|qwen3|granite|gemma4]
// It says nothing sensible. Its weights are stored as q4_K and q6_K, like those of the models the council asked.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function tiny (arch = 'mistral3', { layers = arch === 'gemma4' ? 5 : 2, d = 512, heads = arch === 'gemma4' ? 4 : 8, kv = arch === 'gemma4' ? 1 : 2, head = 64, ff = 1024 } = {}) {
  const G = arch === 'gemma4', P = 256, near = (i) => i % 3 !== 2           // gemma4: most layers look at near words only, and the last two use the memory of others
  let s = 0x9e3779b9; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0 }        // the same numbers every time
  const parts = [], u32 = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x); return b }, u64 = (x) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(x)); return b }, f32 = (x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); return b }
  const str = (x) => { const b = Buffer.from(x); return Buffer.concat([u64(b.length), b]) }, meta = []
  const put = { u: (k, v) => meta.push([k, u32(4), u32(v)]), f: (k, v) => meta.push([k, u32(6), f32(v)]), s: (k, v) => meta.push([k, u32(8), str(v)]), b: (k, v) => meta.push([k, u32(7), Buffer.from([v ? 1 : 0])]), bs: (k, v) => meta.push([k, u32(9), u32(7), u64(v.length), Buffer.from(v.map((x) => (x ? 1 : 0)))]),
    ss: (k, v) => meta.push([k, u32(9), u32(8), u64(v.length), ...v.map(str)]), is: (k, v) => meta.push([k, u32(9), u32(5), u64(v.length), ...v.map(u32)]) }
  // one token a byte, as GPT-2 writes bytes, and three marks
  const plain = [...Array(94).keys()].map((i) => i + 33).concat([...Array(12).keys()].map((i) => i + 161), [...Array(82).keys()].map((i) => i + 174)); let extra = 256
  const words = [...Array(256).keys()].map((b) => String.fromCharCode(plain.includes(b) ? b : extra++)).concat(['th', '<s>', '</s>', '<turn>']), V = words.length
  put.s('general.architecture', arch); put.s('general.name', 'tiny'); put.u('general.file_type', 15)
  const a = (k) => `${arch}.${k}`
  put.u(a('context_length'), 8192); put.u(a('embedding_length'), d); put.u(a('block_count'), layers); put.u(a('feed_forward_length'), ff); put.u(a('attention.head_count'), heads); put.u(a('attention.head_count_kv'), kv)
  put.u(a('attention.key_length'), head); put.u(a('attention.value_length'), head); put.u(a('rope.dimension_count'), head); put.f(a('rope.freq_base'), 10000); put.f(a('attention.layer_norm_rms_epsilon'), 1e-5); put.u(a('vocab_size'), V)
  if (arch === 'mistral3') { put.f(a('attention.temperature_scale'), 0.1); put.s(a('rope.scaling.type'), 'yarn'); put.f(a('rope.scaling.factor'), 16); put.u(a('rope.scaling.original_context_length'), 16384); put.f(a('rope.scaling.yarn_log_multiplier'), 1) }
  if (arch === 'granite') { put.f(a('logit_scale'), 8); put.f(a('residual_scale'), 0.22); put.f(a('embedding_scale'), 12); put.f(a('attention.scale'), 0.015625) }
  if (G) { put.u(a('attention.shared_kv_layers'), 2); put.bs(a('attention.sliding_window_pattern'), [...Array(layers).keys()].map(near)); put.u(a('attention.sliding_window'), 512); put.f(a('rope.freq_base_swa'), 1000); put.u(a('embedding_length_per_layer_input'), P); put.u(a('attention.key_length_swa'), head); put.u(a('attention.value_length_swa'), head); put.u(a('rope.dimension_count_swa'), head); put.f(a('final_logit_softcapping'), 30) }
  put.s('tokenizer.ggml.model', 'gpt2'); put.s('tokenizer.ggml.pre', 'gpt-2'); put.ss('tokenizer.ggml.tokens', words); put.is('tokenizer.ggml.token_type', words.map((_, i) => (i < 257 ? 1 : 3))); put.ss('tokenizer.ggml.merges', ['t h'])
  put.u('tokenizer.ggml.bos_token_id', 257); put.u('tokenizer.ggml.eos_token_id', 258); put.b('tokenizer.ggml.add_bos_token', true)
  put.s('tokenizer.chat_template', '{% for m in messages %}<turn>{{ m.role }}: {{ m.content }}{% endfor %}<turn>')
  const half = (x) => { const e = Math.floor(Math.log2(x)), b = Buffer.alloc(2); b.writeUInt16LE(e < -14 ? Math.round(x * 2 ** 24) : ((e + 15) << 10) | Math.round((x / 2 ** e - 1) * 1024)); return b }, noise = (n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i += 4) b.writeUInt32LE(rnd(), i); return b }
  const T = [], one = (name, n) => T.push([name, [n], 0, Buffer.concat([...Array(n)].map(() => f32(0.9 + (rnd() % 1000) / 5000)))])
  const mat = (name, n, m, k = 12) => { const B = []; for (let i = 0; i < n * m / 256; i++) B.push(k === 12 ? Buffer.concat([half(0.00006), half(0.0004), noise(140)]) : Buffer.concat([noise(208), half(0.00003)])); T.push([name, [n, m], k, Buffer.concat(B)]) }
  mat('token_embd.weight', d, V, 14); one('output_norm.weight', d)
  if (G) { mat('per_layer_token_embd.weight', P * layers, V, 14); mat('per_layer_model_proj.weight', d, P * layers); one('per_layer_proj_norm.weight', P); T.push(['rope_freqs.weight', [head / 2], 0, Buffer.concat([...Array(head / 2)].map(() => f32(1)))]) }
  for (let i = 0; i < layers; i++) {
    const p = (x) => `blk.${i}.${x}.weight`
    one(p('attn_norm'), d); mat(p('attn_q'), d, heads * head); mat(p('attn_k'), d, kv * head); mat(p('attn_v'), d, kv * head, i % 2 ? 14 : 12); mat(p('attn_output'), heads * head, d)
    if (arch === 'qwen3' || G) { one(p('attn_q_norm'), head); one(p('attn_k_norm'), head) }
    if (G) { one(p('post_attention_norm'), d); one(p('post_ffw_norm'), d); one(p('layer_output_scale'), 1); mat(p('inp_gate'), d, P); mat(p('proj'), P, d); one(p('post_norm'), d) }
    one(p('ffn_norm'), d); mat(p('ffn_gate'), d, ff); mat(p('ffn_up'), d, ff); mat(p('ffn_down'), ff, d, i % 2 ? 14 : 12)
  }
  parts.push(u32(0x46554747), u32(3), u64(T.length), u64(meta.length)); for (const [k, ...v] of meta) parts.push(str(k), ...v)
  let at = 0; for (const [name, ne, type, b] of T) { parts.push(str(name), u32(ne.length), ...ne.map(u64), u32(type), u64(at)); at = Math.ceil((at + b.length) / 32) * 32 }
  const head0 = Buffer.concat(parts), pad = (b) => Buffer.concat([b, Buffer.alloc((32 - b.length % 32) % 32)])
  return Buffer.concat([pad(head0), ...T.map((t) => pad(t[3]))])
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const b = tiny(process.argv[3]); writeFileSync(process.argv[2], b); console.log(`${b.length} bytes`) }
