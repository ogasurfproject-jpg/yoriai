// SPDX-License-Identifier: Apache-2.0
// What the page asks of this computer, off the page's own thread: check the signed records, fetch the model's file and hash it,
// start the portable judge (../portable) and ask it the recorded request.
import { Sha256 } from './sha256.mjs'
import { checkBundle } from './js/attested_judge.js'

const post = (m) => postMessage(m)
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const digest = async (b) => hex(await crypto.subtle.digest('SHA-256', b))
const bytesOf = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()) }
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const S = { bundle: null, judge: null, engine: null, file: null }

// The bundle, checked as js/attested_judge.js checks it, and its answers with the bytes that were sent and came back. Every
// byte shown is hashed here and compared with the signed record.
async function open ({ bundle, policy }) {
  const raw = await bytesOf(bundle); const b = JSON.parse(new TextDecoder().decode(raw)); const p = JSON.parse(new TextDecoder().decode(await bytesOf(policy)))
  const v = await checkBundle(b, p); const boot = b.records[0].body; const m = /^wasm-([0-9a-f]{7})-(st32|mt32|mt64)-([0-9a-f]{64})$/.exec(boot.llama.build_info)
  if (!m) throw new Error('this run did not use the portable judge')
  const ex = new Map(b.exchanges.map((e) => [e.seq, e])); const answers = []
  for (const r of b.records) {
    if (r.kind !== 'answer' || r.body.output_sha256 === null) continue
    const q = unb64(ex.get(r.seq).request_b64); const a = unb64(ex.get(r.seq).response_b64)
    if (await digest(q) !== r.body.request_sha256 || await digest(a) !== r.body.response_sha256) throw new Error(`record ${r.seq}: the bytes are not the ones it names`)
    const j = JSON.parse(new TextDecoder().decode(a)); const text = j.choices[0].message.content
    if (await digest(new TextEncoder().encode(text)) !== r.body.output_sha256) throw new Error(`record ${r.seq}: the text is not the one it names`)
    answers.push({ item: r.body.item, request: new TextDecoder().decode(q), text, tokens: j.portable.tokens, logits: j.portable.logits_sha256, block: r.body.block.height, seconds: (j.timings?.total_ms ?? 0) / 1000 })
  }
  S.bundle = { boot, kind: m[2], wasm: m[3] }
  return { verdict: v.verdict, checks: v.checks, boot: b.records[0].boot, weights: boot.weights, kind: m[2], wasm: m[3], image: p.enclave.image_digests[0], answers }
}

// The model's file. It is written to this site's private storage in the browser as it arrives, so that a second visit does not
// fetch it again, and hashed in full every time.
async function get ({ url, size, sha256 }) {
  let root = null; try { root = await navigator.storage.getDirectory() } catch {}
  const name = sha256 + '.gguf'; const buf = new Uint8Array(1 << 22)
  let handle = null; let ah = null; let parts = []
  if (root) {
    try { handle = await root.getFileHandle(name, { create: true }); ah = await handle.createSyncAccessHandle() } catch (e) { handle = null; if (/lock|modif/i.test(String(e.name) + e.message)) throw new Error('another tab is using this file') }
  }
  let n = 0; let h = new Sha256(); let last = 0
  const tell = (phase) => { const t = Date.now(); if (t - last > 150 || n === size) { last = t; post({ ev: 'file', phase, n, size }) } }
  const again = () => { n = 0; h = new Sha256(); parts = []; if (ah) ah.truncate(0) }
  try {
    if (ah) {
      const had = ah.getSize(); if (had > size) ah.truncate(0)
      else while (n < had) { const k = ah.read(buf, { at: n }); if (!k) break; h.update(buf.subarray(0, k)); n += k; tell('read') }
    }
    for (let k = 1; n < size; k++) {
      try {
        const r = await fetch(url, n ? { headers: { range: `bytes=${n}-` } } : {})
        if (n && r.status === 200) again(); else if (n ? r.status !== 206 : !r.ok) throw new Error(`HTTP ${r.status}`)
        for (const g = r.body.getReader(); ;) {
          const { done, value } = await g.read(); if (done) break
          if (ah) { let w = 0; while (w < value.length) w += ah.write(value.subarray(w), { at: n + w }) } else parts.push(value)
          h.update(value); n += value.length; tell('fetch')
          if (n > size) throw new Error('the file is longer than the recorded one')
        }
      } catch (e) {
        if (/quota/i.test(e.name + e.message)) throw new Error('this browser gives the page too little storage for the file')
        if (n > size || k > 6) throw e
        post({ ev: 'file', phase: 'wait', n, size, why: String(e.message) }); await new Promise((r) => setTimeout(r, 2000 * k))
      }
    }
    if (ah) ah.flush()
  } finally { if (ah) ah.close() }
  const got = h.hex()
  if (got !== sha256) { if (root && handle) await root.removeEntry(name).catch(() => {}); return { got, ok: false } }
  S.file = handle ? await handle.getFile() : new File(parts, 'model.gguf')
  return { got, ok: true, kept: !!handle }
}

async function engine ({ base, threads }) {
  const { kind, wasm: want } = S.bundle; const wasm = await bytesOf(`${base}yoriai-judge-${kind}.wasm`); const got = await digest(wasm)
  if (got !== want) return { got, ok: false }
  const make = (await import(`${base}yoriai-judge-${kind}.mjs`)).default
  // the 64-bit module of this version cannot hand over the text as it grows: its glue meets a 64-bit address there
  const onPiece = kind === 'mt64' ? undefined : (s) => post({ ev: 'piece', s })
  const j = await make({ threads: Math.max(0, threads - 1), wasmBinary: wasm.buffer, printErr: () => {}, onPiece, onStep: (n) => post({ ev: 'step', n }) })
  j.FS.mkdir('/model'); j.FS.mount(j.FS.filesystems.WORKERFS, { files: [new File([S.file], 'model.gguf')] }, '/model')
  const rc = j.ccall('yj_load', 'number', ['string', 'number', 'number'], ['/model/model.gguf', threads, 4096])
  if (rc !== 0) throw new Error(`the model did not load (${rc}); this computer may have too little free memory`)
  S.judge = j
  return { got, ok: true, threads }
}

const DO = {
  open, get, engine,
  ask: async ({ request }) => { const t = performance.now(); const r = JSON.parse(S.judge.ccall('yj_ask', 'string', ['string'], [request])); return { ...r, seconds: (performance.now() - t) / 1000 } },
  kept: async () => { const out = []; try { const root = await navigator.storage.getDirectory(); for await (const [k, v] of root.entries()) if (k.endsWith('.gguf')) out.push({ name: k, size: (await v.getFile()).size }) } catch {} return out },
  forget: async () => { const root = await navigator.storage.getDirectory(); for await (const k of root.keys()) if (k.endsWith('.gguf')) await root.removeEntry(k).catch(() => {}); return true }
}
onmessage = async ({ data }) => {
  try { post({ id: data.id, value: await DO[data.cmd](data.arg ?? {}) }) } catch (e) { post({ id: data.id, error: String(e?.message ?? e) }) }
}
