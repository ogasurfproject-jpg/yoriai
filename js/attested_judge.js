// SPDX-License-Identifier: Apache-2.0
// YORIAI attested judge (draft, yoriai-attested-judge-v1): the checker of the records an enclave signs when it answers
// with open weights it fetched and checked itself. No dependencies beyond the public repo's js/ (log.js, enclave.js),
// the raw TDX evidence checker (yoriai_tdx.js, WITNESS.md section 13) and x509ct.js (Bitcoin headers). Python twin:
// python/yoriai_attested_judge.py; both give the same checks, in the same order, with the same statuses.
// Written new for YORIAI (Yakumo Co., Ltd.).
import { canonical, checkSig } from './log.js'
import { summary, verifyToken } from './enclave.js'
import { verifyEvidenceForToken } from './yoriai_tdx.js'
import { b64, checkHeader, hex, MAX_TARGET, sha256, unb64 } from './x509ct.js'

export const FORMAT = 'yoriai-attested-judge-v1'
export const BUNDLE_FORMAT = 'yoriai-attested-judge-bundle-v1'
export const JOB_FORMAT = 'yoriai-judge-job-v1'
export const NONCE_PREFIX = 'yoriai_keyset:'
export const WEIGHTS_NONCE_PREFIX = 'yoriai_weights:'
export const KEM_SUITE = 'X25519-HKDF-SHA256-ChaCha20Poly1305'
export const ZERO = '0'.repeat(64)
export const SLACK = 7200
export const CHECKS = ['format', 'attestation', 'evidence', 'weights', 'signatures', 'sequence', 'chain', 'blocks', 'generation', 'answers', 'complete']
const KINDS = ['boot', 'job', 'answer', 'end']
const HASH = /^[0-9a-f]{64}$/
const enc = new TextEncoder()
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)
const shaHex = (b) => hex(sha256(b))
export const recordHash = (r) => shaHex(canonical(r))
export const keysetHash = (ks) => shaHex(canonical(ks))
export const withoutSig = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'sig'))
const utf8 = (b) => new TextDecoder('utf-8', { fatal: true }).decode(b)
const same = (a, b) => { try { return hex(canonical(a)) === hex(canonical(b)) } catch { return false } }
function tokenPayload (t) {
  try { const p = t.split('.')[1]; return JSON.parse(utf8(unb64(p.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - p.length % 4) % 4)))) } catch { return null }
}
function blockOk (b) { return isObj(b) && Number.isSafeInteger(b.height) && b.height >= 0 && HASH.test(b.hash || '') && typeof b.header === 'string' }
function b64Bytes (s) { if (typeof s !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4) throw new Error('not base64'); const x = unb64(s); if (b64(x) !== s) throw new Error('not canonical base64'); return x }
export function outputText (bytes) {
  try { const j = JSON.parse(utf8(bytes)); const c = j.choices[0].message.content; return typeof c === 'string' ? c : null } catch { return null }
}

// policy: { enclave: {root_pem, image_digests, hardware, audience}, intel: {root_der_b64, collateral} | null,
//   evidence_required, models: [{name, size, sha256}], generation: {request, max_tokens_cap} | null, max_target,
//   jobs: [{name, sha256}] (optional: when present, a job must be one of them) }
export async function checkBundle (bundle, policy) {
  const state = { checks: [], facts: {} }
  try { return await checkInner(bundle, policy, state) } catch (e) {
    state.checks.push(['malformed', 'fail', 'the bundle cannot be read here: ' + String(e.message || e).slice(0, 120)])
    return { verdict: 'FAILED', checks: state.checks, facts: state.facts }
  }
}

