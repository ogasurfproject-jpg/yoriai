// YORIAI witness, yoriai-witness-v1: checks that a model's reply came from the provider's own API.
//
// A witness is a claim signed by an attestor that sat in the TLS connection between YORIAI and the
// provider (Reclaim's attestor-core protocol). The attestor saw the encrypted bytes come from the
// server, checked the server's certificate and the handshake, and signed the request (without the
// API key) and the whole response body. This file checks such a claim with no other code: Keccak-256,
// secp256k1 public key recovery and the canonical JSON are written out below. No dependencies.
//
// What a passing check means: an attestor whose address is pinned in witness/attestors.json signed
// that the provider's server answered this request with this body. It does not mean the provider
// ran the model it names; that is the provider's own statement, now carried with its own TLS answer.
// See WITNESS.md.

import { checkRecordAttestation } from './enclave.js'

export const WITNESS_VERSION = 'yoriai-witness-v1'
export const BODY_REGEX = '\\r\\n\\r\\n(?<body>.*)$'

// --------------------------------------------------------------------------------------------
// Keccak-256 (the original Keccak padding, as Ethereum uses; not SHA3-256)
// --------------------------------------------------------------------------------------------
// round constants as [low 32 bits, high 32 bits]
const RC = [
  1, 0, 0x8082, 0, 0x808a, 0x80000000, 0x80008000, 0x80000000, 0x808b, 0, 0x80000001, 0, 0x80008081, 0x80000000,
  0x8009, 0x80000000, 0x8a, 0, 0x88, 0, 0x80008009, 0, 0x8000000a, 0, 0x8000808b, 0, 0x8b, 0x80000000,
  0x8089, 0x80000000, 0x8003, 0x80000000, 0x8002, 0x80000000, 0x80, 0x80000000, 0x800a, 0, 0x8000000a, 0x80000000,
  0x80008081, 0x80000000, 0x8080, 0x80000000, 0x80000001, 0, 0x80008008, 0x80000000,
]
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14]
const PI = ROT.map((_, i) => { const x = i % 5, y = (i - x) / 5; return y + 5 * ((2 * x + 3 * y) % 5) })

// the state is 25 lanes of 64 bits, each kept as two 32-bit halves: s[2i] low, s[2i + 1] high
function keccakF(s) {
  const C = new Uint32Array(10)
  const B = new Uint32Array(50)
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) {
      C[2 * x] = s[2 * x] ^ s[2 * x + 10] ^ s[2 * x + 20] ^ s[2 * x + 30] ^ s[2 * x + 40]
      C[2 * x + 1] = s[2 * x + 1] ^ s[2 * x + 11] ^ s[2 * x + 21] ^ s[2 * x + 31] ^ s[2 * x + 41]
    }
    for (let x = 0; x < 5; x++) {
      const a = (x + 1) % 5
      const b = (x + 4) % 5
      const dLo = C[2 * b] ^ ((C[2 * a] << 1) | (C[2 * a + 1] >>> 31))
      const dHi = C[2 * b + 1] ^ ((C[2 * a + 1] << 1) | (C[2 * a] >>> 31))
      for (let y = 0; y < 25; y += 5) { s[2 * (y + x)] ^= dLo; s[2 * (y + x) + 1] ^= dHi }
    }
    for (let i = 0; i < 25; i++) {
      const lo = s[2 * i]
      const hi = s[2 * i + 1]
      const n = ROT[i]
      const j = PI[i]
      if (n === 0) { B[2 * j] = lo; B[2 * j + 1] = hi } else if (n < 32) {
        B[2 * j] = (lo << n) | (hi >>> (32 - n)); B[2 * j + 1] = (hi << n) | (lo >>> (32 - n))
      } else if (n === 32) { B[2 * j] = hi; B[2 * j + 1] = lo } else {
        const m = n - 32
        B[2 * j] = (hi << m) | (lo >>> (32 - m)); B[2 * j + 1] = (lo << m) | (hi >>> (32 - m))
      }
    }
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x++) {
        const a = y + x
        const b = y + ((x + 1) % 5)
        const c = y + ((x + 2) % 5)
        s[2 * a] = B[2 * a] ^ (~B[2 * b] & B[2 * c])
        s[2 * a + 1] = B[2 * a + 1] ^ (~B[2 * b + 1] & B[2 * c + 1])
      }
    }
    s[0] ^= RC[2 * round]
    s[1] ^= RC[2 * round + 1]
  }
}

