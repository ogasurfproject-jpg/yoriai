// SPDX-License-Identifier: Apache-2.0
// The server's part: it hands out the recorded numbers and counts what is reported. It calculates nothing and decides nothing.
// A report is a number of a piece. No address, no browser and no time of a visitor is stored.
import { DurableObject } from 'cloudflare:workers'
import A from './public/answer.json'

const JSONH = { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' }, PARTS = new Map(A.numbers.parts.map((p) => [p.name, p]))
const FIXED = { 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' }

export class Tally extends DurableObject {
  constructor (ctx, env) { super(ctx, env); this.recent = new Map(); ctx.blockConcurrencyWhile(async () => { const c = await ctx.storage.get('counts'); this.counts = c ? new Uint16Array(c) : new Uint16Array(A.pieces); this.odd = new Map(await ctx.storage.get('odd') ?? []) }) }
  add (ids, odd, who) {
    const now = Date.now(); if (now - (this.since ?? 0) > 60000) { this.since = now; this.recent.clear() }       // in memory only, for a minute
    const n = (this.recent.get(who) ?? 0) + ids.length + odd.length; if (n > 600) return false; this.recent.set(who, n)
    for (const i of ids) { if (this.counts[i] < 65535) this.counts[i]++; if (this.odd.has(i)) { const o = this.odd.get(i); o[1]++; if (o[1] > 2 * o[0] + 1) this.odd.delete(i) } }
    for (const i of odd) { const o = this.odd.get(i) ?? [0, 0]; o[0]++; this.odd.set(i, o); if (this.odd.size > 200) this.odd.delete(this.odd.keys().next().value) }
    if (!this.soon) { this.soon = true; this.ctx.storage.setAlarm(now + 3000) }
    return true
  }
  async alarm () { this.soon = false; await this.ctx.storage.put({ counts: this.counts.buffer.slice(0), odd: [...this.odd] }) }
  map () { let s = ''; for (const c of this.counts) s += String.fromCharCode(Math.min(255, c)); return { counts: btoa(s), odd: [...this.odd.keys()] } }
}
const tally = (env) => env.TALLY.get(env.TALLY.idFromName(A.leaves_sha256))
const list = (x) => (Array.isArray(x) && x.length <= 64 && x.every((i) => Number.isInteger(i) && i >= 0 && i < A.pieces) ? [...new Set(x)] : null)

export default {
  async fetch (req, env, ctx) {
    const u = new URL(req.url), v = /^\/v\/(n\d+)\/(\d+)-(\d+)$/.exec(u.pathname)
    if (v && req.method === 'GET') {
      const p = PARTS.get(v[1]), at = Number(v[2]), len = Number(v[3]); if (!p || !len || len > 1 << 22 || at + len > p.bytes) return new Response('no such numbers', { status: 404 })
      const key = new Request(u.origin + u.pathname), hit = await caches.default.match(key); if (hit) return hit
      const o = await env.NUMBERS.get(`${A.leaves_sha256.slice(0, 16)}/${p.name}`, { range: { offset: at, length: len } }); if (!o) return new Response('no such numbers', { status: 404 })
      const r = new Response(await o.arrayBuffer(), { headers: FIXED }); ctx.waitUntil(caches.default.put(key, r.clone())); return r
    }
    if (u.pathname === '/map' && req.method === 'GET') {
      const key = new Request(u.origin + '/map'), hit = await caches.default.match(key); if (hit) return hit
      const r = new Response(JSON.stringify(await tally(env).map()), { headers: { ...JSONH, 'cache-control': 'public, max-age=5' } }); ctx.waitUntil(caches.default.put(key, r.clone())); return r
    }
    if (u.pathname === '/done' && req.method === 'POST') {
      if (req.headers.get('origin') !== u.origin || Number(req.headers.get('content-length') ?? 1e9) > 2000) return new Response('{}', { status: 403, headers: JSONH })
      let m; try { m = await req.json() } catch { m = {} }
      const ids = list(m.ids ?? []), odd = list(m.odd ?? []); if (!ids || !odd || !(ids.length + odd.length)) return new Response('{}', { status: 400, headers: JSONH })
      return new Response('{}', { status: await tally(env).add(ids, odd, req.headers.get('cf-connecting-ip') ?? '') ? 200 : 429, headers: JSONH })
    }
    return new Response('not here', { status: 404 })
  }
}
