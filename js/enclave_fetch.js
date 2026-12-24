// SPDX-License-Identifier: Apache-2.0
// YORIAI enclave fetch (draft, yoriai-enclave-fetch-v1): the checker of the records an enclave signs when it calls a
// model provider itself. No dependencies beyond the public repo's js/ (log.js, enclave.js) and the raw TDX evidence
// checker (yoriai_tdx.js, WITNESS.md section 13). Python twin: python/yoriai_enclave_fetch.py; both give the same checks, in
// the same order, with the same statuses. Written new for YORIAI (Yakumo Co., Ltd.).
import { canonical, checkCheckpoint, checkSig, leafHash, mth, otsParseFile, otsWalk, verifyInclusion } from './log.js'
import { summary, verifyToken } from './enclave.js'
import { verifyEvidenceForToken } from './yoriai_tdx.js'
import { b64, checkHeader, checkScts, eq, hex, hostMatches, logIndex, MAX_TARGET, parseCert, sha256, unb64, unhex, verifyWithSpki } from './x509ct.js'

export const FORMAT = 'yoriai-enclave-fetch-v1'
export const BUNDLE_FORMAT = 'yoriai-enclave-fetch-bundle-v1'
export const QUESTIONS_FORMAT = 'yoriai-question-bundle-v1'
export const SELECT_METHOD = 'yoriai-enclave-select-v1'
export const NONCE_PREFIX = 'yoriai_keyset:'
export const KEM_SUITE = 'X25519-HKDF-SHA256-ChaCha20Poly1305'
export const ZERO = '0'.repeat(64)
export const SLACK = 7200 // seconds: Bitcoin lets a block's time run up to two hours ahead
export const PLAN_FORMAT = 'yoriai-question-plan-v1'
// A plan counts only when a pinned witness cosigned a checkpoint holding it this long before the selection block's own
// time: a block's time may be up to two hours ahead of the time it was mined (Bitcoin's MAX_FUTURE_BLOCK_TIME, 7200 s),
// and ten minutes are left for the witness's clock. ENCLAVE_FETCH.md, section 6, plan_logged.
export const PLAN_BEFORE = 7200 + 600
// The run config a plan's note names (ENCLAVE_FETCH.md, section 6, run_config): the note is NOTE_PREFIX and the SHA-256
// of the config's canonical bytes.
export const CONFIG_FORMAT = 'yoriai-run-config-v1'
export const NOTE_PREFIX = 'yoriai-run-plan-v1 sha256:'
export const SHAPES = ['anthropic-messages', 'chat-completions']
const enc = new TextEncoder()
const HASH = /^[0-9a-f]{64}$/
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)
const KINDS = ['boot', 'run_start', 'run_open', 'call', 'run_end']
export const SECRET_HEADERS = ['authorization', 'x-api-key', 'x-goog-api-key', 'cookie', 'proxy-authorization', 'api-key']
// Strings shaped like a provider's API key. A record MUST NOT hold one anywhere.
export const KEY_PATTERNS = [/sk-ant-[A-Za-z0-9_-]{16,}/, /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/, /AIza[0-9A-Za-z_-]{30,}/, /xai-[A-Za-z0-9]{20,}/, /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/i]