export function keccak256(bytes) {
  const rate = 136
  const len = bytes.length
  const padded = new Uint8Array((Math.floor(len / rate) + 1) * rate)
  padded.set(bytes)
  padded[len] ^= 0x01
  padded[padded.length - 1] ^= 0x80
  const s = new Uint32Array(50)
  for (let off = 0; off < padded.length; off += rate) {
    for (let w = 0; w < rate / 4; w++) {
      const k = off + 4 * w
      s[w] ^= padded[k] | (padded[k + 1] << 8) | (padded[k + 2] << 16) | (padded[k + 3] << 24)
    }
    keccakF(s)
  }
  const out = new Uint8Array(32)
  for (let w = 0; w < 8; w++) {
    out[4 * w] = s[w] & 0xff; out[4 * w + 1] = (s[w] >>> 8) & 0xff
    out[4 * w + 2] = (s[w] >>> 16) & 0xff; out[4 * w + 3] = s[w] >>> 24
  }
  return out
}

// --------------------------------------------------------------------------------------------
// secp256k1: recover the signer's Ethereum address from a 65-byte signature
// --------------------------------------------------------------------------------------------
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n
const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n
const GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n
const mod = (a, m) => { const r = a % m; return r >= 0n ? r : r + m }
function powmod(b, e, m) {
  let r = 1n
  b = mod(b, m)
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n }
  return r
}
const inv = (a, m) => powmod(a, m - 2n, m)

// Jacobian points [X, Y, Z]; Z = 0 is the point at infinity
function jDouble([X, Y, Z]) {
  if (Z === 0n || Y === 0n) return [0n, 1n, 0n]
  const YY = (Y * Y) % P
  const S = (4n * X * YY) % P
  const M = (3n * X * X) % P
  const X3 = mod(M * M - 2n * S, P)
  const Y3 = mod(M * (S - X3) - 8n * YY * YY, P)
  const Z3 = (2n * Y * Z) % P
  return [X3, Y3, Z3]
}
function jAdd(p1, p2) {
  if (p1[2] === 0n) return p2
  if (p2[2] === 0n) return p1
  const [X1, Y1, Z1] = p1
  const [X2, Y2, Z2] = p2
  const Z1Z1 = (Z1 * Z1) % P
  const Z2Z2 = (Z2 * Z2) % P
  const U1 = (X1 * Z2Z2) % P
  const U2 = (X2 * Z1Z1) % P
  const S1 = (Y1 * Z2 * Z2Z2) % P
  const S2 = (Y2 * Z1 * Z1Z1) % P
  if (U1 === U2) return S1 === S2 ? jDouble(p1) : [0n, 1n, 0n]
  const H = mod(U2 - U1, P)
  const R = mod(S2 - S1, P)
  const HH = (H * H) % P
  const HHH = (H * HH) % P
  const X3 = mod(R * R - HHH - 2n * U1 * HH, P)
  const Y3 = mod(R * (U1 * HH - X3) - S1 * HHH, P)
  const Z3 = (H * Z1 * Z2) % P
  return [X3, Y3, Z3]
}
function jMul(pt, k) {
  let r = [0n, 1n, 0n]
  for (let i = BigInt(k.toString(2).length - 1); i >= 0n; i--) {
    r = jDouble(r)
    if ((k >> i) & 1n) r = jAdd(r, pt)
  }
  return r
}
function toAffine([X, Y, Z]) {
  if (Z === 0n) return null
  const zi = inv(Z, P)
  const zi2 = (zi * zi) % P
  return [(X * zi2) % P, (Y * zi2 * zi) % P]
}
const toBig = (bytes) => BigInt('0x' + (bytesToHex(bytes) || '0'))
const big32 = (x) => hexToBytes(x.toString(16).padStart(64, '0'))

