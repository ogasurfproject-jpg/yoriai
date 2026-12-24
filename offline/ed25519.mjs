// SPDX-License-Identifier: Apache-2.0
// Ed25519 (RFC 8032) with BigInt only, for browsers whose WebCrypto has no Ed25519 or that hide WebCrypto from local
// files. Checking public signatures only; signing is used by the page's forgery demo with a key made for it.
import { sha512 } from './yoriai_tdx.js'

const P = (1n << 255n) - 19n
const L = (1n << 252n) + 27742317777372353535851937790883648493n
const mod = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r }
const pow = (b, e) => { let r = 1n; b = mod(b); while (e) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n } return r }
const inv = (a) => pow(a, P - 2n)
const D = mod(-121665n * inv(121666n))
const I = pow(2n, (P - 1n) / 4n)
const le = (b) => { let h = ''; for (let i = b.length - 1; i >= 0; i--) h += b[i].toString(16).padStart(2, '0'); return BigInt('0x' + (h || '0')) }
const bytes = (n) => { const o = new Uint8Array(32); for (let i = 0; i < 32; i++) { o[i] = Number(n & 255n); n >>= 8n } return o }
const cat = (...a) => { const o = new Uint8Array(a.reduce((t, x) => t + x.length, 0)); let k = 0; for (const x of a) { o.set(x, k); k += x.length } return o }

function add (p, q) {
  const a = mod((p[1] - p[0]) * (q[1] - q[0])); const b = mod((p[1] + p[0]) * (q[1] + q[0]))
  const c = 2n * p[3] * q[3] % P * D % P; const d = 2n * p[2] * q[2] % P
  const e = b - a; const f = d - c; const g = d + c; const h = b + a
  return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)]
}
function dbl (p) {
  const a = p[0] * p[0] % P; const b = p[1] * p[1] % P; const c = 2n * p[2] * p[2] % P
  const h = a + b; const e = h - mod((p[0] + p[1]) * (p[0] + p[1])); const g = a - b; const f = c + g
  return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)]
}
function table (p) { const t = [[0n, 1n, 1n, 0n], p]; for (let i = 2; i < 16; i++) t.push(add(t[i - 1], p)); return t }
function mul (n, t) {
  let r = [0n, 1n, 1n, 0n]
  for (let i = 252n; i >= 0n; i -= 4n) { r = dbl(dbl(dbl(dbl(r)))); const w = Number((n >> i) & 15n); if (w) r = add(r, t[w]) }
  return r
}
function decode (b) {
  if (b.length !== 32) return null
  const n = le(b); const y = n & ((1n << 255n) - 1n); const s = n >> 255n
  if (y >= P) return null
  const u = mod(y * y - 1n); const v = mod(D * y * y + 1n)
  let x = u * pow(v, 3n) % P * pow(u * pow(v, 7n), (P - 5n) / 8n) % P
  const c = v * x % P * x % P
  if (c !== u) { if (c !== mod(-u)) return null; x = x * I % P }
  if (x === 0n && s) return null
  if ((x & 1n) !== s) x = P - x
  return [x, y, 1n, x * y % P]
}
function encode (p) { const z = inv(p[2]); const x = p[0] * z % P; return bytes((p[1] * z % P) | ((x & 1n) << 255n)) }
const BASE = decode(bytes(4n * inv(5n) % P))
const TB = table(BASE)
const TA = new Map() // tables of the public keys seen, by their bytes

export function verify (pub, sig, msg) {
  if (sig.length !== 64 || pub.length !== 32) return false
  const s = le(sig.subarray(32)); if (s >= L) return false
  const id = pub.join()
  if (!TA.has(id)) { const a = decode(pub); TA.set(id, a && table([mod(-a[0]), a[1], a[2], mod(-a[3])])) }
  const ta = TA.get(id); if (!ta) return false
  const k = le(sha512(cat(sig.subarray(0, 32), pub, msg))) % L
  const r = encode(add(mul(s, TB), mul(k, ta)))
  for (let i = 0; i < 32; i++) if (r[i] !== sig[i]) return false
  return true
}
const clamp = (h) => { const a = h.slice(0, 32); a[0] &= 248; a[31] &= 127; a[31] |= 64; return le(a) }
export function publicKey (seed) { return encode(mul(clamp(sha512(seed)), TB)) }
export function sign (seed, msg) {
  const h = sha512(seed); const a = clamp(h); const pub = encode(mul(a, TB))
  const r = le(sha512(cat(h.subarray(32), msg))) % L; const R = encode(mul(r, TB))
  const k = le(sha512(cat(R, pub, msg))) % L
  return cat(R, bytes((r + k * a) % L))
}

// The two calls js/log.js makes of WebCrypto, with the same shapes, on the code above.
const u8 = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b))
export const fallback = {
  subtle: {
    importKey: async (format, raw) => { if (format !== 'raw') throw new Error('only public keys here'); return { pub: u8(raw).slice() } },
    verify: async (alg, key, sig, msg) => verify(key.pub, u8(sig), u8(msg))
  }
}
// true when this browser's own WebCrypto accepts RFC 8032's test 2 and refuses it with one bit changed
export async function nativeWorks (c) {
  try {
    const un = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16))
    const pub = un('3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c')
    const sig = un('92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00')
    const key = await c.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify'])
    const good = await c.subtle.verify({ name: 'Ed25519' }, key, sig, Uint8Array.of(0x72))
    return good && !(await c.subtle.verify({ name: 'Ed25519' }, key, sig, Uint8Array.of(0x73)))
  } catch { return false }
}
