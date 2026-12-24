// SPDX-License-Identifier: Apache-2.0
// What the page runs, in a worker: unpack the published files, recompute the choice of questions, check every bundle
// with the repository's own checker, read the votes out of the providers' bytes, measure them, and try the forgeries a
// reader asks for. Nothing here fetches anything.
import { canonical } from './log.js'
import { b64, checkBundle, keysetHash, recordHash, selectQuestions, withoutSig } from './enclave_fetch.js'
import { bundleVotes, readAnswer } from './enclave_answer.js'
import { checkHeader, hex, MAX_TARGET, sha256, unb64, dsha256, unhex } from './x509ct.js'
import { measure } from './measure.js'
import { fallback, nativeWorks, publicKey, sign } from './ed25519.mjs'

const dec = new TextDecoder(); const enc = new TextEncoder()
const parse = (bytes) => JSON.parse(dec.decode(bytes))
export const S = { files: null, policy: null, defn: null, people: null, results: {}, votes: {}, signatures: 0 }

// Counts the signatures checked and picks this browser's own Ed25519 when it works.
export async function useCrypto (native, force) {
  const base = !force && native && native.subtle && await nativeWorks(native) ? native : fallback
  return {
    native: base === native,
    subtle: { importKey: (...a) => base.subtle.importKey(...a), verify: (...a) => { S.signatures++; return base.subtle.verify(...a) }, sign: (...a) => base.subtle.sign(...a) }
  }
}

export async function load (packed, unpack) {
  S.files = await unpack(packed)
  const want = new Map(dec.decode(S.files.SHA256SUMS).trim().split('\n').map((l) => { const [h, n] = l.split(/\s+/); return [n, h] }))
  const list = []
  for (const [name, h] of want) list.push({ name, size: S.files[name].length, sha256: h, ok: hex(await digest(S.files[name])) === h })
  S.policy = parse(S.files['check_policy.json'])
  S.policy.log.min_cosigners = S.policy.log.witnesses.length // every pinned witness, stricter than the published policy's three
  S.defn = parse(S.files['questions.json']); S.people = parse(S.files['people_counts.json'])
  return list
}
async function digest (b) { return globalThis.crypto && globalThis.crypto.subtle ? new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', b)) : sha256(b) }

export const NAMES = ['anthropic', 'openai', 'gemini', 'xai'].flatMap((p) => [p + '_trial', p])
const bundle = (name) => parse(S.files[`bundle_${name}.json`])

export function wall () {
  const b = bundle('openai'); const start = b.records.find((r) => r.kind === 'run_start' && r.body.run === b.run).body
  const block = start.selection_block
  const h = hex(dsha256(unhex(block.header)).reverse())
  const ids = b.questions.questions.map((q) => q.id)
  const k = start.plan.selection.k
  const scores = ids.map((id) => [id, hex(sha256(enc.encode('yoriai-enclave-select-v1\n' + h + '\n' + id)))])
  const sel = selectQuestions(ids, h, k)
  const head = checkHeader(block, MAX_TARGET)
  return { height: block.height, hash: h, header: block.header, ok: h === block.hash && head.ok, time: head.time, ids, k, scores: Object.fromEntries(scores), selected: sel, same: JSON.stringify(sel) === JSON.stringify(start.selected), texts: Object.fromEntries(b.questions.questions.map((q) => [q.id, q.text])) }
}

export async function check (name) {
  const b = bundle(name); const t = Date.now()
  const r = await checkBundle(b, S.policy)
  const out = { name, verdict: r.verdict, checks: r.checks, ms: Date.now() - t, calls: b.records.filter((x) => x.kind === 'call' && x.body.run === b.run).length }
  if (!name.endsWith('_trial')) {
    const v = bundleVotes(b, r, S.defn)
    if (v.error) out.error = v.error; else { Object.assign(S.votes, v.votes); out.models = Object.keys(v.votes); out.missing = v.missing.length }
    S.selected = v.selected
  }
  S.results[name] = r.verdict
  return out
}

export function count () {
  const pc = S.people; const sel = S.selected
  const args = { votes: S.votes, options: S.defn.options.map((o) => o.id) }
  args.gold = Object.fromEntries(sel.filter((q) => pc.items[q] && pc.items[q].gold).map((q) => [q, pc.items[q].gold]))
  args.reference = Object.fromEntries(sel.filter((q) => (pc.reference || {})[q]).map((q) => [q, pc.reference[q]]))
  const m = measure(args)
  const pub = parse(S.files['votes.json'])
  let same = 0; let n = 0
  for (const a of Object.keys(S.votes)) for (const q of sel) { n++; if (S.votes[a][q] === pub.votes[a][q]) same++ }
  return { votes: S.votes, selected: sel, models: Object.keys(S.votes), gold: args.gold, effective: m.effective_voters, baseline: m.item_baseline && m.item_baseline.mean, accuracy: m.gold && m.gold.accuracy, published: pub.measure.effective_voters, same, n }
}

// ---- forgeries ----
const randomSeed = () => { const c = globalThis.crypto; const s = new Uint8Array(32); if (c && c.getRandomValues) c.getRandomValues(s); else s.forEach((_, i) => { s[i] = Math.random() * 256 }); return s }
const provOf = (model) => (/^claude/.test(model) ? 'anthropic' : /^gpt/.test(model) ? 'openai' : /^gemini/.test(model) ? 'gemini' : 'xai')
const modelOf = (r) => { try { return JSON.parse(dec.decode(unb64(r.body.request.body_b64))).model } catch { return null } }
const bin = (u) => { let s = ''; for (const c of u) s += String.fromCharCode(c); return s }
const unbin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0))