export function recoverAddress(digest, sig) {
  if (sig.length !== 65) throw new Error('signature is not 65 bytes')
  const r = toBig(sig.slice(0, 32))
  const s = toBig(sig.slice(32, 64))
  let v = sig[64]
  if (v >= 27) v -= 27
  if (v !== 0 && v !== 1) throw new Error('signature v is not 27 or 28')
  if (r <= 0n || r >= N || s <= 0n || s >= N) throw new Error('signature r or s out of range')
  const x = r
  const alpha = mod(x * x * x + 7n, P)
  let y = powmod(alpha, (P + 1n) / 4n, P)
  if ((y * y) % P !== alpha) throw new Error('signature r is not on the curve')
  if ((y & 1n) !== BigInt(v)) y = P - y
  const z = mod(toBig(digest), N)
  const ri = inv(r, N)
  const sR = jMul([x, y, 1n], mod(s * ri, N))
  const zG = jMul([GX, GY, 1n], mod(N - ((z * ri) % N), N))
  const Q = toAffine(jAdd(sR, zG))
  if (!Q) throw new Error('recovered point is at infinity')
  const pub = new Uint8Array(64)
  pub.set(big32(Q[0]), 0)
  pub.set(big32(Q[1]), 32)
  return '0x' + bytesToHex(keccak256(pub).slice(12))
}

// --------------------------------------------------------------------------------------------
// bytes, text, canonical JSON (RFC 8785, as the attestor uses for the claim context)
// --------------------------------------------------------------------------------------------
export const utf8 = (s) => new TextEncoder().encode(s)
export function bytesToHex(b) { let h = ''; for (const x of b) h += x.toString(16).padStart(2, '0'); return h }
export function hexToBytes(h) {
  h = h.startsWith('0x') ? h.slice(2) : h
  if (h.length % 2 || /[^0-9a-fA-F]/.test(h)) throw new Error('not hex')
  const out = new Uint8Array(h.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16)
  return out
}

function utf16Cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0 } // JS string order is UTF-16 code unit order

export function jcs(v) {
  if (v === null || typeof v === 'boolean') return JSON.stringify(v)
  if (typeof v === 'string') return JSON.stringify(v)
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error('context number is not a safe whole number')
    return JSON.stringify(v)
  }
  if (Array.isArray(v)) return '[' + v.map(jcs).join(',') + ']'
  if (typeof v === 'object') {
    return '{' + Object.keys(v).sort(utf16Cmp).map((k) => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}'
  }
  throw new Error('context holds a value JSON cannot')
}

// --------------------------------------------------------------------------------------------
// the claim
// --------------------------------------------------------------------------------------------
export function claimIdentifier(claim) {
  const ctx = claim.context && claim.context.length > 0 ? jcs(JSON.parse(claim.context)) : ''
  return '0x' + bytesToHex(keccak256(utf8(claim.provider + '\n' + claim.parameters + '\n' + ctx)))
}

export function claimSignData(claim) {
  return [claim.identifier, String(claim.owner).toLowerCase(), String(claim.timestampS), String(claim.epoch)].join('\n')
}

export function eip191Digest(text) {
  const data = utf8(text)
  const prefix = utf8('\x19Ethereum Signed Message:\n' + data.length)
  const all = new Uint8Array(prefix.length + data.length)
  all.set(prefix)
  all.set(data, prefix.length)
  return keccak256(all)
}