async function checkInner (bundle, policy, state) {
  const { checks, facts } = state
  const add = (n, s, d) => checks.push([n, s, d])
  const done = () => ({ verdict: checks.every(([, s]) => s === 'pass' || s === 'skip') ? 'VERIFIED' : 'FAILED', checks, facts })
  const maxTarget = typeof policy.max_target === 'bigint' ? policy.max_target : (policy.max_target ? BigInt(policy.max_target) : MAX_TARGET)

  // 1. format
  const recs = isObj(bundle) && Array.isArray(bundle.records) ? bundle.records : null
  let fmt = null
  if (!isObj(bundle) || bundle.format !== BUNDLE_FORMAT) fmt = 'not a ' + BUNDLE_FORMAT + ' bundle'
  else if (!recs || !recs.length) fmt = 'no records'
  else {
    for (let i = 0; i < recs.length && !fmt; i++) {
      const r = recs[i]
      if (!isObj(r) || r.format !== FORMAT || !HASH.test(r.boot || '') || !Number.isSafeInteger(r.seq) || r.seq < 0 || !HASH.test(r.prev || '') || !KINDS.includes(r.kind) || !isObj(r.body) || !isObj(r.sig)) fmt = `record ${i} is not a ${FORMAT} record`
      else { try { canonical(r) } catch { fmt = `record ${i} has no canonical bytes` } }
    }
    if (!fmt && recs[0].kind !== 'boot') fmt = 'the first record is not the boot record'
    if (!fmt && recs.some((r) => r.boot !== recs[0].boot)) fmt = 'records of more than one boot'
    if (!fmt && recs.slice(1).some((r) => r.kind === 'boot')) fmt = 'a second boot record'
  }
  if (fmt) { add('format', 'fail', fmt); return done() }
  add('format', 'pass', `${recs.length} records of boot ${recs[0].boot.slice(0, 16)}`)
  const boot = recs[0]
  const ks = boot.body.keyset
  const w = isObj(boot.body.weights) ? boot.body.weights : {}
  facts.boot = boot.boot

  // 2. attestation: Google's token over the keyset, in a pinned image
  const att = isObj(bundle.attestation) ? bundle.attestation : {}
  let payload = null; let nonces = []
  {
    const errs = []
    if (!isObj(ks) || typeof ks.sign !== 'string' || typeof ks.kem !== 'string' || ks.suite !== FORMAT || ks.kem_suite !== KEM_SUITE) errs.push('the boot record has no keyset')
    else if (keysetHash(ks) !== boot.boot) errs.push('the boot id is not the hash of the keyset')
    if (typeof att.gcp !== 'string') errs.push('no token')
    else {
      if (!isObj(boot.body.attestation) || boot.body.attestation.token_sha256 !== shaHex(enc.encode(att.gcp))) errs.push('the token is not the one the boot record names')
      const tp = tokenPayload(att.gcp)
      const iat = tp ? tp.iat : null
      const v = verifyToken(att.gcp, policy.enclave.root_pem, Number.isSafeInteger(iat) ? iat : 0)
      errs.push(...v.errors)
      payload = v.payload || null
      const s = summary(payload || {})
      const auds = Array.isArray(s.aud) ? s.aud : [s.aud]
      if (!auds.includes(policy.enclave.audience)) errs.push('wrong_audience')
      nonces = Array.isArray(s.eat_nonce) ? s.eat_nonce : (typeof s.eat_nonce === 'string' ? [s.eat_nonce] : [])
      if (!nonces.includes(NONCE_PREFIX + boot.boot)) errs.push('nonce_does_not_name_the_keyset')
      if (s.swname !== 'CONFIDENTIAL_SPACE') errs.push('not_confidential_space')
      if (s.dbgstat !== 'disabled-since-boot') errs.push('debugging_not_disabled')
      if (!(policy.enclave.hardware || []).includes(s.hwmodel)) errs.push('unknown_hardware')
      if (!Array.isArray(s.support_attributes) || !s.support_attributes.includes('STABLE')) errs.push('not_the_stable_production_image')
      if (!(policy.enclave.image_digests || []).includes(s.image_digest)) errs.push('image_not_allowed')
      facts.token = { iat: Number.isSafeInteger(s.iat) ? s.iat : null, hwmodel: s.hwmodel, image_digest: s.image_digest }
    }
    const u = [...new Set(errs)]
    add('attestation', u.length ? 'fail' : 'pass', u.length ? u.join(', ') : `Google's token names keyset ${boot.boot.slice(0, 16)} in pinned image ${facts.token.image_digest}`)
  }

  // 3. evidence: the raw TDX quote to Intel's root (WITNESS.md section 13), when present
  {
    const named = isObj(boot.body.attestation) ? boot.body.attestation.evidence_sha256 : null
    if (!isObj(att.evidence)) add('evidence', policy.evidence_required ? 'fail' : 'skip', policy.evidence_required ? 'no raw evidence, and the policy requires it' : 'no raw evidence')
    else if (named !== shaHex(canonical(att.evidence))) add('evidence', 'fail', 'the evidence is not the one the boot record names')
    else if (!policy.intel || !payload) add('evidence', 'fail', 'no Intel root in the policy, or no token to bind the evidence to')
    else {
      const v = verifyEvidenceForToken(att.evidence, payload, policy.intel.collateral, unb64(policy.intel.root_der_b64), payload.iat)
      add('evidence', v.ok ? 'pass' : 'fail', v.ok ? `TD quote to Intel's root, TCB ${v.facts.tcb_status}` : v.reasons.join(', '))
    }
  }

  // 4. weights: pinned, named in the token's nonce, and the same in every answer
  {
    let p = null
    const pinned = (policy.models || []).find((m) => isObj(m) && m.sha256 === w.sha256)
    const wn = nonces.filter((n) => typeof n === 'string' && n.startsWith(WEIGHTS_NONCE_PREFIX))
    if (!HASH.test(w.sha256 || '') || !Number.isSafeInteger(w.size)) p = 'the boot record names no weights'
    else if (!pinned) p = `weights ${w.sha256.slice(0, 16)} are not in the pinned list`
    else if (pinned.size !== w.size) p = `weights ${w.sha256.slice(0, 16)}: ${w.size} bytes, the pinned list says ${pinned.size}`
    else if (wn.length !== 1 || wn[0] !== WEIGHTS_NONCE_PREFIX + w.sha256) p = wn.length ? 'the token names other weights' : 'the token does not name the weights'
    else {
      const bad = recs.find((r) => (r.kind === 'answer' && r.body.weights_sha256 !== w.sha256))
      if (bad) p = `record ${bad.seq} names other weights`
    }
    if (!p) facts.weights = { name: pinned.name, sha256: w.sha256, size: w.size }
    add('weights', p ? 'fail' : 'pass', p || `weights ${pinned.name} (${w.sha256.slice(0, 16)}, ${w.size} bytes), pinned, named in the token, in every answer`)
  }

  // 5. signatures
  {
    let bad = null
    for (const r of recs) {
      const [ok, why] = isObj(ks) && typeof ks.sign === 'string' ? await checkSig(withoutSig(r), r.sig, ks.sign) : [false, 'no keyset']
      if (!ok) { bad = `record ${r.seq}: ${why}`; break }
    }
    add('signatures', bad ? 'fail' : 'pass', bad || `${recs.length} records signed by the boot's key`)
  }

  // 6. sequence and 7. chain
  {
    const skip = recs.findIndex((r, i) => r.seq !== i)
    add('sequence', skip < 0 ? 'pass' : 'fail', skip < 0 ? `seq 0 to ${recs.length - 1}, none missing` : `record ${skip} has seq ${recs[skip].seq}, not ${skip}`)
    let brk = boot.prev !== ZERO ? 'the boot record does not start the chain' : null
    for (let i = 1; i < recs.length && !brk; i++) if (recs[i].prev !== recordHash(recs[i - 1])) brk = `record ${i} does not name the hash of record ${i - 1}`
    add('chain', brk ? 'fail' : 'pass', brk || 'every record names the hash of the one before it')
  }

  // 8. blocks
  {
    let prob = null; let last = -1
    const floor = facts.token && Number.isSafeInteger(facts.token.iat) ? facts.token.iat : 0
    for (const r of recs) {
      const b = r.body.block
      if (!blockOk(b)) { prob = `record ${r.seq} names no block`; break }
      const c = checkHeader(b, maxTarget)
      if (!c.ok) { prob = `record ${r.seq}: ${c.problems[0]}`; break }
      if (b.height < last) { prob = `record ${r.seq} names block ${b.height}, older than block ${last} of an earlier record`; break }
      if (c.time + SLACK < floor) { prob = `record ${r.seq} names block ${b.height} of time ${c.time}, more than two hours before the token's time ${floor}`; break }
      if (r.kind === 'boot' && c.time > floor + SLACK) { prob = `the boot record names block ${b.height} of time ${c.time}, more than two hours after the token's time ${floor}`; break }
      last = b.height
    }
    add('blocks', prob ? 'fail' : 'pass', prob || `every record names a Bitcoin block, heights ${recs[0].body.block.height} to ${last}`)
  }

  // 9. generation: fixed, greedy, the pinned one, and the one every answer names
  const gen = boot.body.generation
  const genSha = isObj(gen) ? (() => { try { return shaHex(canonical(gen)) } catch { return null } })() : null
  {
    let p = null
    if (!isObj(gen) || !isObj(gen.request) || !Number.isSafeInteger(gen.max_tokens_cap)) p = 'the boot record names no generation setting'
    else if (gen.request.temperature !== 0 || gen.request.top_k !== 1 || !Number.isSafeInteger(gen.request.seed) || gen.request.cache_prompt !== false) p = 'the generation is not greedy with a fixed seed and no prompt cache'
    else if (policy.generation && !same(policy.generation, gen)) p = 'the generation is not the pinned one'
    else if (!isObj(boot.body.llama) || !Array.isArray(boot.body.llama.args) || !['-np', '1'].every((x) => boot.body.llama.args.includes(x)) || !boot.body.llama.args.includes('--no-cache-prompt') || !boot.body.llama.args.includes('--no-cont-batching')) p = 'the server was not started with one slot, no prompt cache and no continuous batching'
    else {
      const bad = recs.find((r) => r.kind === 'answer' && r.body.generation_sha256 !== genSha)
      if (bad) p = `record ${bad.seq} names another generation setting`
    }
    add('generation', p ? 'fail' : 'pass', p || `temperature 0, top_k 1, seed ${gen.request.seed}, threads ${(boot.body.llama.args[boot.body.llama.args.indexOf('-t') + 1]) || '?'}, in every answer`)
  }

  // 10. answers: the exchanged bytes hash to what the records say, and what was sent is the fixed setting
  const answers = recs.filter((r) => r.kind === 'answer')
  {
    let p = null; let n = 0
    const ex = Array.isArray(bundle.exchanges) ? bundle.exchanges : []
    const bySeq = new Map()
    for (const e of ex) if (isObj(e) && Number.isSafeInteger(e.seq)) { if (bySeq.has(e.seq)) { p = `two exchanges for record ${e.seq}`; break } bySeq.set(e.seq, e) }
    for (const r of answers) {
      if (p) break
      const b = r.body
      if (b.request_sha256 === null) { if (typeof b.error !== 'string' || !b.error.startsWith('refused: ')) p = `record ${r.seq} has no request and no refusal`; continue }
      const e = bySeq.get(r.seq)
      if (!e) { p = `record ${r.seq}: no exchange in the bundle`; break }
      let q; let s
      try { q = b64Bytes(e.request_b64); s = b64Bytes(e.response_b64) } catch { p = `record ${r.seq}: the exchange is not base64`; break }
      if (shaHex(q) !== b.request_sha256) { p = `record ${r.seq}: the request bytes do not hash to the record`; break }
      if (shaHex(s) !== b.response_sha256) { p = `record ${r.seq}: the response bytes do not hash to the record`; break }
      let body
      try { body = JSON.parse(utf8(q)) } catch { p = `record ${r.seq}: the request is not JSON`; break }
      if (!isObj(body) || !isObj(gen) || !isObj(gen.request) || !Number.isSafeInteger(gen.max_tokens_cap)) { p = `record ${r.seq}: no generation to compare`; break }
      const fixed = Object.fromEntries(Object.keys(body).filter((k) => !['messages', 'max_tokens', 'stream'].includes(k)).map((k) => [k, body[k]]))
      if (!same(fixed, gen.request) || body.stream !== false || body.max_tokens !== b.max_tokens || !Number.isSafeInteger(b.max_tokens) || b.max_tokens > gen.max_tokens_cap) { p = `record ${r.seq}: the request sent is not the fixed generation setting`; break }
      if (!Array.isArray(body.messages) || !body.messages.length || !isObj(body.messages[0]) || body.messages[0].role !== 'system') { p = `record ${r.seq}: the request does not start with a system message`; break }
      const t = outputText(s)
      const want = t === null ? null : shaHex(enc.encode(t))
      if (want !== b.output_sha256) { p = `record ${r.seq}: the output text does not hash to the record`; break }
      if ((b.error === null) !== (b.status === 200 && t !== null)) { p = `record ${r.seq}: status and error disagree`; break }
      n++
    }
    if (!p && ex.some((e) => !isObj(e) || !answers.some((r) => r.seq === e.seq))) p = 'an exchange that no answer record names'
    add('answers', p ? 'fail' : 'pass', p || `${n} answers: request and response bytes match their records, every request is the fixed setting`)
    facts.answers = answers.length
  }

  // 11. complete: for a job, one job record, every item answered once in order, and an end that counts them
  {
    const jobs = recs.filter((r) => r.kind === 'job')
    const ends = recs.filter((r) => r.kind === 'end')
    let st
    if (!jobs.length) st = ends.length === 1 && ends[0] === recs[recs.length - 1] && ends[0].body.answers === answers.length ? ['skip', `no job; the boot ended after ${answers.length} answers`] : (ends.length ? ['fail', 'the end record does not close the records or count them'] : ['skip', 'no job and no end record: more answers of this boot may exist'])
    else if (jobs.length > 1) st = ['fail', 'more than one job record']
    else if (ends.length !== 1 || ends[0] !== recs[recs.length - 1]) st = ['fail', 'the job has no end record closing the records']
    else {
      const jr = jobs[0]
      let job = null; let jobSha = null
      try { const jb = b64Bytes(bundle.job_b64); jobSha = shaHex(jb); job = JSON.parse(utf8(jb)) } catch { job = null }
      const after = recs.filter((r) => r.seq > jr.seq && r.kind === 'answer')
      if (recs.some((r) => r.kind === 'answer' && r.seq < jr.seq)) st = ['fail', 'answers before the job record']
      else if (!isObj(job) || job.format !== JOB_FORMAT || !Array.isArray(job.items) || !job.items.every(isObj)) st = ['fail', 'the bundle carries no job']
      else if (jobSha !== jr.body.job_sha256) st = ['fail', 'the job is not the one the job record names']
      else if (Array.isArray(policy.jobs) && !policy.jobs.some((x) => isObj(x) && x.sha256 === jobSha)) st = ['fail', `job ${jobSha.slice(0, 16)} is not in the pinned list`]
      else if (jr.body.items !== job.items.length || after.length !== job.items.length || after.some((r, i) => r.body.item !== job.items[i].id)) st = ['fail', 'the answers are not the job\'s items, each once, in order']
      else if (ends[0].body.answers !== answers.length || ends[0].body.job_seq !== jr.seq) st = ['fail', 'the end record does not count the job']
      else {
        const msgsBad = after.find((r, i) => { if (r.body.request_sha256 === null) return false; const e = (bundle.exchanges || []).find((x) => isObj(x) && x.seq === r.seq); try { const q = JSON.parse(utf8(b64Bytes(e.request_b64))); return !same(q.messages, job.items[i].messages) } catch { return true } })
        const errs = after.filter((r) => r.body.error !== null).length
        st = msgsBad ? ['fail', `record ${msgsBad.seq} does not ask its item`] : (errs ? ['fail', `${errs} of ${after.length} items have no answer`] : ['pass', `all ${after.length} items of job ${jr.body.job_sha256.slice(0, 16)} answered once, in order`])
      }
    }
    add('complete', st[0], st[1])
  }
  return done()
}

export { checkSig }
