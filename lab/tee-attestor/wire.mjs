// YORIAI lab: read the attestation report out of the attestor's raw answer to a claim.
//
// The attestor answers with RPCMessages { repeated RPCMessage messages = 1 }. The answer to a claim
// is RPCMessage field 13 (claimTunnelResponse), whose field 4 holds the signatures:
// attestorAddress = 1, claimSignature = 2, resultSignature = 3, claimAttestation = 4.
// claimAttestation is an AttestationReport { string type = 1; bytes report = 2 }.
// The client library of attestor-core 5.2.0 does not keep field 4, so the frame is read here.

function varint (b, i) {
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

export function fields (b) {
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

function bytesOf (list, field) {
  return list.filter((f) => f.field === field && f.wire === 2).map((f) => f.value)
}

// Returns one entry for every claim answer in the frame (normally none or one).
export function claimAnswers (frame) {
  const found = []
  let top
  try {
    top = fields(Buffer.from(frame))
  } catch {
    return found
  }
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
      found.push({
        attestorAddress: addr ? Buffer.from(addr).toString('utf8') : null,
        hasAttestation: Boolean(att),
        attestationType: type,
        report
      })
    }
  }
  return found
}