// --------------------------------------------------------------------------------------------
// the providers: where each one's API lives, and how YORIAI reads a reply (as election.py does)
// --------------------------------------------------------------------------------------------
const OPENAI_COMPAT = {
  openai: 'https://api.openai.com/v1/chat/completions',
  xai: 'https://api.x.ai/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
}
export const PROVIDER_URLS = { anthropic: 'https://api.anthropic.com/v1/messages', ...OPENAI_COMPAT, gemini: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent' }
const SECRET_HEADERS = ['x-api-key', 'authorization', 'x-goog-api-key', 'cookie', 'proxy-authorization']
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

// matchEndpoint(provider, url, endpoints) -> {ok, model}: model is set when the URL names it (Gemini)
export function matchEndpoint(provider, url, endpoints = null) {
  const tpl = (endpoints && endpoints[provider]) || PROVIDER_URLS[provider]
  if (!tpl || typeof url !== 'string') return { ok: false, model: null }
  if (!tpl.includes('{model}')) return { ok: url === tpl, model: null }
  const [a, b] = tpl.split('{model}')
  const m = new RegExp('^' + reEscape(a) + '([A-Za-z0-9._-]+)' + reEscape(b) + '$').exec(url)
  return m ? { ok: true, model: 'models/' + m[1] } : { ok: false, model: null }
}

export function readRequest(provider, url, body, endpoints = null) {
  // what was asked: the model requested, the system text and the user text
  if (provider === 'anthropic') {
    const m = (body.messages || [])[0] || {}
    return { model: body.model, system: body.system ?? null, user: typeof m.content === 'string' ? m.content : null }
  }
  if (provider === 'gemini') {
    const sys = (((body.systemInstruction || {}).parts || [])[0] || {}).text ?? null
    const usr = ((((body.contents || [])[0] || {}).parts || [])[0] || {}).text ?? null
    return { model: matchEndpoint('gemini', url, endpoints).model, system: sys, user: usr }
  }
  const msgs = body.messages || []
  const sys = msgs.find((x) => x.role === 'system')
  const usr = msgs.find((x) => x.role === 'user')
  return { model: body.model, system: sys ? sys.content : null, user: usr ? usr.content : null }
}

export function readReply(provider, js) {
  // the reply text and the model the provider says answered, read the way election.py reads them
  if (provider === 'anthropic') {
    const text = (js.content || []).filter((c) => c && c.type === 'text').map((c) => c.text || '').join('')
    return { text, model: js.model ?? null, id: js.id ?? null }
  }
  if (provider === 'gemini') {
    const parts = []
    for (const c of (js.candidates || []).slice(0, 1)) {
      for (const p of ((c || {}).content || {}).parts || []) if (!p.thought) parts.push(p.text || '')
    }
    return { text: parts.join(''), model: js.modelVersion ?? null, id: js.responseId ?? null }
  }
  let text = ''
  try { text = js.choices[0].message.content || '' } catch { text = '' }
  return { text, model: js.model ?? null, id: js.id ?? null }
}

// --------------------------------------------------------------------------------------------
// the check
// --------------------------------------------------------------------------------------------
const isStr = (x) => typeof x === 'string'
const isUint = (x) => Number.isSafeInteger(x) && x >= 0

// checkWitness(w, {attestors, expect, endpoints, enclaves}) -> {checks: [[name, ok, why]], reply, request}
//   attestors: list of pinned attestor addresses (lower case hex)
//   enclaves: enclave entries of witness/attestors.json, each with its root as PEM text in root_pem (section 13)
//   expect:    optional {provider, model, system, user, text, reported_model}
//   endpoints: optional test override, {provider: url}; never used for real records
// the Bitcoin block a record says the attestor signed it after (WITNESS.md, section 11):
// undefined when the context names none, null when it names one in the wrong shape, else {height, hash}
export function afterBlockOf(w) {
  let ctx
  try { ctx = JSON.parse(w.claim.context) } catch { return undefined }
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx) || !Object.prototype.hasOwnProperty.call(ctx, 'yoriai')) return undefined
  const y = ctx.yoriai
  const ab = y && typeof y === 'object' && !Array.isArray(y) ? y.after_block : null
  if (!ab || typeof ab !== 'object' || Array.isArray(ab) || !isUint(ab.height) || !isStr(ab.hash) || !/^[0-9a-f]{64}$/.test(ab.hash)) return null
  return { height: ab.height, hash: ab.hash }
}

