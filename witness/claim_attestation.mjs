// YORIAI: the attestation an attestor in an enclave sends with its answer to a claim (WITNESS.md, section 13).
//
// The attestor answers with RPCMessages { repeated RPCMessage messages = 1 }. The answer to a claim is
// RPCMessage field 13 (claimTunnelResponse), whose field 4 holds the signatures: attestorAddress = 1,
// claimSignature = 2, resultSignature = 3, claimAttestation = 4. claimAttestation is an AttestationReport
// { string type = 1; bytes report = 2 }. The client of attestor-core 5.2.0 does not keep field 4, so the
// callers keep the attestor's frames (captureFrames, before the client is loaded) and read it from them.

function varint(b, i) {
  let x = 0n
  let shift = 0n
  for (;;) {
    if (i >= b.length) throw new Error('varint runs past the end')
    const c = b[i++]
    x |= BigInt(c & 0x7f) << shift
    if (c < 0x80) return [x, i]
    shift += 7n
    if (shift > 63n) throw new Error('varint too long')
  }
}

export function fields(b) {
  const out = []
  let i = 0
  while (i < b.length) {
    let key
    ;[key, i] = varint(b, i)
    const field = Number(key >> 3n)
    const wire = Number(key & 7n)
    if (field === 0) throw new Error('field 0')
    if (wire === 0) {
      let v
      ;[v, i] = varint(b, i)
      out.push({ field, wire, value: v })
    } else if (wire === 1) {
      if (i + 8 > b.length) throw new Error('fixed64 runs past the end')
      out.push({ field, wire, value: b.subarray(i, i + 8) }); i += 8
    } else if (wire === 5) {
      if (i + 4 > b.length) throw new Error('fixed32 runs past the end')
      out.push({ field, wire, value: b.subarray(i, i + 4) }); i += 4
    } else if (wire === 2) {
      let n
      ;[n, i] = varint(b, i)
      const len = Number(n)
      if (i + len > b.length) throw new Error('length runs past the end')
      out.push({ field, wire, value: b.subarray(i, i + len) }); i += len
    } else {
      throw new Error('wire type ' + wire)
    }
  }
  return out
}

const bytesOf = (list, field) => list.filter((f) => f.field === field && f.wire === 2).map((f) => f.value)

// One entry for every claim answer in a frame (normally none or one).
export function claimAnswers(frame) {
  const found = []
  let top
  try { top = fields(Buffer.from(frame)) } catch { return found }
  for (const msg of bytesOf(top, 1)) {
    let m
    try { m = fields(msg) } catch { continue }
    for (const ans of bytesOf(m, 13)) {
      let a
      try { a = fields(ans) } catch { continue }
      const sig = bytesOf(a, 4)[0]
      let s = []
      if (sig) { try { s = fields(sig) } catch { s = [] } }
      const addr = bytesOf(s, 1)[0]
      const att = bytesOf(s, 4)[0]
      let type = null
      let report = null
      if (att) {
        let r = []
        try { r = fields(att) } catch { r = [] }
        const t = bytesOf(r, 1)[0]
        const rep = bytesOf(r, 2)[0]
        type = t ? Buffer.from(t).toString('utf8') : null
        report = rep ? Buffer.from(rep) : null
      }
      found.push({ attestorAddress: addr ? Buffer.from(addr).toString('utf8') : null, hasAttestation: Boolean(att), attestationType: type, report })
    }
  }
  return found
}

// Keeps every frame the attestor sends, from WebSockets opened after the call. Call it before loading the
// attestor-core client, which opens its WebSocket through globalThis.WebSocket.
export function captureFrames() {
  const Native = globalThis.WebSocket
  if (!Native) return { frames: [], clear() {}, ok: false }
  if (Native.yoriaiFrames) return { frames: Native.yoriaiFrames, clear() { Native.yoriaiFrames.length = 0 }, ok: true }
  const frames = []
  class Keeping extends Native {
    constructor(...a) {
      super(...a)
      this.addEventListener('message', (ev) => {
        const d = ev.data
        if (d instanceof ArrayBuffer) frames.push(Buffer.from(new Uint8Array(d)))
        else if (ArrayBuffer.isView(d)) frames.push(Buffer.from(d.buffer, d.byteOffset, d.byteLength))
        else if (d && typeof d.arrayBuffer === 'function') d.arrayBuffer().then((ab) => frames.push(Buffer.from(new Uint8Array(ab))))
      })
    }
  }
  Keeping.yoriaiFrames = frames
  globalThis.WebSocket = Keeping
  return { frames, clear() { frames.length = 0 }, ok: true }
}

// The attestation sent with the claim answer signed by `signer` (lower case), as a record keeps it
// ({type, report}), or null when the attestor sent none.
export function attestationFor(frames, signer) {
  for (const f of frames) {
    for (const a of claimAnswers(f)) {
      if (!a.hasAttestation || !a.attestorAddress || a.attestorAddress.toLowerCase() !== signer) continue
      if (!a.attestationType || !a.report) continue
      const report = a.report.toString('latin1')
      if (!/^[\x21-\x7e]+$/.test(report)) continue // a token is printable ASCII
      return { type: a.attestationType, report }
    }
  }
  return null
}

// Intel Trust Authority's token about the same boot (section 13), with the certificates Intel serves for the
// key that signed it: {report, x5c}, for record.attestation.ita. The fork's attestor serves its tokens at
// https://<host>/tee/attestations ({gcp, ita}); Intel serves its keys' chains at the certs URL of its region,
// the token's kid naming the key. Null when the attestor has no Intel token, when the token names another
// signer (another boot), or when anything does not come through: the record is then made without it.
const ITA_CERTS = ['https://portal.trustauthority.intel.com/certs', 'https://portal.eu.trustauthority.intel.com/certs']
const part = (token, i) => JSON.parse(Buffer.from(token.split('.')[i], 'base64url').toString('utf8'))
export async function itaFor (attestorUrl, signer, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  try {
    const u = new URL(attestorUrl)
    if (u.protocol !== 'wss:') return null
    const got = await fetchImpl('https://' + u.host + '/tee/attestations', { signal: AbortSignal.timeout(timeoutMs) })
    if (got.status !== 200) return null
    const tokens = await got.json()
    if (!tokens || typeof tokens.ita !== 'string' || tokens.ita.split('.').length !== 3) return null
    const header = part(tokens.ita, 0)
    const payload = part(tokens.ita, 1)
    const want = 'attestor_public_key:' + String(signer).toLowerCase()
    const nonces = Array.isArray(payload.eat_nonce) ? payload.eat_nonce : [payload.eat_nonce]
    if (!nonces.some((n) => typeof n === 'string' && n.toLowerCase() === want)) return null
    const certs = await fetchImpl(ITA_CERTS.includes(header.jku) ? header.jku : ITA_CERTS[0], { signal: AbortSignal.timeout(timeoutMs) })
    if (certs.status !== 200) return null
    const key = ((await certs.json()).keys || []).find((k) => k && k.kid === header.kid)
    if (!key || !Array.isArray(key.x5c) || !key.x5c.every((c) => typeof c === 'string')) return null
    return { report: tokens.ita, x5c: key.x5c }
  } catch {
    return null
  }
}
