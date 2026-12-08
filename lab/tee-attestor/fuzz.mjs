// YORIAI lab: tokens changed at random, for asking cs_token.mjs and cs_token.py the same questions.
//
// makeFuzzCases() starts from good tokens made with the lab's throwaway chain and changes them one way
// each: a character of the compact token, a bit inside one certificate of x5c (the token re-signed so
// only the certificate is wrong), a certificate cut short or with bytes after it, an odd JSON value for
// one claim, an odd header, or payload text that is not quite JSON. The randomness comes from SHA-256
// over a seed and a counter, so a seed and the same chain give the same cases again.

import { createHash, sign as rsaSign, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { checkClaimAttestation, ISSUER, RECLAIM_AUDIENCE } from './cs_token.mjs'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function makeFuzzCases ({ pki, count, seed, now, address, digest }) {
  let counter = 0
  const block = () => createHash('sha256').update(seed + ':' + (counter++)).digest()
  const rnd = (n) => block().readUInt32BE(0) % n
  const bytes = (k) => {
    const out = []
    while (out.length < k) out.push(...block())
    return Buffer.from(out.slice(0, k))
  }

  const pem = (f) => readFileSync(join(pki, f), 'utf8')
  const chain = ['leaf.pem', 'int.pem', 'root.pem'].map((f) => new X509Certificate(pem(f)).raw)
  const root = pem('root.pem')
  const s = Math.floor(now.getTime() / 1000)
  const claims = {
    iss: ISSUER,
    aud: RECLAIM_AUDIENCE,
    iat: s,
    nbf: s,
    exp: s + 3600,
    eat_nonce: ['attestor_public_key:' + address],
    hwmodel: 'GCP_AMD_SEV',
    swname: 'CONFIDENTIAL_SPACE',
    dbgstat: 'disabled-since-boot',
    submods: { container: { image_digest: digest }, confidential_space: { support_attributes: ['STABLE'] } }
  }
  const x5c = (certs) => certs.map((c) => c.toString('base64'))
  const mint = (header, payloadText) => {
    const h = Buffer.from(JSON.stringify(header)).toString('base64url')
    const p = Buffer.from(payloadText).toString('base64url')
    return h + '.' + p + '.' + rsaSign('sha256', Buffer.from(h + '.' + p), pem('leaf.key')).toString('base64url')
  }
  const goodHeader = { alg: 'RS256', x5c: x5c(chain) }

  const values = [null, true, false, 0, -1, 1e308, '1', [], {}, [null], ['STABLE'], '', 'x', s + 1e6, s - 1e6, 'GCP_AMD_SEV', 'CONFIDENTIAL_SPACE']
  const keys = ['iss', 'aud', 'iat', 'nbf', 'exp', 'eat_nonce', 'hwmodel', 'swname', 'dbgstat', 'submods']
  const headers = [
    { alg: 'RS256' },
    { alg: 'RS256', x5c: 'x' },
    { alg: 'RS256', x5c: [1] },
    { alg: 'RS512', x5c: x5c(chain) },
    { alg: 'RS256', x5c: x5c(chain).reverse() },
    { alg: 'RS256', x5c: x5c(chain.slice(0, 1)) },
    { alg: 'RS256', x5c: x5c(chain).map((b) => b.replace(/=+$/, '')) }
  ]
  const texts = ['{}', '[]', 'null', '1', '"s"', '{"exp": 1e400}', '{"exp": 12345678901234567890123}',
    '{"exp":' + (s + 10) + ',"exp":true}', '﻿{}', '{"a":"\\ud800"}', '{"iss": "' + ISSUER + '" }', ' {} ', '{"x": 1}garbage']

  const cases = []
  for (let i = 0; i < count; i++) {
    const kind = rnd(6)
    let token
    if (kind === 0) {
      const t = mint(goodHeader, JSON.stringify(claims))
      const j = rnd(t.length)
      token = t.slice(0, j) + ALPHABET[rnd(ALPHABET.length)] + t.slice(j + 1)
    } else if (kind === 1) {
      const k = rnd(3)
      const c = Buffer.from(chain[k])
      c[rnd(c.length)] ^= 1 << rnd(8)
      token = mint({ alg: 'RS256', x5c: x5c(chain.map((d, n) => (n === k ? c : d))) }, JSON.stringify(claims))
    } else if (kind === 2) {
      const k = rnd(3)
      const c = rnd(2) ? chain[k].subarray(0, rnd(chain[k].length)) : Buffer.concat([chain[k], bytes(1 + rnd(4))])
      token = mint({ alg: 'RS256', x5c: x5c(chain.map((d, n) => (n === k ? c : d))) }, JSON.stringify(claims))
    } else if (kind === 3) {
      const p = JSON.parse(JSON.stringify(claims))
      p[keys[rnd(keys.length)]] = values[rnd(values.length)]
      token = mint(goodHeader, JSON.stringify(p))
    } else if (kind === 4) {
      token = mint(headers[rnd(headers.length)], JSON.stringify(claims))
    } else {
      token = mint(goodHeader, texts[rnd(texts.length)])
    }
    const v = checkClaimAttestation({ report: token, attestorAddress: address, rootPem: root, imageDigests: [digest], now })
    cases.push({ name: 'fuzz ' + i + ' (kind ' + kind + ')', report_b64: Buffer.from(token).toString('base64'), attestor_address: address, js: { ok: v.ok, errors: v.errors } })
  }
  return { now_ms: now.getTime(), root_pem: root, image_digests: [digest], seed, cases }
}