// Check 3 (attestor signature) and, when the record carries an attestation, the enclave attestation of
// section 13: the address the signature recovers to, which holds when it is pinned in attestors or when
// the attestation places that key in one of the enclaves.
function attestedSigner(w, c, id, attestors, enclaves, add) {
  let signer = null
  try { signer = recoverAddress(eip191Digest(claimSignData({ ...c, identifier: id })), hexToBytes(w.signature)) } catch (e) { signer = null }
  const pinned = attestors.map((a) => a.toLowerCase())
  const hasAtt = Object.prototype.hasOwnProperty.call(w, 'attestation')
  const enc = hasAtt ? checkRecordAttestation(w.attestation, signer, enclaves) : null
  const attested = !!(enc && enc.ok)
  let why
  if (!signer) why = 'signature does not recover'
  else if (pinned.includes(signer)) why = 'signed by attestor ' + signer
  else if (attested) why = 'signed by ' + signer + ', a key the attestation places in a listed enclave'
  else why = 'signed by ' + signer + ', which is not a pinned attestor' + (hasAtt ? ' and is not attested' : '')
  add('attestor signature', !!signer && (pinned.includes(signer) || attested), why)
  if (hasAtt) add('enclave attestation', attested, enc.why)
  return signer
}

// The body the attestor extracted with the pattern of section 2, as the signed context holds it, or null.
function extractedBody(c) {
  try {
    const b = JSON.parse(c.context).extractedParameters.body
    return typeof b === 'string' ? b : null
  } catch { return null }
}

export function checkWitness(w, { attestors = [], expect = null, endpoints = null, time = true, enclaves = [] } = {}) {
  const checks = []
  const add = (name, ok, why) => { checks.push([name, !!ok, why]); return !!ok }
  const out = { checks, reply: null, request: null, signer: null, afterBlock: undefined }

  const c = w && w.claim
  const okFormat = w && w.witness === WITNESS_VERSION && isStr(w.provider) && c && isStr(c.provider) &&
    isStr(c.parameters) && isStr(c.owner) && isUint(c.timestampS) && isStr(c.context) && isStr(c.identifier) &&
    isUint(c.epoch) && isStr(w.signature)
  if (!add('format', okFormat, okFormat ? WITNESS_VERSION : 'not a ' + WITNESS_VERSION + ' record')) return out

  let id = null
  try { id = claimIdentifier(c) } catch (e) { id = null }
  if (!add('identifier', id === c.identifier.toLowerCase(), id === c.identifier.toLowerCase() ? 'hash of provider, parameters and context' : 'claim identifier differs from the hash of its contents')) return out

  out.signer = attestedSigner(w, c, id, attestors, enclaves, add)

  let params = null
  try { params = JSON.parse(c.parameters) } catch { params = null }
  if (!add('parameters', params && isStr(params.url) && isStr(params.method), params ? 'request parameters read' : 'parameters are not JSON')) return out

  const prov = w.provider
  const url = params.url
  const okEndpoint = matchEndpoint(prov, url, endpoints).ok
  add('endpoint', c.provider === 'http' && okEndpoint && params.method === 'POST', okEndpoint ? 'POST ' + url : url + ' is not the ' + prov + ' API')

  const pubHeaders = Object.keys(params.headers || {}).map((h) => h.toLowerCase())
  const leaked = pubHeaders.filter((h) => SECRET_HEADERS.includes(h))
  add('no key in claim', leaked.length === 0, leaked.length ? 'public headers include ' + leaked.join(', ') : 'the API key stayed hidden from the attestor')

  // the attestor lets hidden bytes stand only where the signed body has a {{slot}}; with none, it read the body whole
  const wholeReq = typeof params.body === 'string' && !params.body.includes('{{') && Object.keys(params.paramValues || {}).length === 0
  add('whole request', wholeReq, wholeReq ? 'the attestor read the whole request but the key' : 'part of the signed request was hidden from the attestor')

  const rm = params.responseMatches || []
  const pattern = rm.length === 1 && rm[0].type === 'regex' && rm[0].value === BODY_REGEX && !rm[0].invert &&
    (params.responseRedactions || []).length === 0
  const signedBody = extractedBody(c)
  const whole = pattern && signedBody !== null && signedBody.length > 0
  add('whole body', whole, whole ? 'the attestor saw and signed the whole response body'
    : pattern ? 'the attestor signed no body: the body it extracted is empty or missing' : 'the claim covers only part of the response')

  let ctx = null
  try { ctx = JSON.parse(c.context) } catch { ctx = null }
  const bodyText = ctx && ctx.extractedParameters && ctx.extractedParameters.body
  let reply = null
  let req = null
  try {
    reply = readReply(prov, JSON.parse(bodyText))
    req = readRequest(prov, url, JSON.parse(params.body), endpoints)
  } catch { reply = null }
  out.reply = reply
  out.request = req
  if (!add('reply read', reply && isStr(reply.model) && reply.model.length > 0, reply ? 'model ' + reply.model + ', ' + reply.text.length + ' characters' : 'the signed body is not a reply in the ' + prov + ' shape')) return out

  if (expect) {
    const fields = ['provider', 'model', 'system', 'user']
    const got = { provider: prov, model: req.model, system: req.system, user: req.user }
    const bad = fields.filter((f) => f in expect && expect[f] !== got[f])
    add('request matches', bad.length === 0, bad.length ? 'differs in ' + bad.join(', ') : 'the signed request is the one in the record')
    const badR = []
    if ('text' in expect && expect.text !== reply.text) badR.push('text')
    if ('reported_model' in expect && expect.reported_model !== reply.model) badR.push('reported model')
    add('reply matches', badR.length === 0, badR.length ? 'differs in ' + badR.join(', ') : 'the reply in the record is the signed one')
  }
  if (time) {
    const ab = afterBlockOf(w)
    out.afterBlock = ab
    if (ab !== undefined) {
      add('after block', ab !== null, ab ? 'signed after Bitcoin block ' + ab.height + ' (' + ab.hash + ')' : 'the context names a Bitcoin block in the wrong shape')
    }
  }
  return out
}

