// SPDX-License-Identifier: Apache-2.0
// Reading an answer of an enclave fetch call (ENCLAVE_FETCH.md section 2, `response.raw_b64`): the bytes after TLS
// decryption, as the server sent them. ENCLAVE_FETCH.md section 7, "Reading the answers", gives the rules:
//   1. the status line and headers end at the first CRLF CRLF;
//   2. the body: with `transfer-encoding: chunked`, the chunks joined (extensions and trailers dropped); with
//      `content-length` (and no transfer-encoding), that many bytes; with neither, every byte up to the close;
//   3. the reply text, by the body shape of the run config (not by provider: Gemini goes through Google's
//      OpenAI-compatible path): `anthropic-messages`, the `text` of every `content` part of type `text`, joined;
//      `chat-completions`, `choices[0].message.content`;
//   4. the votes: the `votes` object of the JSON between the first `{` and the last `}` of the reply text, string values
//      only (WITNESS.md section 10, as `votesInReply`). Text around the JSON, such as a ```json fence, is not read.
// readAnswer never throws; what it cannot read is named in `problem` and the fields after it are null.
import { votesInReply } from './witness.js'

const enc = new TextEncoder()
const CRLF2 = enc.encode('\r\n\r\n')
const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s }
function indexOf (hay, needle, from = 0) {
  outer: for (let i = from; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer
    return i
  }
  return -1
}
const CRLF = enc.encode('\r\n')
const ows = (s) => s.replace(/^[ \t]+|[ \t]+$/g, '') // HTTP's optional white space: spaces and tabs only

// httpBody(bytes) -> {status, headers: [[name lower-cased, value trimmed]], framing, body (Uint8Array) or null, problem}
// framing: 'chunked', 'content-length', 'until close', or null when the headers do not end
export function httpBody (bytes) {
  const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const out = { status: null, headers: [], framing: null, body: null, problem: null }
  const m = /^HTTP\/1\.1 (\d{3}) /.exec(latin1(raw.subarray(0, 64)))
  if (!m) { out.problem = 'no HTTP/1.1 status line'; return out }
  out.status = Number(m[1])
  const cut = indexOf(raw, CRLF2)
  if (cut < 0) { out.problem = 'the headers do not end'; return out }
  out.headers = latin1(raw.subarray(0, cut)).split('\r\n').slice(1).map((l) => { const k = l.indexOf(':'); return k < 0 ? [ows(l).toLowerCase(), ''] : [ows(l.slice(0, k)).toLowerCase(), ows(l.slice(k + 1))] })
  const all = (n) => out.headers.filter(([k]) => k === n).map(([, v]) => v)
  const rest = raw.subarray(cut + 4)
  const te = all('transfer-encoding'); const cl = all('content-length')
  if (te.length) {
    out.framing = 'chunked'
    if (te.join(',').split(',').map((x) => ows(x).toLowerCase()).filter(Boolean).join(',') !== 'chunked') { out.framing = 'transfer-encoding: ' + te.join(', ').toLowerCase(); out.problem = 'a transfer-encoding other than chunked'; return out }
    const parts = []; let i = 0; let n = 0
    for (;;) {
      const e = indexOf(rest, CRLF, i)
      if (e < 0) { out.problem = 'the answer ends inside the chunks'; return out }
      const sizeText = latin1(rest.subarray(i, e)).split(';')[0].replace(/^[ \t]+|[ \t]+$/g, '')
      if (!/^[0-9a-fA-F]{1,8}$/.test(sizeText)) { out.problem = 'a bad chunk size'; return out }
      const size = parseInt(sizeText, 16)
      if (size === 0) {
        // trailers, if any, up to an empty line; nothing may follow them
        let t = e + 2
        for (;;) {
          const f = indexOf(rest, CRLF, t)
          if (f < 0) { out.problem = 'the answer ends inside the trailers'; return out }
          if (f === t) { t = f + 2; break }
          t = f + 2
        }
        if (t !== rest.length) { out.problem = 'bytes after the last chunk'; return out }
        break
      }
      if (e + 2 + size + 2 > rest.length) { out.problem = 'the answer ends inside a chunk'; return out }
      if (rest[e + 2 + size] !== 13 || rest[e + 3 + size] !== 10) { out.problem = 'a chunk does not end with CRLF'; return out }
      parts.push(rest.subarray(e + 2, e + 2 + size)); n += size; i = e + 2 + size + 2
    }
    const body = new Uint8Array(n); let o = 0
    for (const p of parts) { body.set(p, o); o += p.length }
    out.body = body
    return out
  }
  if (cl.length) {
    out.framing = 'content-length'
    if (!cl.every((v) => v === cl[0]) || !/^\d{1,12}$/.test(cl[0])) { out.problem = 'a bad content-length'; return out }
    const size = Number(cl[0])
    if (rest.length < size) { out.problem = 'the answer is shorter than its content-length'; return out }
    if (rest.length > size) { out.problem = 'bytes after the body'; return out }
    out.body = rest
    return out
  }
  out.framing = 'until close'
  out.body = rest
  return out
}

