// SPDX-License-Identifier: Apache-2.0
// Packs files that share long runs of bytes: copies of 32 bytes or more from anywhere earlier are written as (length,
// distance), and what is left goes through gzip. unpack() is what the page runs; it needs no library.
import { gzipSync } from 'node:zlib'
const WIN = 32

export function pack (files) {
  const all = Buffer.concat(files.map((f) => f.bytes))
  const heads = new Int32Array(1 << 22).fill(-1)
  const mask = heads.length - 1
  const ops = []
  const lits = []
  const vint = (n) => { while (n > 127) { ops.push((n & 127) | 128); n = Math.floor(n / 128) } ops.push(n) }
  const at = (i) => (Math.imul(all.readUInt32LE(i), 0x9e3779b1) ^ Math.imul(all.readUInt32LE(i + 12), 0x85ebca6b) ^ Math.imul(all.readUInt32LE(i + 28), 0xc2b2ae35)) >>> 8 & mask
  let lit = 0; let i = 0; let indexed = 0
  const n = all.length
  while (i + WIN <= n) {
    const h = at(i)
    const j = heads[h]
    let len = 0
    if (j >= 0 && all.compare(all, j, j + WIN, i, i + WIN) === 0) {
      len = WIN
      while (i + len < n && all[j + len] === all[i + len]) len++
    }
    if (!len) { heads[h] = i; i++; continue }
    let back = 0
    while (i - back > lit && j - back > 0 && all[j - back - 1] === all[i - back - 1]) back++
    vint(i - back - lit); vint(len + back); vint(i - j)
    lits.push(all.subarray(lit, i - back))
    i += len; lit = i
    indexed++
  }
  lits.push(all.subarray(lit)); vint(n - lit); vint(0)
  const gz = (b) => gzipSync(b, { level: 9 }).toString('base64')
  return { files: files.map((f) => [f.name, f.bytes.length]), ops: gz(Buffer.from(ops)), lits: gz(Buffer.concat(lits)) }
}

// The same source runs here and in the page (the page carries its text).
export async function unpack (p) {
  const gunzip = async (s) => {
    const bin = atob(s); const b = new Uint8Array(bin.length)
    for (let i = 0; i < b.length; i++) b[i] = bin.charCodeAt(i)
    return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  }
  const [ops, lits] = [await gunzip(p.ops), await gunzip(p.lits)]
  const out = new Uint8Array(p.files.reduce((t, f) => t + f[1], 0))
  let o = 0; let l = 0; let w = 0
  const vint = () => { let n = 0; let m = 1; for (;;) { const c = ops[o++]; n += (c & 127) * m; if (c < 128) return n; m *= 128 } }
  while (o < ops.length) {
    const a = vint(); out.set(lits.subarray(l, l + a), w); l += a; w += a
    const len = vint(); if (!len) break
    const d = vint()
    if (d >= len) out.copyWithin(w, w - d, w - d + len); else for (let k = 0; k < len; k++) out[w + k] = out[w - d + k]
    w += len
  }
  const res = {}; let s = 0
  for (const [name, size] of p.files) { res[name] = out.slice(s, s + size); s += size }
  return res
}