// --------------------------------------------------------------------------------------------
// the service witnessed (WITNESS.md, section 12): what yoriai-ai.com itself answered, refusals included
// --------------------------------------------------------------------------------------------
export const SERVICE_PROVIDER = 'yoriai'
export const SERVICE_URL = 'https://yoriai-ai.com/mcp'
export const SERVICE_TOOLS = ['measure_effective_voters', 'measure_with_receipt']
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)

function jsonrpcCall(body) {
  if (!isObj(body) || body.jsonrpc !== '2.0' || body.method !== 'tools/call') return null
  const p = body.params
  if (!isObj(p) || !SERVICE_TOOLS.includes(p.name) || !isObj(p.arguments)) return null
  return { id: body.id === undefined ? null : body.id, tool: p.name, arguments: p.arguments }
}

function jsonrpcResult(js, rid) {
  if (!isObj(js) || js.jsonrpc !== '2.0' || !('id' in js) || js.id !== rid) return null
  const r = js.result
  if (!isObj(r) || !isObj(r.structuredContent)) return null
  if ('isError' in r && typeof r.isError !== 'boolean') return null
  const content = Array.isArray(r.content) ? r.content : []
  const text = content.filter((c) => isObj(c) && c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('')
  return { answer: r.structuredContent, isError: r.isError === true, text }
}

// Checks a record of a call to the measurement service itself (WITNESS.md, section 12): an attestor's signature over
// yoriai-ai.com's own TLS answer to a tools/call of measure_effective_voters or measure_with_receipt. measure is the
// function of js/measure.js; without it the answer is not computed again. Returns { checks: [[name, ok, why]], call,
// reply, finding, signer, afterBlock }, as python/yoriai_witness.py check_service_witness.
export function checkServiceWitness(w, { attestors = [], endpoint = null, measure = null, time = true, enclaves = [] } = {}) {
  const checks = []
  const add = (name, ok, why) => { checks.push([name, !!ok, why]); return !!ok }
  const out = { checks, call: null, reply: null, finding: null, signer: null, afterBlock: undefined }
  const c = w && w.claim
  const okFormat = !!(w && w.witness === WITNESS_VERSION && w.provider === SERVICE_PROVIDER && c && isStr(c.provider) &&
    isStr(c.parameters) && isStr(c.owner) && isUint(c.timestampS) && isStr(c.context) && isStr(c.identifier) &&
    isUint(c.epoch) && isStr(w.signature))
  if (!add('format', okFormat, okFormat ? WITNESS_VERSION + ' record of the service' : 'not a ' + WITNESS_VERSION + ' record of the service')) return out
  let id = null
  try { id = claimIdentifier(c) } catch (e) { id = null }
  if (!add('identifier', id === c.identifier.toLowerCase(), id === c.identifier.toLowerCase() ? 'hash of provider, parameters and context' : 'claim identifier differs from the hash of its contents')) return out
  out.signer = attestedSigner(w, c, id, attestors, enclaves, add)
  let params = null
  try { params = JSON.parse(c.parameters) } catch { params = null }
  if (!add('parameters', isObj(params) && isStr(params.url) && isStr(params.method), isObj(params) ? 'request parameters read' : 'parameters are not JSON')) return out
  const url = params.url, want = endpoint || SERVICE_URL
  add('endpoint', c.provider === 'http' && url === want && params.method === 'POST', url === want ? 'POST ' + url : url + ' is not ' + want)
  const leaked = Object.keys(params.headers || {}).map((h) => h.toLowerCase()).filter((h) => SECRET_HEADERS.includes(h))
  add('no key in claim', leaked.length === 0, leaked.length ? 'public headers include ' + leaked.join(', ') : 'no key or cookie in the public headers')
  const wholeReq = typeof params.body === 'string' && !params.body.includes('{{') && Object.keys(params.paramValues || {}).length === 0
  add('whole request', wholeReq, wholeReq ? 'the attestor read the whole request' : 'part of the signed request was hidden from the attestor')
  const rm = params.responseMatches || []
  const pattern = rm.length === 1 && rm[0].type === 'regex' && rm[0].value === BODY_REGEX && !rm[0].invert && (params.responseRedactions || []).length === 0
  const signedBody = extractedBody(c)
  const whole = pattern && signedBody !== null && signedBody.length > 0
  add('whole body', whole, whole ? 'the attestor saw and signed the whole response body'
    : pattern ? 'the attestor signed no body: the body it extracted is empty or missing' : 'the claim covers only part of the response')
  let call = null, reply = null
  try {
    call = jsonrpcCall(JSON.parse(params.body))
    reply = call ? jsonrpcResult(JSON.parse(JSON.parse(c.context).extractedParameters.body), call.id) : null
  } catch { call = null; reply = null }
  out.call = call
  out.reply = reply
  const okRead = call !== null && reply !== null
  if (!add('service reply read', okRead, okRead ? call.tool + ', ' + (reply.isError ? 'a refusal' : 'an answer')
    : 'the signed request and body are not a tools/call of ' + SERVICE_TOOLS.join(' or ') + ' and its reply')) return out
  if (typeof measure === 'function') {
    const args = Object.fromEntries(Object.entries(call.arguments).filter(([k]) => k !== 'receipt' && k !== 'publish'))
    let again = null
    try { again = measure(args) } catch { again = null }
    const specRefuses = isObj(again) && 'error' in again
    if (reply.isError) {
      out.finding = specRefuses ? 'refused as the specification refuses' : 'refused, where the specification answers'
      add('refusal read', true, out.finding + ': ' + String(reply.answer.error || reply.text || '').slice(0, 200))
    } else {
      const strip = (a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'tool' && k !== 'receipt' && k !== 'witness'))
      let same = false
      try { same = isObj(again) && !specRefuses && jcs(strip(again)) === jcs(strip(reply.answer)) } catch { same = false }
      out.finding = same ? 'answered as the specification answers' : 'answered, NOT as the specification answers'
      add('answer recomputed', same, out.finding)
    }
  }
  if (time) {
    const ab = afterBlockOf(w)
    out.afterBlock = ab
    if (ab !== undefined) add('after block', ab !== null, ab ? 'signed after Bitcoin block ' + ab.height + ' (' + ab.hash + ')' : 'the context names a Bitcoin block in the wrong shape')
  }
  return out
}

