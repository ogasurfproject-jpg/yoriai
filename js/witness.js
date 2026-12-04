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

export const WITNESS_VERSION = 'yoriai-witness-v1'
export const BODY_REGEX = '\\r\\n\\r\\n(?<body>.*)$'

// --------------------------------------------------------------------------------------------
// Keccak-256 (the original Keccak padding, as Ethereum uses; not SHA3-256)
// --------------------------------------------------------------------------------------------
const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
]
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14]
const M64 = (1n << 64n) - 1n
const rotl = (x, n) => (n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & M64)

function keccakF(s) {
  const c = new Array(5)
  const b = new Array(25)
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) c[x] = s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1)
      for (let y = 0; y < 25; y += 5) s[y + x] ^= d
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const i = x + 5 * y
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(s[i], ROT[i])
      }
    }
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x++) s[y + x] = b[y + x] ^ (~b[y + ((x + 1) % 5)] & M64 & b[y + ((x + 2) % 5)])
    }
    s[0] ^= RC[round]
  }
}

export function keccak256(bytes) {
  const rate = 136
  const len = bytes.length
  const padded = new Uint8Array((Math.floor(len / rate) + 1) * rate)
  padded.set(bytes)
  padded[len] ^= 0x01
  padded[padded.length - 1] ^= 0x80
  const s = new Array(25).fill(0n)
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let w = 0n
      for (let j = 7; j >= 0; j--) w = (w << 8n) | BigInt(padded[off + i * 8 + j])
      s[i] ^= w
    }
    keccakF(s)
  }
  const out = new Uint8Array(32)
  for (let i = 0; i < 4; i++) {
    let w = s[i]
    for (let j = 0; j < 8; j++) { out[i * 8 + j] = Number(w & 0xffn); w >>= 8n }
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

// checkWitness(w, {attestors, expect, endpoints}) -> {checks: [[name, ok, why]], reply, request}
//   attestors: list of pinned attestor addresses (lower case hex)
//   expect:    optional {provider, model, system, user, text, reported_model}
//   endpoints: optional test override, {provider: url}; never used for real records
export function checkWitness(w, { attestors = [], expect = null, endpoints = null } = {}) {
  const checks = []
  const add = (name, ok, why) => { checks.push([name, !!ok, why]); return !!ok }
  const out = { checks, reply: null, request: null, signer: null }

  const c = w && w.claim
  const okFormat = w && w.witness === WITNESS_VERSION && isStr(w.provider) && c && isStr(c.provider) &&
    isStr(c.parameters) && isStr(c.owner) && isUint(c.timestampS) && isStr(c.context) && isStr(c.identifier) &&
    isUint(c.epoch) && isStr(w.signature)
  if (!add('format', okFormat, okFormat ? WITNESS_VERSION : 'not a ' + WITNESS_VERSION + ' record')) return out

  let id = null
  try { id = claimIdentifier(c) } catch (e) { id = null }
  if (!add('identifier', id === c.identifier.toLowerCase(), id === c.identifier.toLowerCase() ? 'hash of provider, parameters and context' : 'claim identifier differs from the hash of its contents')) return out

  let signer = null
  try { signer = recoverAddress(eip191Digest(claimSignData({ ...c, identifier: id })), hexToBytes(w.signature)) } catch (e) { signer = null }
  out.signer = signer
  const pinned = attestors.map((a) => a.toLowerCase())
  add('attestor signature', signer && pinned.includes(signer), signer ? (pinned.includes(signer) ? 'signed by attestor ' + signer : 'signed by ' + signer + ', which is not a pinned attestor') : 'signature does not recover')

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
  const whole = rm.length === 1 && rm[0].type === 'regex' && rm[0].value === BODY_REGEX && !rm[0].invert &&
    (params.responseRedactions || []).length === 0
  add('whole body', whole, whole ? 'the attestor saw and signed the whole response body' : 'the claim covers only part of the response')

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
  return out
}
