// SPDX-License-Identifier: Apache-2.0
// SHA-256 of bytes that arrive in pieces (FIPS 180-4). A browser's own crypto.subtle wants the whole file in memory at once,
// and the files here are larger than that allows. test.mjs compares it with Node.js's.
const K = new Int32Array(64)
{
  const cube = (n) => { let r = Math.cbrt(n); return ((r - Math.floor(r)) * 4294967296) | 0 }
  let i = 0
  for (let n = 2; i < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break } if (p) K[i++] = cube(n) }
}
const W = new Int32Array(64)

export class Sha256 {
  constructor () {
    this.h = Int32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19)
    this.rest = new Uint8Array(64); this.have = 0; this.length = 0
  }

  update (b) {
    this.length += b.length
    let p = 0
    if (this.have) {
      p = Math.min(64 - this.have, b.length)
      this.rest.set(b.subarray(0, p), this.have); this.have += p
      if (this.have < 64) return this
      this.blocks(this.rest, 0, 64); this.have = 0
    }
    const end = p + ((b.length - p) & ~63)
    this.blocks(b, p, end)
    this.rest.set(b.subarray(end)); this.have = b.length - end
    return this
  }

  blocks (b, p, end) {
    const H = this.h
    let h0 = H[0]; let h1 = H[1]; let h2 = H[2]; let h3 = H[3]; let h4 = H[4]; let h5 = H[5]; let h6 = H[6]; let h7 = H[7]
    for (; p < end; p += 64) {
      for (let i = 0, q = p; i < 16; i++, q += 4) W[i] = (b[q] << 24) | (b[q + 1] << 16) | (b[q + 2] << 8) | b[q + 3]
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15]; const y = W[i - 2]
        W[i] = (W[i - 16] + W[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0
      }
      let a = h0; let c = h1; let d = h2; let e = h3; let f = h4; let g = h5; let k = h6; let l = h7
      for (let i = 0; i < 64; i++) {
        const t = (l + (((f >>> 6) | (f << 26)) ^ ((f >>> 11) | (f << 21)) ^ ((f >>> 25) | (f << 7))) + ((f & g) ^ (~f & k)) + K[i] + W[i]) | 0
        const u = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & c) ^ (a & d) ^ (c & d))) | 0
        l = k; k = g; g = f; f = (e + t) | 0; e = d; d = c; c = a; a = (t + u) | 0
      }
      h0 = (h0 + a) | 0; h1 = (h1 + c) | 0; h2 = (h2 + d) | 0; h3 = (h3 + e) | 0; h4 = (h4 + f) | 0; h5 = (h5 + g) | 0; h6 = (h6 + k) | 0; h7 = (h7 + l) | 0
    }
    H[0] = h0; H[1] = h1; H[2] = h2; H[3] = h3; H[4] = h4; H[5] = h5; H[6] = h6; H[7] = h7
  }

  hex () { // ends it
    const n = this.length
    const pad = new Uint8Array(((this.have < 56 ? 56 : 120) - this.have) + 8)
    pad[0] = 0x80
    const v = new DataView(pad.buffer)
    v.setUint32(pad.length - 8, Math.floor(n / 536870912)); v.setUint32(pad.length - 4, (n * 8) >>> 0)
    this.update(pad)
    return [...this.h].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
  }
}