// replyText(shape, js) -> the reply text, or null when the body has none in that shape
export function replyText (shape, js) {
  if (!js || typeof js !== 'object' || Array.isArray(js)) return null
  if (shape === 'anthropic-messages') {
    if (!Array.isArray(js.content)) return null
    return js.content.filter((c) => c && c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('')
  }
  if (shape === 'chat-completions') {
    const c = Array.isArray(js.choices) && js.choices[0] && js.choices[0].message ? js.choices[0].message.content : undefined
    return typeof c === 'string' ? c : null
  }
  return null
}

// readAnswer(bytes, shape) -> {status, framing, problem, text, votes}
//   votes is {} when the text has no readable votes object; text is null for a body that is not JSON or not in shape
export function readAnswer (bytes, shape) {
  const h = httpBody(bytes)
  const out = { status: h.status, framing: h.framing, problem: h.problem, text: null, votes: null }
  if (h.problem) return out
  let js
  try { js = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(h.body)) } catch { out.problem = 'the body is not UTF-8 JSON'; return out }
  out.text = replyText(shape, js)
  if (out.text === null) { out.problem = h.status === 200 ? 'no reply text in the ' + shape + ' shape' : 'HTTP ' + h.status; return out }
  out.votes = votesInReply(out.text)
  return out
}

// ---------------------------------------------------------------------------------------------
// The votes of a run (ENCLAVE_FETCH.md section 7, "Counting the votes"): the rules below are those already in force,
// copied here so a reader gets the same table: the first answer counts (RUN_PLAN_1.md section 4, the checker's
// first_answers); a call asks one item; a vote is read as the council records read it (python/yoriai_core.py,
// parse_choice_text, SPEC.md section 9); a missing vote goes to yoriai-measure-v2 as null, an abstention.
// ---------------------------------------------------------------------------------------------
// Python's str.strip() with no argument (the characters of js/witness.js's label trimming)
const PY_STRIP = /^[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g
const pyStrip = (s) => s.replace(PY_STRIP, '')
function aliasMap (defn) {
  const m = new Map()
  for (const o of defn.options) {
    for (const a of [o.id, o.label || '', ...(Array.isArray(o.aliases) ? o.aliases : [])]) {
      if (a) { m.set(pyStrip(a).toLowerCase(), o.id); m.set(pyStrip(a), o.id) }
    }
  }
  return m
}

// voteOfText(text, defn, qid) -> [option id or null, null or why]
export function voteOfText (text, defn, qid) {
  if (typeof text !== 'string') return [null, 'no text']
  const s = pyStrip(text)
  const a = s.indexOf('{'); const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) return [null, 'no JSON object in the reply']
  let obj
  try { obj = JSON.parse(s.slice(a, b + 1)) } catch { return [null, 'the reply is not valid JSON'] }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !obj.votes || typeof obj.votes !== 'object' || Array.isArray(obj.votes)) return [null, 'no votes object']
  const v = Object.prototype.hasOwnProperty.call(obj.votes, qid) ? obj.votes[qid] : undefined
  if (typeof v !== 'string') return [null, 'missing vote for ' + qid]
  const amap = aliasMap(defn)
  const o = amap.has(pyStrip(v).toLowerCase()) ? amap.get(pyStrip(v).toLowerCase()) : amap.get(pyStrip(v))
  if (o === undefined) return [null, 'unknown option for ' + qid]
  return [o, null]
}

const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u }

// runVotes(calls, firstAnswers, selected, models, shape, defn) -> {votes, answers, missing}
export function runVotes (calls, firstAnswers, selected, models, shape, defn) {
  const by = new Map()
  for (const c of calls) if (c && c.kind === 'call' && c.body && typeof c.body === 'object') by.set(c.body.run + '\n' + c.seq, c)
  const first = new Map(firstAnswers.map((a) => [a.question_id + '\n' + a.model, a]))
  const votes = {}; const answers = []; const missing = []
  for (const m of models) {
    votes[m] = {}
    for (const q of selected) {
      const a = first.get(q + '\n' + m)
      if (!a) { votes[m][q] = null; missing.push({ question_id: q, model: m, why: 'no answer' }); continue }
      const c = by.get(a.run + '\n' + a.seq)
      const resp = (c && c.body && c.body.response) || {}
      const r = readAnswer(typeof resp.raw_b64 === 'string' ? b64(resp.raw_b64) : new Uint8Array(0), shape)
      let vote = null; let why = null
      if (r.status !== null && r.status !== 200) why = 'HTTP ' + r.status
      else if (r.problem) why = r.problem
      else { const [v, err] = voteOfText(r.text, defn, q); vote = v; if (err) why = 'no vote: ' + err }
      votes[m][q] = vote
      answers.push({ question_id: q, model: m, run: a.run, seq: a.seq, status: r.status, framing: r.framing, vote, why })
      if (why) missing.push({ question_id: q, model: m, why })
    }
  }
  return { votes, answers, missing }
}

// bundleVotes(bundle, check, defn): the votes of a bundle checkBundle found WHOLE_RUN_VERIFIED
export function bundleVotes (bundle, check, defn) {
  if (!check || check.verdict !== 'WHOLE_RUN_VERIFIED') return { error: `the bundle is not WHOLE_RUN_VERIFIED (${check ? check.verdict : undefined}): no vote is read` }
  const run = bundle.run
  const start = bundle.records.find((r) => r.kind === 'run_start' && r.body.run === run)
  const cfg = bundle.plan_log.config
  const role = cfg.bundles.find((x) => x.bundle_sha256 === start.body.bundle_sha256).role
  const prov = cfg.providers.find((p) => p.provider === start.body.plan.provider)
  const selected = start.body.selected
  const items = new Map(defn.items.map((it) => [it.id, it.text]))
  const texts = new Map(bundle.questions.questions.map((q) => [q.id, q.text]))
  for (const q of selected) if (items.get(q) !== texts.get(q)) return { error: `question ${q} of the bundle is not item ${q} of the definition` }
  const calls = [...bundle.records, ...(bundle.plan_log.runs || []).filter(Array.isArray).flat()]
  const out = runVotes(calls, (check.facts && check.facts.first_answers) || [], selected, prov.models[role], prov.shape, defn)
  return { ...out, provider: prov.provider, role, run, selected }
}