export const recordHash = (r) => hex(sha256(canonical(r)))
export const keysetHash = (ks) => hex(sha256(canonical(ks)))
export const withoutSig = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'sig'))
export const logEntry = (phase, record) => ({ log: 'yoriai-log-v1', kind: 'enclave-fetch', phase, boot: record.boot, seq: record.seq, record_sha256: recordHash(record) })
export const blockTime = (b) => { const h = unhex(b.header); return (h[68] | (h[69] << 8) | (h[70] << 16) | (h[71] << 24)) >>> 0 }
// The parsed request body, only when the text is exactly what the enclave's JSON.stringify gives for it: no key twice
// (a provider might read the other one), no other spacing, escaping or number form, whole numbers only. null otherwise.
export function bodyJson (text) {
  try { const v = JSON.parse(text); if (JSON.stringify(v) !== text) return null; canonical(v); return v } catch { return null }
}
// The one request body the run config allows for a model and a question (ENCLAVE_FETCH.md, section 6, run_config).
export function expectedBody (shape, fixed, model, system, user) {
  return shape === 'anthropic-messages'
    ? { ...fixed, model, system, messages: [{ role: 'user', content: user }] }
    : { ...fixed, model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }
}
const sameKeys = (o, want) => isObj(o) && Object.keys(o).length === want.length && want.every((k) => Object.prototype.hasOwnProperty.call(o, k))
const ctext = (v) => { try { return hex(canonical(v)) } catch { return null } }
// null when cfg is a yoriai-run-config-v1 object, else what is wrong with it
export function configProblem (cfg) {
  if (!(sameKeys(cfg, ['format', 'providers', 'bundles']) && cfg.format === CONFIG_FORMAT)) return `not a ${CONFIG_FORMAT} object {format, providers, bundles}`
  const { providers: provs, bundles: bunds } = cfg
  if (!(Array.isArray(provs) && provs.length && Array.isArray(bunds) && bunds.length)) return 'no providers or no bundles'
  const roles = []; const pairs = new Set()
  for (const b of bunds) {
    if (!(sameKeys(b, ['role', 'bundle_sha256', 'selection', 'system_text', 'user_texts']) && typeof b.role === 'string' && b.role.length &&
      typeof b.bundle_sha256 === 'string' && HASH.test(b.bundle_sha256) && isObj(b.selection) && typeof b.system_text === 'string' &&
      isObj(b.user_texts) && Object.keys(b.user_texts).length && Object.values(b.user_texts).every((v) => typeof v === 'string' && v.length))) return 'a bundle of the run config is not {role, bundle_sha256, selection, system_text, user_texts}'
    roles.push(b.role)
    pairs.add(b.bundle_sha256 + ' ' + String(ctext(b.selection)))
  }
  if (new Set(roles).size !== roles.length || pairs.size !== bunds.length) return 'two bundles of the run config share a role, or a bundle and selection'
  const names = []
  for (const p of provs) {
    if (!(sameKeys(p, ['provider', 'shape', 'fixed', 'models']) && typeof p.provider === 'string' && SHAPES.includes(p.shape) && isObj(p.fixed) &&
      !Object.keys(p.fixed).some((k) => ['model', 'system', 'messages'].includes(k)) && sameKeys(p.models, roles) &&
      Object.values(p.models).every((m) => Array.isArray(m) && m.length && m.every((x) => typeof x === 'string' && x.length) && new Set(m).size === m.length))) return 'a provider of the run config is not {provider, shape, fixed, models: {role: [model, ...]}} with models for every role'
    names.push(p.provider)
  }
  if (new Set(names).size !== names.length) return 'a provider is named twice in the run config'
  if (ctext(cfg) === null) return 'the run config has no canonical bytes'
  return null
}
const pairOf = (bundleSha, selection) => String(bundleSha) + ' ' + String(ctext(selection))
const samePlan = (r, pair, provider = null) => isObj(r) && isObj(r.body) && isObj(r.body.plan) && pairOf(r.body.plan.bundle_sha256, r.body.plan.selection) === pair && (provider === null || r.body.plan.provider === provider)
// plan_logged: the plan the run follows was in the log, under a checkpoint a pinned witness cosigned PLAN_BEFORE seconds
// or more before the selection block's time; its note names the run config the plan log carries; every run started in
// the log is shown; and every plan in the log before the run's start whose selection block is not after this run's
// belongs to that run config, or is shown to have been logged too late to be used, or belongs to an earlier series (a
// run config the plan log carries) that was closed before this run config's first plan entry: every provider of it
// started every bundle of it, the last run of each ended, and nothing of it started later. The newest such series must
// be complete: every run of it ended, every call is its config's body, and the answer that counts (the first) of every
// model to every selected question of every bundle but the trial is HTTP 200. Returns [status, detail, plans, context, earlier series].
export async function checkPlanLog (bundle, run, starts, policy, ownRuns = []) {
  const pl = bundle.plan_log
  const rp = run.start.body.plan
  const sb = run.start.body.selection_block
  const lg = policy.log || {}
  const keys = lg.plan_keys || []
  const need = lg.min_cosigners || 1
  const ct = ctext
  if (!isObj(pl)) return ['fail', 'the bundle carries no plan log: nothing shows the plan was public before its selection block', [], null, []]
  const { plan, sig, entries, checkpoints: notes } = pl
  if (!(isObj(plan) && plan.format === PLAN_FORMAT && Object.keys(plan).every((k) => ['format', 'bundle_sha256', 'selection', 'note'].includes(k)) && isObj(plan.selection) && isObj(sig))) return ['fail', `the plan log holds no ${PLAN_FORMAT} plan with its signature`, [], null, []]
  if (plan.bundle_sha256 !== rp.bundle_sha256 || ct(plan.selection) === null || ct(plan.selection) !== ct(rp.selection)) return ['fail', 'the logged plan is not the plan the run started with', [], null, []]
  if (!keys.includes(sig.public_key)) return ['fail', 'the plan is not signed by a pinned plan key', [], null, []]
  const [ok, why] = await checkSig(plan, sig)
  if (!ok) return ['fail', "the plan's signature: " + why, [], null, []]
  if (!(Array.isArray(entries) && entries.length && entries.every(isObj) && Array.isArray(notes) && notes.length)) return ['fail', 'the plan log carries no entries of the log or no checkpoints', [], null, []]
  const leaves = entries.map((e) => leafHash(e))
  const cps = []
  for (const nt of notes) {
    const cs = await checkCheckpoint(nt, { logVkey: lg.vkey, witnesses: lg.witnesses, origin: lg.origin })
    if (!cs.ok) return ['fail', 'a checkpoint of the plan log: ' + cs.why, [], null, []]
    if (!(cs.size >= 1 && cs.size <= entries.length) || !eq(mth(leaves.slice(0, cs.size)), cs.root)) return ['fail', `the entries of the plan log are not the log of the checkpoint of size ${cs.size}`, [], null, []]
    cps.push(cs)
  }
  if (Math.max(...cps.map((c) => c.size)) !== entries.length) return ['fail', `no checkpoint covers all ${entries.length} entries of the plan log`, [], null, []]
  const entry = { log: 'yoriai-log-v1', kind: 'question-plan', plan_sha256: hex(sha256(canonical(plan))), bundle_sha256: plan.bundle_sha256, selection: plan.selection, signer: sig.kid }
  const canon = entries.map((e) => ct(e))
  const p = canon.indexOf(ct(entry))
  const sIx = canon.indexOf(ct(logEntry('start', run.start)))
  if (p < 0 || sIx < 0) return ['fail', "the plan entry or the run's start entry is not in the plan log", [], null, []]
  if (sIx < p) return ['fail', 'the run started before its plan was in the log', [], null, []]
  const tH = blockTime(sb)
  let best = null
  for (const c of cps) {
    if (c.size > p) {
      const early = c.cosigners.filter((x) => x.time + PLAN_BEFORE <= tH)
      if (early.length >= need && (best === null || early[0].time < best[1].time)) best = [c, early[0]]
    }
  }
  if (best === null) return ['fail', `no checkpoint holding the plan (index ${p}) was cosigned ${PLAN_BEFORE} s or more before block ${sb.height} (time ${tH}): it may have been chosen after the block`, [], null, []]
  // the run config the plan's note names: the calls are fixed with the questions, before the block
  const cfg = pl.config
  const cwhy = configProblem(cfg)
  if (cwhy) return ['fail', 'the run config of the plan log: ' + cwhy, [], null, []]
  const note = NOTE_PREFIX + hex(sha256(canonical(cfg)))
  if (plan.note !== note) return ['fail', `the plan's note does not name the run config of the plan log (${note.slice(0, 42)}...): the calls were not fixed with the questions`, [], null, []]
  const byPair = new Map(cfg.bundles.map((b) => [pairOf(b.bundle_sha256, b.selection), b]))
  const mine = byPair.get(pairOf(plan.bundle_sha256, plan.selection))
  if (!mine) return ['fail', 'the run config does not name the bundle and selection of the plan', [], null, []]
  const prov = cfg.providers.find((x) => x.provider === rp.provider)
  if (!prov) return ['fail', `the run config does not name the run's provider ${rp.provider}`, [], null, []]
  const ids = bundle.questions.questions.map((q) => q.id).sort()
  const uk = Object.keys(mine.user_texts).sort()
  if (uk.length !== ids.length || uk.some((k, i) => k !== ids[i])) return ['fail', "the run config's user texts are not one for each question of the bundle", [], null, []]
  // every plan due by this run's block: of this run config, or shown to have been logged too late to be used
  const objs = new Map()
  for (const x of (Array.isArray(pl.plans) ? pl.plans.filter(isObj) : []).concat([plan])) { const t = ct(x); if (t !== null) objs.set(hex(sha256(unhex(t))), x) }
  const started = new Map()
  for (const r of starts) { try { started.set(recordHash(r), r) } catch {} }
  const loggedStarts = new Map()
  entries.forEach((e, i) => { if (e.kind === 'enclave-fetch' && e.phase === 'start' && !loggedStarts.has(e.record_sha256)) loggedStarts.set(e.record_sha256, i) })
  const shown = new Map([...started.entries()].filter(([h]) => loggedStarts.has(h)))
  // every run started in the log is shown: an unshown one could be an earlier series' run made later
  const chains = Array.isArray(pl.runs) ? pl.runs.filter((ch) => Array.isArray(ch) && ch.length && isObj(ch[0])) : []
  for (const ch of chains) { try { const h = recordHash(ch[0]); if (loggedStarts.has(h) && !started.has(h)) { started.set(h, ch[0]); shown.set(h, ch[0]) } } catch {} }
  for (const [h, i] of loggedStarts) if (!shown.has(h)) return ['fail', `the log holds a run start at index ${i} whose record the plan log does not show: an earlier series may have been left open`, [], null, []]
  // the earlier run configs the plan log carries, by the note that names them
  const prior = new Map()
  for (const c of (Array.isArray(pl.configs) ? pl.configs : [])) {
    const why = configProblem(c)
    if (why) return ['fail', 'an earlier run config of the plan log: ' + why, [], null, []]
    prior.set(NOTE_PREFIX + hex(sha256(canonical(c))), { config: c, plans: [] })
  }
  // nothing in the plan log that the log does not name: an altered copy next to a true one would otherwise go unread
  const listOf = (x) => (Array.isArray(x) ? x : [])
  const hashIn = (f, x, set) => { try { return isObj(x) && set.has(f(x)) } catch { return false } }
  const planHashes = new Set(entries.filter((e) => e.kind === 'question-plan').map((e) => e.plan_sha256))
  const planNotes = new Set([...objs.entries()].filter(([h]) => planHashes.has(h)).map(([, x]) => x.note))
  const strays = [['starts', (x) => hashIn(recordHash, x, loggedStarts)], ['runs', (x) => Array.isArray(x) && hashIn(recordHash, x[0], loggedStarts)], ['plans', (x) => hashIn((y) => hex(sha256(canonical(y))), x, planHashes)], ['configs', (x) => hashIn((y) => NOTE_PREFIX + hex(sha256(canonical(y))), x, planNotes)]]
  for (const [k, named] of strays) { const i = listOf(pl[k]).findIndex((x) => !named(x)); if (i >= 0) return ['fail', `${k}[${i}] of the plan log is not one the log names: it was altered or does not belong there`, [], null, []] }
  const loggedEnds = new Map()
  entries.forEach((e, i) => { if (e.kind === 'enclave-fetch' && e.phase === 'end' && !loggedEnds.has(e.record_sha256)) loggedEnds.set(e.record_sha256, i) })
  const plans = []; const seen = new Set()
  let firstMine = sIx
  for (let i = 0; i < sIx; i++) {
    const e = entries[i]
    if (e.kind !== 'question-plan' || !isObj(e.selection)) continue
    const po = objs.get(e.plan_sha256)
    if (isObj(po) && po.note === note && byPair.has(pairOf(e.bundle_sha256, e.selection)) && pairOf(po.bundle_sha256, po.selection) === pairOf(e.bundle_sha256, e.selection)) { firstMine = i; break }
  }
  const series = new Set()
  for (let i = 0; i < sIx; i++) {
    const e = entries[i]
    if (e.kind !== 'question-plan' || !isObj(e.selection) || !Number.isSafeInteger(e.selection.height) || e.selection.height < 0) continue
    const h = e.selection.height
    const pair = pairOf(e.bundle_sha256, e.selection)
    const po = objs.get(e.plan_sha256)
    const mine_ = isObj(po) && po.note === note && byPair.has(pair) && pairOf(po.bundle_sha256, po.selection) === pair
    if (mine_) seen.add(pair)
    if (h > sb.height) continue
    const row = { index: i, plan_sha256: e.plan_sha256, height: h, k: e.selection.k, signer: e.signer, started: [...shown.values()].filter((r) => samePlan(r, pair)).length }
    if (mine_) {
      row.status = 'this run config, ' + byPair.get(pair).role
    } else {
      let late = null
      for (const r of shown.values()) {
        const qb = isObj(r.body) ? r.body.selection_block : null
        if (!(samePlan(r, pair) && blockOk(qb) && qb.height === h)) continue
        const tq = blockTime(qb)
        // each pinned witness cosigns one tree for each size and never a smaller one after a larger: a witness that
        // cosigned a tree without the plan this late cannot have cosigned the plan in time. Too few of the others are
        // left to have done so only when all but need - 1 of the pinned witnesses show it.
        const names = new Set(cps.filter((c) => c.size <= i).flatMap((c) => c.cosigners.filter((x) => x.time + PLAN_BEFORE > tq).map((x) => x.name)))
        if (names.size >= lg.witnesses.length - need + 1) { late = [null, tq, names.size]; break }
      }
      const ser = isObj(po) && pairOf(po.bundle_sha256, po.selection) === pair ? prior.get(po.note) : undefined
      if (late) row.status = `void: ${late[2]} pinned witness(es) cosigned a tree without it less than ${PLAN_BEFORE} s before its block`
      else if (ser && ser.config.bundles.some((b) => pairOf(b.bundle_sha256, b.selection) === pair) && i < firstMine) {
        row.status = 'earlier series ' + po.note.slice(NOTE_PREFIX.length, NOTE_PREFIX.length + 16)
        ser.plans.push(i); series.add(po.note)
      } else {
        plans.push(row)
        return ['fail', `the plan at index ${i} (selection block ${h}, k ${row.k}) is due by this run's block, is not of this run config, nothing shows it was logged too late to be used, and it is not of an earlier run config the plan log carries logged before this one's plans: the questions may have been chosen among plans after the blocks`, plans, null, []]
      }
    }
    plans.push(row)
  }
  const missing = cfg.bundles.filter((b) => !seen.has(pairOf(b.bundle_sha256, b.selection))).map((b) => b.role)
  if (missing.length) return ['fail', `the ${missing[0]} bundle of the run config has no plan in the log before this run`, plans, null, []]
  // the earlier series, oldest first: each closed before this run config's first plan entry
  const earlier = [...series].map((n) => ({ note: n, ...prior.get(n) })).sort((x, y) => Math.max(...x.plans) - Math.max(...y.plans))
  const facts = []
  for (const S of earlier) {
    const st = seriesState(S.config, shown, loggedStarts, loggedEnds, ownRuns, chains, firstMine)
    facts.push({ run_config: S.note.slice(NOTE_PREFIX.length), plans: S.plans.map((i) => ({ index: i, plan_sha256: entries[i].plan_sha256, height: entries[i].selection.height })), closed: st.closed, complete: st.complete, runs: st.runs, calls: st.calls, why: st.why })
    if (!st.closed) return ['fail', `the earlier series ${S.note.slice(NOTE_PREFIX.length, NOTE_PREFIX.length + 16)} (plans at index ${S.plans.join(', ')}) was not closed before this run config's first plan (index ${firstMine}): ${st.why}; two series open at once could be chosen between after their blocks`, plans, null, facts]
  }
  if (facts.length && !facts[facts.length - 1].complete) return ['fail', `the series just before this one (${facts[facts.length - 1].run_config.slice(0, 16)}) was closed without being complete (${facts[facts.length - 1].why}): a series drawn again after an incomplete one counts only after a complete series between them`, plans, null, facts]
  const [, w] = best
  const ctx = { config: cfg, mine, provider: prov, entries, loggedStarts, shown, pair: pairOf(plan.bundle_sha256, plan.selection), startIndex: sIx }
  return ['pass', `plan ${entry.plan_sha256.slice(0, 16)} in the log at index ${p}, cosigned by ${w.name} at ${w.time}, ${tH - w.time} s before block ${sb.height}; run config ${note.slice(NOTE_PREFIX.length, NOTE_PREFIX.length + 16)}; ${plans.length} plan(s) due by this block, none outside the run config but void ones and those of ${facts.length} earlier closed series (${facts.filter((x) => !x.complete).length} not complete)`, plans, ctx, facts]
}
// The state of an earlier series (run config) seen from index `before` of the log: closed (every provider started every
// bundle of it, the last run of each ended before `before`, nothing of it started at or after `before`) and complete
// (closed, every run of it ended, every call the body its config fixes, and for every bundle but the trial the answer
// that counts, the first in log order, of every model to every question its runs selected is HTTP 200).
function seriesState (cfg, shown, loggedStarts, loggedEnds, ownRuns, chains, before) {
  const out = { closed: true, complete: true, runs: 0, calls: 0, why: '' }
  const not = (closed, why) => { if (closed === false) out.closed = false; out.complete = false; if (!out.why) out.why = why }
  for (const b of cfg.bundles) {
    const pair = pairOf(b.bundle_sha256, b.selection)
    for (const p of cfg.providers) {
      const runs = [...shown.entries()].filter(([, r]) => samePlan(r, pair, p.provider)).map(([h, r]) => [loggedStarts.get(h), r]).sort((x, y) => x[0] - y[0])
      out.runs += runs.length
      if (!runs.length) { not(false, `provider ${p.provider} never started its ${b.role} plan`); continue }
      if (runs.some(([i]) => i >= before)) not(false, `provider ${p.provider} started its ${b.role} plan after the next series' plans were logged`)
      const ends = runs.map(([, r]) => chainOf(r, ownRuns, chains, new Set(loggedEnds.keys())))
      const last = ends[ends.length - 1]
      if (!last || loggedEnds.get(recordHash(last[last.length - 1])) >= before) { not(false, `the last run of provider ${p.provider} on its ${b.role} plan has no end in the log before the next series' plans`); continue }
      if (ends.some((ch) => !ch)) { not(true, `a run of provider ${p.provider} on its ${b.role} plan never ended: what it was answered cannot be shown`); continue }
      if (ends.some((ch, k) => k > 0 && loggedEnds.get(recordHash(ends[k - 1][ends[k - 1].length - 1])) > runs[k][0])) { not(true, `two runs of provider ${p.provider} on its ${b.role} plan were open at once in the log`); continue }
      const calls = ends.flatMap((ch) => ch.filter((r) => r.kind === 'call'))
      out.calls += calls.length
      const got = new Map()
      for (const c of calls) {
        let body = null
        try { body = bodyJson(requestText(c.body.request)) } catch {}
        const user = isObj(body) && Object.prototype.hasOwnProperty.call(b.user_texts, c.body.question_id) ? b.user_texts[c.body.question_id] : undefined
        if (!isObj(body) || !p.models[b.role].includes(body.model) || user === undefined || ctext(body) !== ctext(expectedBody(p.shape, p.fixed, body.model, b.system_text, user))) { not(true, `a call of provider ${p.provider} on its ${b.role} plan is not the body its run config fixes`); break }
        const k = c.body.question_id + '\n' + body.model
        if (c.body.sent === true && c.body.error === null && !got.has(k)) got.set(k, isObj(c.body.response) ? c.body.response.status : null)
      }
      if (b.role === 'trial') continue
      for (const [, r] of runs) {
        for (const q of r.body.selected || []) {
          for (const m of p.models[b.role]) {
            const k = q + '\n' + m
            if (!got.has(k)) not(true, `model ${m} of provider ${p.provider} has no answer to question ${q} of its ${b.role} plan`)
            else if (got.get(k) !== 200) not(true, `the answer that counts of model ${m} of provider ${p.provider} to question ${q} of its ${b.role} plan is HTTP ${got.get(k)}`)
          }
        }
      }
    }
  }
  return out
}
// For the operator's tools, before plans are logged and before a run: the series of the log seen from index `before`
// (the size of the log when new plans are to be logged, or the index of the run config's first plan). `pl` is
// {entries, configs, plans, starts, runs} as a plan log carries them. Returns {problems, series}: every plan entry
// before `before` has to be of a config given, every start entry has to be shown, every series has to be closed, and
// the newest complete; otherwise plans logged at `before` cannot count (check plan_logged).
export function seriesOfLog (pl, before) {
  const entries = Array.isArray(pl.entries) ? pl.entries : []
  const problems = []
  const configs = new Map()
  for (const c of (Array.isArray(pl.configs) ? pl.configs : [])) {
    const why = configProblem(c)
    if (why) problems.push('a run config given: ' + why)
    else configs.set(NOTE_PREFIX + hex(sha256(canonical(c))), { config: c, plans: [] })
  }
  const objs = new Map()
  for (const x of (Array.isArray(pl.plans) ? pl.plans : [])) { try { objs.set(hex(sha256(canonical(x))), x) } catch {} }
  const loggedStarts = new Map(); const loggedEnds = new Map()
  entries.forEach((e, i) => {
    if (!isObj(e) || e.kind !== 'enclave-fetch') return
    const m = e.phase === 'start' ? loggedStarts : e.phase === 'end' ? loggedEnds : null
    if (m && !m.has(e.record_sha256)) m.set(e.record_sha256, i)
  })
  const shown = new Map()
  const chains = Array.isArray(pl.runs) ? pl.runs.filter((ch) => Array.isArray(ch) && ch.length && isObj(ch[0])) : []
  for (const r of (Array.isArray(pl.starts) ? pl.starts : []).concat(chains.map((ch) => ch[0]))) { try { const h = recordHash(r); if (loggedStarts.has(h)) shown.set(h, r) } catch {} }
  for (const [h, i] of loggedStarts) if (i < before && !shown.has(h)) problems.push(`the run start at index ${i} is not given (settings earlier_starts or earlier_runs)`)
  entries.slice(0, before).forEach((e, i) => {
    if (!isObj(e) || e.kind !== 'question-plan') return
    const po = objs.get(e.plan_sha256)
    const S = isObj(po) ? configs.get(po.note) : undefined
    if (!S) problems.push(`the plan at index ${i} is not a plan of a run config given (settings earlier_configs and earlier_plans)`)
    else S.plans.push(i)
  })
  const series = [...configs.entries()].filter(([, S]) => S.plans.length).sort((x, y) => Math.max(...x[1].plans) - Math.max(...y[1].plans)).map(([n, S]) => {
    const st = seriesState(S.config, shown, loggedStarts, loggedEnds, [], chains, before)
    return { run_config: n.slice(NOTE_PREFIX.length), plans: S.plans, closed: st.closed, complete: st.complete, runs: st.runs, calls: st.calls, why: st.why }
  })
  for (const x of series) if (!x.closed) problems.push(`the series ${x.run_config.slice(0, 16)} is not closed: ${x.why}`)
  if (series.length && series[series.length - 1].closed && !series[series.length - 1].complete) problems.push(`the newest series ${series[series.length - 1].run_config.slice(0, 16)} is closed but not complete (${series[series.length - 1].why}): a complete series has to come before one that counts`)
  return { problems, series }
}
// The records of an earlier run from its run_start to a run_end that is in the log, linked record to record by their
// hashes (so the logged end fixes every record between), or null.
function chainOf (start, ownRuns, chains, loggedEnds) {
  const h = recordHash(start)
  for (const x of ownRuns) {
    if (recordHash(x.start) === h && x.end && loggedEnds.has(recordHash(x.end))) return [x.start].concat(x.open ? [x.open] : [], x.calls, [x.end])
  }
  for (const ch of chains) {
    if (!(Array.isArray(ch) && ch.length >= 2 && ch.every(isObj))) continue
    try {
      if (recordHash(ch[0]) !== h) continue
      const rid = start.body.run
      // v5: the records from the run's start to its logged end, as the boot's chain holds them (each names the hash of
      // the one before, so the logged end fixes them all); records of the boot's other runs may lie between
      const last = ch[ch.length - 1]
      if (!(ch.every((r) => r.boot === start.boot && isObj(r.body) && typeof r.body.run === 'string') && last.kind === 'run_end' && last.body.run === rid &&
        ch.slice(1, -1).every((r) => r.body.run === rid ? (r.kind === 'run_open' || r.kind === 'call') : ['run_start', 'run_open', 'call', 'run_end'].includes(r.kind)) &&
        ch.slice(0, -1).every((r, i) => ch[i + 1].prev === recordHash(r)) && loggedEnds.has(recordHash(last)))) continue
    } catch { continue }
    return ch.filter((r) => r.body.run === start.body.run)
  }
  return null
}
// series: every provider of the run config started every plan of it (none dropped), and this run is the first of its
// plan and provider, or every earlier one ended incomplete, in the log, with its records. Returns [status, detail,
// series, earlier calls].
export function checkSeries (ctx, bundle, run, ownRuns) {
  const { config: cfg, entries, shown } = ctx
  const series = []; const missing = []
  for (const b of cfg.bundles) {
    const pair = pairOf(b.bundle_sha256, b.selection)
    for (const p of cfg.providers) {
      const n = [...shown.values()].filter((r) => samePlan(r, pair, p.provider)).length
      series.push({ provider: p.provider, role: b.role, starts: n })
      if (!n) missing.push([p.provider, b.role])
    }
  }
  if (missing.length) return ['fail', `provider ${missing[0][0]} never started the ${missing[0][1]} plan of the run config in the log: a provider may have been dropped after the block`, series, []]
  const me = recordHash(run.start)
  const myIx = ctx.loggedStarts.get(me)
  const pr = run.start.body.plan.provider
  const earlier = [...shown.entries()].filter(([h, r]) => h !== me && samePlan(r, ctx.pair, pr) && ctx.loggedStarts.get(h) < myIx).map(([h]) => [ctx.loggedStarts.get(h), h]).sort((a, b) => a[0] - b[0])
  const loggedEnds = new Set(entries.filter((e) => e.kind === 'enclave-fetch' && e.phase === 'end').map((e) => e.record_sha256))
  const endIx = new Map(); entries.forEach((e, i) => { if (e.kind === 'enclave-fetch' && e.phase === 'end' && !endIx.has(e.record_sha256)) endIx.set(e.record_sha256, i) })
  const chains = isObj(bundle.plan_log) && Array.isArray(bundle.plan_log.runs) ? bundle.plan_log.runs : []
  // v5: the runs of one plan and provider follow one another in the log: each starts after the one before it ended. Two
  // that were open at once could be asked in either order, and the one asked second kept if the first was not answered.
  const myEnd = run.end ? endIx.get(recordHash(run.end)) : undefined
  const later = [...shown.entries()].filter(([h, r]) => h !== me && samePlan(r, ctx.pair, pr) && ctx.loggedStarts.get(h) > myIx).map(([h]) => ctx.loggedStarts.get(h))
  if (later.some((ix) => myEnd === undefined || ix < myEnd)) return ['fail', `another run of this plan and provider started (log index ${Math.min(...later)}) before this run's end was logged: the two were open at once`, series, []]
  let prev = []
  for (const [ix, h] of earlier) {
    const ch = chainOf(shown.get(h), ownRuns, chains, loggedEnds)
    if (ch && endIx.get(recordHash(ch[ch.length - 1])) > myIx) return ['fail', `an earlier run of this plan and provider (start at log index ${ix}) ended after this run started: the two were open at once`, series, []]
    if (!ch) return ['fail', `an earlier run of this plan and provider (start at log index ${ix}) has no end in the log with its records: what it was answered cannot be shown, so this run does not count`, series, []]
    if (ch[ch.length - 1].body.complete === true) return ['fail', `an earlier run of this plan and provider (start at log index ${ix}) ended complete: that run counts, not this one`, series, []]
    prev = prev.concat(ch.filter((r) => r.kind === 'call'))
  }
  return ['pass', `${cfg.providers.length} provider(s) started each of the ${cfg.bundles.length} plan(s) of the run config; ` + (earlier.length ? `${earlier.length} earlier run(s) of its plan and provider ended incomplete, and their answers come first` : 'this run is the first of its plan and provider'), series, prev]
}
// run_config: every call of this run (and of the earlier runs of its plan and provider) is the one request body the run
// config fixes for its model and question, and every model of the config has an answer to every selected question; the
// first answer of each counts. Returns [status, detail, first answers].
export function checkRunConfig (ctx, run, prev) {
  const { mine, provider: prov } = ctx
  const models = prov.models[mine.role]
  const texts = mine.user_texts
  const calls = prev.concat(run.calls)
  for (const c of calls) {
    const b = c.body
    let got = null
    try { got = bodyJson(requestText(b.request)) } catch { got = null }
    if (!isObj(got)) return ['fail', `record ${c.seq} of run ${String(b.run).slice(0, 8)}: the request body is not the JSON the enclave writes`, []]
    const m = got.model
    if (!models.includes(m)) return ['fail', `record ${c.seq} of run ${String(b.run).slice(0, 8)}: model ${m} is not one the run config names for ${prov.provider} (${mine.role})`, []]
    const user = Object.prototype.hasOwnProperty.call(texts, b.question_id) ? texts[b.question_id] : undefined
    if (user === undefined || ctext(got) !== ctext(expectedBody(prov.shape, prov.fixed, m, mine.system_text, user))) return ['fail', `record ${c.seq} of run ${String(b.run).slice(0, 8)}: the request is not the one the run config fixes for model ${m} and question ${b.question_id} (system text, user text or fixed fields)`, []]
  }
  const first = new Map()
  for (const c of calls) {
    const b = c.body
    const k = b.question_id + '\n' + JSON.parse(requestText(b.request)).model
    if (b.sent === true && b.error === null && !first.has(k)) first.set(k, c)
  }
  const sel = run.start.body.selected
  const answers = []; const missing = []
  for (const q of sel) for (const m of models) { const c = first.get(q + '\n' + m); if (c) answers.push({ question_id: q, model: m, run: c.body.run, seq: c.seq, status: isObj(c.body.response) && c.body.response.status !== undefined ? c.body.response.status : null }); else missing.push([q, m]) }
  if (missing.length) return ['fail', `${missing.length} of ${sel.length * models.length} answers missing: model ${missing[0][1]} has no answer to question ${missing[0][0]}`, answers]
  return ['pass', `${calls.length} call(s), every one the request the run config fixes; ${models.length} model(s) answered all ${sel.length} selected questions, the first answer of each counts`, answers]
}
export function selectQuestions (ids, blockHash, k) {
  const scored = ids.map((id) => [hex(sha256(enc.encode(SELECT_METHOD + '\n' + blockHash + '\n' + id))), id])
  scored.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
  return scored.slice(0, k).map((x) => x[1])
}
// every string inside a JSON value
function strings (v, out = []) {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out))
  else if (isObj(v)) Object.entries(v).forEach(([k, x]) => { out.push(k); strings(x, out) })
  return out
}
const utf8 = (b) => new TextDecoder('utf-8', { fatal: true }).decode(b)
export function requestText (req) { return utf8(unb64(req.body_b64)) }
// A request asks a question when one string of its JSON body holds the question's text.
export function asksQuestion (bodyText, text) { try { return typeof text === 'string' && text.length > 0 && strings(JSON.parse(bodyText)).some((x) => x.includes(text)) } catch { return false } }