// Same reply, another vote, with the lengths HTTP states put right, so that only the evidence can tell.
export function rewriteAnswer (rawB64, qid, from, to) {
  const s = bin(unb64(rawB64)); const cut = s.indexOf('\r\n\r\n') + 4
  let head = s.slice(0, cut); let body = s.slice(cut)
  const chunked = /transfer-encoding:\s*chunked/i.test(head)
  if (chunked) { let o = ''; let i = 0; for (;;) { const e = body.indexOf('\r\n', i); const n = parseInt(body.slice(i, e), 16); if (!n) break; o += body.slice(e + 2, e + 2 + n); i = e + 4 + n } body = o }
  const re = new RegExp(`(\\\\*"${qid}\\\\*"\\s*:\\s*(?:\\\\n|\\s)*\\\\*")${from}(\\\\*")`)
  const next = body.replace(re, (m, a, z) => a + to + z)
  if (next === body) throw new Error('the vote was not found in the reply')
  if (chunked) body = next.length.toString(16) + '\r\n' + next + '\r\n0\r\n\r\n'
  else { body = next; head = head.replace(/(content-length:\s*)\d+/i, (m, a) => a + next.length) }
  return b64(unbin(head + body))
}
// The forger's best effort: hash and sign every record again with a key of their own.
function resign (b, seed) {
  const pub = publicKey(seed); const pubB64 = b64(pub); const kid = 'ed25519:' + hex(sha256(pub)).slice(0, 16)
  const ks = { ...b.attestation.keyset }
  for (const k of Object.keys(ks)) if (ks[k] === b.attestation.keyset.sign) ks[k] = pubB64
  const boot = keysetHash(ks)
  b.attestation = { ...b.attestation, boot, keyset: ks }
  let prev = '0'.repeat(64)
  const starts = {}; let no = 0
  b.records = b.records.map((r, i) => {
    const n = { ...withoutSig(r), boot, seq: i, prev }
    const s = starts[n.body.run]
    if (n.kind === 'boot') n.body = { ...n.body, keyset: ks }
    if (n.kind === 'run_open') { no = 0; n.body = { ...n.body, start_seq: s.seq, start_hash: s.hash, log: { ...n.body.log, entry: { ...n.body.log.entry, boot, seq: s.seq, record_sha256: s.hash } } } }
    if (n.kind === 'call') n.body = { ...n.body, call_no: no++ }
    if (n.kind === 'run_end') n.body = { ...n.body, start_seq: s.seq, calls: no }
    const signed = { ...n, sig: { ...r.sig, kid, public_key: pubB64, value: b64(sign(seed, canonical(n))) } }
    prev = recordHash(signed)
    if (n.kind === 'run_start') starts[n.body.run] = { seq: i, hash: prev }
    if (n.kind === 'run_end' && n.body.run === b.run) b.end_proof = { ...b.end_proof, entry: { ...b.end_proof.entry, boot, seq: i, record_sha256: prev } }
    return signed
  })
}
function callOf (b, model, qid) { return b.records.findIndex((r) => r.kind === 'call' && r.body.run === b.run && r.body.question_id === qid && modelOf(r) === model) }

// a visible character other than the one there, and not the quote or the backslash JSON would trip over
export const usable = (c, was) => c > 32 && c < 123 && c !== was && c !== 34 && c !== 92

export async function forge (o) {
  const name = o.name || (o.model ? provOf(o.model) : 'openai')
  const b = bundle(name); let note = {}
  if (o.kind === 'answer') {
    const i = callOf(b, o.model, o.question); const r = b.records[i]
    r.body.response.raw_b64 = rewriteAnswer(r.body.response.raw_b64, o.question, o.from, o.to)
    const a = readAnswer(unb64(r.body.response.raw_b64), name === 'anthropic' ? 'anthropic-messages' : 'chat-completions')
    note = { text: a.text }
  } else if (o.kind === 'drop') {
    const i = callOf(b, o.model, o.question); b.records.splice(i, 1)
  } else if (o.kind === 'question') {
    const s = b.records.find((r) => r.kind === 'run_start' && r.body.run === b.run)
    s.body.selected = s.body.selected.map((q) => (q === o.question ? o.to : q))
  } else if (o.kind === 'byte') {
    const raw = S.files[`bundle_${name}.json`].slice(); const at = o.at ?? Math.floor(Math.random() * raw.length)
    const was = raw[at]; let c = o.now; if (!usable(c, was)) do { c = 33 + Math.floor(Math.random() * 90) } while (!usable(c, was))
    raw[at] = c
    note = { at, size: raw.length, was: String.fromCharCode(was), now: String.fromCharCode(c), around: dec.decode(raw.slice(Math.max(0, at - 24), at + 25)) }
    const h = hex(await digest(raw)); note.file = h !== hex(await digest(S.files[`bundle_${name}.json`]))
    let p; try { p = parse(raw) } catch { return { ...note, name, verdict: 'FAILED', failed: [['malformed', 'fail', 'it is not JSON any more']], total: 0 } }
    const r = await checkBundle(p, S.policy)
    return { ...note, name, verdict: r.verdict, failed: r.checks.filter((c) => c[1] === 'fail'), total: r.checks.length }
  }
  if (o.resign) resign(b, o.seed || randomSeed())
  const r = await checkBundle(b, S.policy)
  return { ...note, name, verdict: r.verdict, failed: r.checks.filter((c) => c[1] === 'fail'), total: r.checks.length }
}