// --------------------------------------------------------------------------------------------
// witnessed votes: what the measurement service reports for votes sent with witness records
// --------------------------------------------------------------------------------------------
export const WITNESS_LIMITS = { records: 360, perVoter: 120, recordBytes: 65536 }

// order of strings by Unicode code points (as Python sorts them, and as the log's canonical bytes sort names)
export function cpCmp(a, b) {
  const A = Array.from(a)
  const B = Array.from(b)
  for (let i = 0; i < Math.min(A.length, B.length); i++) {
    const x = A[i].codePointAt(0)
    const y = B[i].codePointAt(0)
    if (x !== y) return x < y ? -1 : 1
  }
  return A.length - B.length
}

// the votes a reply gives: the "votes" object of the JSON between its first "{" and its last "}"
export function votesInReply(text) {
  if (typeof text !== 'string') return {}
  const s = text.trim()
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) return {}
  let obj
  try { obj = JSON.parse(s.slice(a, b + 1)) } catch { return {} }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !obj.votes || typeof obj.votes !== 'object' || Array.isArray(obj.votes)) return {}
  const out = {}
  for (const [q, v] of Object.entries(obj.votes)) if (typeof v === 'string') out[q] = v
  return out
}

// Labels are compared trimmed and lower-cased; trimming removes the characters of yoriai-measure-v2 section 1,
// every character that Python's str.strip() or JavaScript's String.prototype.trim() removes.
const TRIM_RE = /^[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$/g
const label = (s) => s.replace(TRIM_RE, '').toLowerCase()
const sameLabel = (a, b) => typeof a === 'string' && typeof b === 'string' && label(a) === label(b)

// witnessReport(witnesses, votes, attestors): for each voter that sent records, every record checked (section 3),
// and the voter's votes compared with the votes in the replies its holding records signed. A voter is witnessed
// when every record it sent holds and every question it voted on has the same label in a signed reply.
// endpoints is for tests only, as in checkWitness.
export function witnessReport(witnesses, votes, attestors, endpoints = null, enclaves = []) {
  const voters = {}
  let witnessed = 0
  for (const voter of Object.keys(witnesses).sort(cpCmp)) {
    const records = []
    const signed = {}
    for (const w of Array.isArray(witnesses[voter]) ? witnesses[voter] : []) {
      const res = checkWitness(w, { attestors, endpoints, time: false, enclaves })
      const failed = res.checks.filter((c) => !c[1]).map((c) => c[0])
      const held = failed.length === 0
      records.push({
        provider: w && typeof w.provider === 'string' ? w.provider : null, held, failed, signer: res.signer,
        model_requested: (res.request && typeof res.request.model === 'string') ? res.request.model : null,
        model_reported: (res.reply && typeof res.reply.model === 'string') ? res.reply.model : null,
        reply_id: (res.reply && typeof res.reply.id === 'string') ? res.reply.id : null,
      })
      if (held) for (const [q, v] of Object.entries(votesInReply(res.reply.text))) if (!(q in signed)) signed[q] = v
    }
    const mine = votes && typeof votes[voter] === 'object' && votes[voter] ? votes[voter] : {}
    const qs = Object.keys(mine).sort(cpCmp)
    const differ = []
    const missing = []
    let matched = 0
    for (const q of qs) {
      if (!(q in signed)) missing.push(q)
      else if (sameLabel(signed[q], mine[q])) matched += 1
      else differ.push(q)
    }
    const ok = records.length > 0 && records.every((r) => r.held) && qs.length > 0 && matched === qs.length
    if (ok) witnessed += 1
    voters[voter] = { records, questions: qs.length, matched, differ, missing, witnessed: ok }
  }
  return { method: WITNESS_VERSION, witnessed_voters: witnessed, voters_with_records: Object.keys(voters).length, voters }
}