function blockOk (b) { return isObj(b) && Number.isSafeInteger(b.height) && b.height >= 0 && HASH.test(b.hash || '') && typeof b.header === 'string' }
const headerCheck = (b, maxTarget) => checkHeader(b, maxTarget)
const canonicalText = (v) => { try { return hex(canonical(v)) } catch { return null } }
const qOkOf = (qb) => isObj(qb) && qb.format === QUESTIONS_FORMAT && Array.isArray(qb.questions) && qb.questions.every((q) => isObj(q) && typeof q.id === 'string' && typeof q.text === 'string' && q.text.length > 0) && new Set(qb.questions.map((q) => q.id)).size === qb.questions.length
function tokenPayload (t) {
  try { const p = t.split('.')[1]; return JSON.parse(utf8(unb64(p.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - p.length % 4) % 4)))) } catch { return null }
}

// policy: { enclave: {root_pem, image_digests, hardware, audience}, intel: {root_der_b64, collateral} | null,
//   evidence_required, providers: {name: {host, path, key_header}}, ct: {log_list, min_scts}, log: {origin, vkey,
//   witnesses, min_cosigners}, max_target (BigInt, default MAX_TARGET) }
export async function checkBundle (bundle, policy) {
  const state = { checks: [], facts: {} }
  try { return await checkBundleInner(bundle, policy, state) } catch (e) {
    state.checks.push(['malformed', 'fail', 'the bundle cannot be read here: ' + String(e.message || e).slice(0, 120)])
    return { verdict: 'FAILED', checks: state.checks, facts: state.facts }
  }
}
async function checkBundleInner (bundle, policy, state) {
  const checks = state.checks
  const facts = state.facts
  const add = (name, status, detail) => checks.push([name, status, detail])
  const done = () => {
    const recordsOk = checks.filter(([n]) => RECORD_CHECKS.includes(n)).every(([, s]) => s === 'pass' || s === 'skip')
    const all = checks.every(([, s]) => s === 'pass' || s === 'skip')
    const pending = !all && checks.every(([, s]) => s !== 'fail')
    const verdict = all ? 'WHOLE_RUN_VERIFIED' : (recordsOk && pending ? 'WHOLE_RUN_PENDING' : (recordsOk ? 'RECORDS_VERIFIED' : 'FAILED'))
    return { verdict, checks, facts }
  }
  const maxTarget = typeof policy.max_target === 'bigint' ? policy.max_target : MAX_TARGET

  // 1. format
  const recs = isObj(bundle) && Array.isArray(bundle.records) ? bundle.records : null
  const fmtErr = []
  if (!isObj(bundle) || bundle.format !== BUNDLE_FORMAT) fmtErr.push('not a ' + BUNDLE_FORMAT + ' bundle')
  else if (!recs || !recs.length) fmtErr.push('no records')
  else {
    recs.forEach((r, i) => {
      if (!isObj(r) || r.format !== FORMAT || !HASH.test(r.boot || '') || !Number.isSafeInteger(r.seq) || r.seq < 0 || !HASH.test(r.prev || '') || !KINDS.includes(r.kind) || !isObj(r.body) || !isObj(r.sig)) fmtErr.push(`record ${i} is not a ${FORMAT} record`)
      else { try { canonical(r) } catch (e) { fmtErr.push(`record ${i} has no canonical bytes`) } }
    })
    if (!fmtErr.length && recs[0].kind !== 'boot') fmtErr.push('the first record is not the boot record')
    if (!fmtErr.length && recs.some((r) => r.boot !== recs[0].boot)) fmtErr.push('records of more than one boot')
  }
  if (fmtErr.length) { add('format', 'fail', fmtErr[0]); return done() }
  add('format', 'pass', `${recs.length} records of boot ${recs[0].boot.slice(0, 16)}`)
  const boot = recs[0]
  const ks = boot.body.keyset
  facts.boot = boot.boot

  // 2. attestation: Google's token names the keyset, under the pinned enclave entry
  const att = isObj(bundle.attestation) ? bundle.attestation : {}
  let payload = null
  {
    const errs = []
    if (!isObj(ks) || typeof ks.sign !== 'string' || typeof ks.kem !== 'string' || ks.suite !== FORMAT || ks.kem_suite !== KEM_SUITE) errs.push('the boot record has no keyset')
    else if (keysetHash(ks) !== boot.boot) errs.push('the boot id is not the hash of the keyset')
    if (typeof att.gcp !== 'string') errs.push('no token')
    else {
      const tokHash = hex(sha256(enc.encode(att.gcp)))
      if (!isObj(boot.body.attestation) || boot.body.attestation.token_sha256 !== tokHash) errs.push('the token is not the one the boot record names')
      const tp = tokenPayload(att.gcp)
      const iat = tp ? tp.iat : null
      const v = verifyToken(att.gcp, policy.enclave.root_pem, Number.isSafeInteger(iat) ? iat : 0)
      errs.push(...v.errors)
      payload = v.payload || null
      const s = summary(payload || {})
      const auds = Array.isArray(s.aud) ? s.aud : [s.aud]
      if (!auds.includes(policy.enclave.audience)) errs.push('wrong_audience')
      const nonces = Array.isArray(s.eat_nonce) ? s.eat_nonce : (typeof s.eat_nonce === 'string' ? [s.eat_nonce] : [])
      if (!nonces.includes(NONCE_PREFIX + boot.boot)) errs.push('nonce_does_not_name_the_keyset')
      if (s.swname !== 'CONFIDENTIAL_SPACE') errs.push('not_confidential_space')
      if (s.dbgstat !== 'disabled-since-boot') errs.push('debugging_not_disabled')
      if (!(policy.enclave.hardware || []).includes(s.hwmodel)) errs.push('unknown_hardware')
      if (!Array.isArray(s.support_attributes) || !s.support_attributes.includes('STABLE')) errs.push('not_the_stable_production_image')
      if (!(policy.enclave.image_digests || []).includes(s.image_digest)) errs.push('image_not_allowed')
      facts.token = { iat: s.iat, hwmodel: s.hwmodel, image_digest: s.image_digest }
    }
    const uniq = [...new Set(errs)]
    add('attestation', uniq.length ? 'fail' : 'pass', uniq.length ? uniq.join(', ') : `Google's token names keyset ${boot.boot.slice(0, 16)} in image ${facts.token.image_digest}`)
  }

  // 3. evidence: the raw TDX quote to Intel's root (WITNESS.md section 13), when present
  {
    const named = isObj(boot.body.attestation) ? boot.body.attestation.evidence_sha256 : null
    if (!isObj(att.evidence)) {
      if (policy.evidence_required) add('evidence', 'fail', 'no raw evidence, and the policy requires it')
      else add('evidence', 'skip', 'no raw evidence' + (isObj(boot.body.attestation) && boot.body.attestation.evidence_error ? ' (the launcher said: ' + String(boot.body.attestation.evidence_error).slice(0, 120) + ')' : ''))
    } else if (named !== hex(sha256(canonical(att.evidence)))) add('evidence', 'fail', 'the evidence is not the one the boot record names')
    else if (!policy.intel || !payload) add('evidence', 'fail', 'no Intel root in the policy, or no token to bind the evidence to')
    else {
      const v = verifyEvidenceForToken(att.evidence, payload, policy.intel.collateral, unb64(policy.intel.root_der_b64), payload.iat)
      add('evidence', v.ok ? 'pass' : 'fail', v.ok ? `TD quote to Intel's root, TCB ${v.facts.tcb_status}, nonce and image match the token` : v.reasons.join(', '))
    }
  }

  // 4. signatures
  {
    let bad = null
    for (const r of recs) {
      const [ok, why] = isObj(ks) ? await checkSig(withoutSig(r), r.sig, ks.sign) : [false, 'no keyset']
      if (!ok) { bad = `record ${r.seq}: ${why}`; break }
    }
    add('signatures', bad ? 'fail' : 'pass', bad || `${recs.length} records signed by the boot's key`)
  }

  // 5. sequence and 6. chain
  {
    const skip = recs.findIndex((r, i) => r.seq !== i)
    add('sequence', skip < 0 ? 'pass' : 'fail', skip < 0 ? `seq 0 to ${recs.length - 1}, none missing` : `record ${skip} has seq ${recs[skip].seq}, not ${skip}`)
    let brk = null
    if (boot.prev !== ZERO) brk = 'the boot record does not start the chain'
    for (let i = 1; i < recs.length && !brk; i++) if (recs[i].prev !== recordHash(recs[i - 1])) brk = `record ${i} does not name the hash of record ${i - 1}`
    add('chain', brk ? 'fail' : 'pass', brk || 'every record names the hash of the one before it')
  }

  // 7. no key
  {
    let leak = null
    for (const r of recs) {
      if (r.kind === 'call' && isObj(r.body.request)) {
        const req = r.body.request
        for (const h of Array.isArray(req.headers) ? req.headers : []) if (Array.isArray(h) && typeof h[0] === 'string' && SECRET_HEADERS.includes(h[0].toLowerCase())) leak = `record ${r.seq} keeps the header ${h[0]}`
        let text = ''
        try { text = requestText(req) } catch { leak = leak || `record ${r.seq}: the request body is not UTF-8 base64` }
        for (const p of KEY_PATTERNS) if (!leak && p.test(text)) leak = `record ${r.seq}: the request body holds a string shaped like an API key`
      }
      for (const s of strings(r)) for (const p of KEY_PATTERNS) if (!leak && p.test(s)) leak = `record ${r.seq} holds a string shaped like an API key`
      if (leak) break
    }
    add('no_key', leak ? 'fail' : 'pass', leak || 'no key header and nothing shaped like a key in any record')
  }

  // 8. blocks: real headers, heights never going back, times not before what the record could know
    {
    let prob = null
    let last = -1; let floor = Number.isSafeInteger(facts.token && facts.token.iat) ? facts.token.iat : 0
    for (const r of recs) {
      const b = r.body.block
      if (!blockOk(b)) { prob = `record ${r.seq} names no block`; break }
      const c = headerCheck(b, maxTarget)
      if (!c.ok) { prob = `record ${r.seq}: ${c.problems[0]}`; break }
      if (b.height < last) { prob = `record ${r.seq} names block ${b.height}, older than block ${last} of an earlier record`; break }
      if (c.time + SLACK < floor) { prob = `record ${r.seq} names block ${b.height} of time ${c.time}, more than two hours before ${floor}, a time the enclave had already seen`; break }
      if (r.kind === 'boot' && Number.isSafeInteger(floor) && c.time > floor + SLACK) { prob = `the boot record names block ${b.height} of time ${c.time}, more than two hours after the token's time ${floor}`; break }
      last = b.height
      if (r.kind === 'run_open' && isObj(r.body.log)) {
        const cs = await checkCheckpoint(r.body.log.checkpoint, { logVkey: policy.log.vkey, witnesses: policy.log.witnesses, origin: policy.log.origin })
        if (cs.ok) for (const x of cs.cosigners) floor = Math.max(floor, x.time)
      }
    }
    add('blocks', prob ? 'fail' : 'pass', prob || `every record names a Bitcoin block, heights ${recs[0].body.block.height} to ${last}`)
  }

  // 9. tls and 10. sct
  const logs = logIndex(policy.ct.log_list)
  const calls = recs.filter((r) => r.kind === 'call')
  {
    let tlsProb = null; let sctProb = null; let n = 0
    const opsSeen = new Set()
    for (const r of calls) {
      const q = r.body.request; const t = r.body.tls
      const prov = policy.providers[r.body.provider]
      if (!prov) { tlsProb = `record ${r.seq}: provider ${String(r.body.provider).slice(0, 40)} is not in the policy`; break }
      if (!isObj(q) || q.method !== 'POST' || q.host !== prov.host || q.path !== prov.path || q.key_header !== prov.key_header) { tlsProb = `record ${r.seq}: the request is not to ${prov.host}${prov.path}`; break }
      if (r.body.sent !== true) continue // the request was never sent (its error is in the record), so no key left the enclave
      if (!isObj(t) || t.servername !== prov.host || !['TLSv1.2', 'TLSv1.3'].includes(t.version) || !Array.isArray(t.chain_der_b64) || t.chain_der_b64.length < 2 || !t.chain_der_b64.every((x) => typeof x === 'string')) { tlsProb = `record ${r.seq}: no TLS session to ${prov.host} with a chain of two or more certificates`; break }
      let certs
      try { certs = t.chain_der_b64.map((x) => parseCert(unb64(x))) } catch (e) { tlsProb = `record ${r.seq}: a certificate cannot be read`; break }
      const leaf = certs[0]
      const time = blockOk(r.body.block) ? checkHeader(r.body.block, maxTarget).time : undefined
      if (!Number.isSafeInteger(time)) { tlsProb = `record ${r.seq}: its block cannot be read`; break }
      if (!hostMatches(leaf.san, prov.host)) { tlsProb = `record ${r.seq}: the certificate is not for ${prov.host}`; break }
      let chainOk = true
      for (let i = 0; i + 1 < certs.length; i++) if (!eq(certs[i].issuer, certs[i + 1].subject) || !certs[i + 1].ca || !verifyWithSpki(certs[i + 1].spki, certs[i].sigOid, certs[i].tbsBytes, certs[i].signature)) chainOk = false
      if (!chainOk) { tlsProb = `record ${r.seq}: a certificate of the chain is not signed by the next one`; break }
      if (leaf.notBefore > time + SLACK || leaf.notAfter + SLACK < time) { tlsProb = `record ${r.seq}: the certificate was not valid at the time of block ${r.body.block.height}`; break }
      n++
      if (!sctProb) {
        const s = checkScts(leaf, certs[1], logs)
        const min = policy.ct.min_scts || 2
        if (s.valid.length < min) sctProb = `record ${r.seq}: ${s.valid.length} valid SCT${s.valid.length === 1 ? '' : 's'} from distinct listed logs, ${min} needed` + (s.problems.length ? ` (${s.problems[0]})` : '')
        else s.valid.forEach((v) => opsSeen.add(v.operator))
      }
    }
    add('tls', tlsProb ? 'fail' : 'pass', tlsProb || `${n} TLS sessions to the provider's host, chains signed link by link, certificates valid at their blocks`)
    add('sct', sctProb ? 'fail' : (tlsProb ? 'fail' : 'pass'), sctProb || (tlsProb ? 'not checked: tls failed' : `every certificate has ${policy.ct.min_scts || 2} or more SCTs from distinct logs of the pinned list (operators: ${[...opsSeen].sort().join(', ')})`))
  }

  // 11. run structure, and 12. start logged
  const runs = []
  {
    // v5: several runs may be started before any opens (a series' starts in one go); each run's records keep their order
    let prob = null; const byId = new Map()
    for (const r of recs.slice(1)) {
      const b = r.body
      if (r.kind === 'boot') { prob = `record ${r.seq} is a second boot record`; break }
      if (r.kind === 'run_start') {
        if (!/^[0-9a-f]{32}$/.test(b.run || '') || !isObj(b.plan) || !Array.isArray(b.selected) || !blockOk(b.selection_block)) { prob = `record ${r.seq}: a run start without run, plan, selected and selection block`; break }
        if (byId.has(b.run)) { prob = `record ${r.seq} starts run ${b.run} a second time`; break }
        const x = { id: b.run, start: r, open: null, calls: [], end: null }
        byId.set(b.run, x); runs.push(x)
        continue
      }
      const cur = byId.get(b.run)
      if (!cur || cur.end) { prob = `record ${r.seq} (${r.kind}) is outside an open run`; break }
      if (r.kind === 'run_open') {
        if (cur.open || cur.calls.length) { prob = `record ${r.seq}: a second run_open`; break }
        if (b.start_seq !== cur.start.seq || b.start_hash !== recordHash(cur.start)) { prob = `record ${r.seq}: run_open does not name its run_start`; break }
        cur.open = r
      } else if (r.kind === 'call') {
        if (!cur.open) { prob = `record ${r.seq}: a call before the run's start was logged`; break }
        if (b.call_no !== cur.calls.length) { prob = `record ${r.seq}: call number ${b.call_no}, not ${cur.calls.length}`; break }
        if (!cur.start.body.selected.includes(b.question_id)) { prob = `record ${r.seq}: question ${String(b.question_id).slice(0, 40)} was not selected`; break }
        if (b.provider !== cur.start.body.plan.provider) { prob = `record ${r.seq}: another provider than the plan's`; break }
        cur.calls.push(r)
      } else if (r.kind === 'run_end') {
        if (b.start_seq !== cur.start.seq || b.calls !== cur.calls.length || typeof b.complete !== 'boolean') { prob = `record ${r.seq}: run_end does not count its run`; break }
        const answered = new Set(cur.calls.filter((c) => c.body.sent === true && c.body.error === null).map((c) => c.body.question_id))
        const all = cur.start.body.selected.every((q) => answered.has(q))
        if (b.complete !== all) { prob = `record ${r.seq}: run_end says complete ${b.complete}, the calls say ${all}`; break }
        cur.end = r
      }
    }
    if (!prob && !runs.length) prob = 'no run in the records'
    add('run', prob ? 'fail' : 'pass', prob || runs.map((x) => `run ${x.id.slice(0, 8)}: ${x.calls.length} calls${x.end ? (x.end.body.complete ? ', complete' : ', ended incomplete') : ', not ended'}`).join('; '))
  }
  const proofCheck = async (proof, record, phase) => {
    if (!isObj(proof)) return ['pending', 'no proof']
    const want = logEntry(phase, record)
    if (!isObj(proof.entry) || hex(sha256(canonical(proof.entry))) !== hex(sha256(canonical(want)))) return ['fail', `the log entry is not the ${phase} entry of record ${record.seq}`]
    const cs = await checkCheckpoint(proof.checkpoint, { logVkey: policy.log.vkey, witnesses: policy.log.witnesses, origin: policy.log.origin })
    if (!cs.ok) return ['fail', 'the checkpoint: ' + cs.why]
    let incl = false
    try { incl = proof.size === cs.size && Number.isSafeInteger(proof.index) && Array.isArray(proof.path) && proof.path.every((x) => HASH.test(x)) && verifyInclusion(proof.index, proof.size, leafHash(proof.entry), proof.path.map(unhex), cs.root) } catch { incl = false }
    if (!incl) return ['fail', `the entry is not in the checkpoint of size ${cs.size}`]
    const need = policy.log.min_cosigners || 1
    if (cs.cosigners.length < need) return ['pending', `in the log at index ${proof.index}, but the checkpoint has ${cs.cosigners.length} pinned cosignature(s), ${need} needed`]
    return ['pass', `in the log at index ${proof.index}, checkpoint of size ${cs.size} cosigned by ${cs.cosigners.map((x) => x.name).join(', ')}`]
  }
  {
    let st = ['pass', '']; const parts = []
    for (const x of runs) {
      if (!x.open) { if (x.calls.length || x.end) st = ['fail', `run ${x.id.slice(0, 8)} has no run_open`]; else parts.push(`run ${x.id.slice(0, 8)}: start not yet confirmed`); continue }
      const [s, d] = await proofCheck(x.open.body.log, x.start, 'start')
      if (s !== 'pass') { st = ['fail', `run ${x.id.slice(0, 8)}: the enclave went on without a cosigned proof: ${d}`]; break }
      parts.push(`run ${x.id.slice(0, 8)}: ${d}`)
    }
    add('start_logged', st[0], st[0] === 'pass' ? parts.join('; ') : st[1])
  }

  // whole run: the run named by the bundle (or the only one)
  const run = bundle.run === undefined ? (runs.length === 1 ? runs[0] : null) : runs.find((x) => x.id === bundle.run)
  if (!run) { add('whole_run', 'fail', 'the bundle does not name one run of the records'); return done() }
  const plan = run.start.body.plan
  // 13. anchor: the question bundle was fixed in Bitcoin before the selection block
  const qb = bundle.questions
  {
    let st = null
    const qOk = qOkOf(qb)
    if (!qOk) st = ['fail', 'the bundle carries no question bundle']
    else if (hex(sha256(canonical(qb))) !== plan.bundle_sha256 || run.start.body.bundle_sha256 !== plan.bundle_sha256) st = ['fail', 'the question bundle is not the one the plan names']
    else if (!isObj(plan.bundle_anchor) || !blockOk(plan.bundle_anchor.block)) st = ['fail', 'the plan has no Bitcoin anchor of the question bundle']
    else {
      const ab = plan.bundle_anchor.block
      try {
        const [digest, node] = otsParseFile(unb64(plan.bundle_anchor.ots_b64))
        const hc = headerCheck(ab, maxTarget)
        const root = hex(unhex(ab.header.slice(72, 136)))
        if (hex(digest) !== plan.bundle_sha256) st = ['fail', 'the timestamp is of another digest']
        else if (!hc.ok) st = ['fail', 'the anchor block: ' + hc.problems[0]]
        else if (!otsWalk(node).some(([k, h, msg]) => k === 'bitcoin' && h === ab.height && hex(msg) === root)) st = ['fail', `the timestamp does not lead to the merkle root of block ${ab.height}`]
        else if (!(ab.height < plan.selection.height)) st = ['fail', `the anchor block ${ab.height} is not before the selection block ${plan.selection.height}`]
        else st = ['pass', `question bundle ${plan.bundle_sha256.slice(0, 16)} in Bitcoin block ${ab.height}, before selection block ${plan.selection.height}`]
      } catch (e) { st = ['fail', 'the timestamp cannot be read: ' + String(e.message || e).slice(0, 80)] }
    }
    add('anchor', st[0], st[1])
  }
  // 14. selection: the questions came from the block, not from the measurer
  {
    let st
    const sb = run.start.body.selection_block
    const s = plan.selection
    if (!qOkOf(qb)) st = ['fail', 'the bundle carries no question bundle']
    else if (!blockOk(run.start.body.block)) st = ['fail', 'the run start names no block']
    else if (!isObj(s) || s.method !== SELECT_METHOD || !Number.isSafeInteger(s.k) || s.k < 1 || !Number.isSafeInteger(s.height)) st = ['fail', 'the plan names no selection']
    else if (JSON.stringify(canonicalText(qb.selection)) !== JSON.stringify(canonicalText(s))) st = ['fail', 'the selection is not the one fixed in the anchored question bundle']
    else if (sb.height !== s.height || !headerCheck(sb, maxTarget).ok) st = ['fail', `the selection block is not a valid block ${s.height}`]
    else if (run.start.body.block.height < s.height) st = ['fail', 'the run started before its selection block']
    else if (!isObj(qb) || !Array.isArray(qb.questions) || s.k > qb.questions.length) st = ['fail', 'more questions to select than the bundle holds']
    else {
      const want = selectQuestions(qb.questions.map((q) => q.id), sb.hash, s.k)
      if (JSON.stringify(want) !== JSON.stringify(run.start.body.selected)) st = ['fail', 'the selected questions are not those block ' + s.height + ' selects']
      else {
        const texts = Object.fromEntries(qb.questions.map((q) => [q.id, q.text]))
        const bad = run.calls.find((c) => { try { return !asksQuestion(requestText(c.body.request), texts[c.body.question_id]) } catch { return true } })
        st = bad ? ['fail', `record ${bad.seq} does not ask question ${bad.body.question_id}`] : ['pass', `${s.k} of ${qb.questions.length} questions selected by block ${s.height}, every call asks its question`]
      }
    }
    add('selection', st[0], st[1])
    // 15. plan logged, 16. series, 17. run config
    let ctx = null
    if (st[0] !== 'pass') add('plan_logged', 'fail', 'not checked: the selection does not hold')
    else {
      const extra = isObj(bundle.plan_log) && Array.isArray(bundle.plan_log.starts) ? bundle.plan_log.starts.filter(isObj) : []
      const [s2, d2, plans, c2, prior] = await checkPlanLog(bundle, run, runs.map((x) => x.start).concat(extra), policy, runs)
      facts.plans = plans
      facts.earlier_series = prior
      facts.earlier_series_closed_incomplete = prior.filter((x) => x.closed && !x.complete).length
      ctx = c2
      add('plan_logged', s2, d2)
    }
    if (ctx === null) {
      add('series', 'fail', 'not checked: plan_logged does not hold')
      add('run_config', 'fail', 'not checked: plan_logged does not hold')
    } else {
      const [s3, d3, series, prev] = checkSeries(ctx, bundle, run, runs)
      facts.series = series
      add('series', s3, d3)
      const [s4, d4, answers] = checkRunConfig(ctx, run, prev)
      facts.first_answers = answers
      add('run_config', s4, d4)
    }
  }
  // 18. end logged
  {
    if (!run.end) add('end_logged', 'fail', 'the run has no run_end in the records')
    else { const [s, d] = await proofCheck(bundle.end_proof, run.end, 'end'); add('end_logged', s, d) }
  }
  // 19. complete
  {
    if (!run.end) add('complete', 'fail', 'the run did not end')
    else {
      const per = {}
      run.calls.forEach((c) => { per[c.body.question_id] = (per[c.body.question_id] || 0) + 1 })
      const retries = Object.values(per).reduce((t, n) => t + n - 1, 0)
      facts.calls = run.calls.length; facts.retries = retries
      add('complete', run.end.body.complete ? 'pass' : 'fail', `${run.calls.length} calls for ${run.start.body.selected.length} selected questions, ${retries} repeated, ${run.calls.filter((c) => c.body.error !== null).length} failed` + (run.end.body.complete ? '' : '; the run ended incomplete'))
    }
  }
  return done()
}
export const RECORD_CHECKS = ['format', 'attestation', 'evidence', 'signatures', 'sequence', 'chain', 'no_key', 'blocks', 'tls', 'sct', 'run', 'start_logged']
export { b64 }
