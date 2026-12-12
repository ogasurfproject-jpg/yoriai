// YORIAI: the witness/attestors.json entry for an attestor that runs in Google Confidential Space
// (WITNESS.md, section 13), made from one witness record that carries the attestor's token, and checked
// against that record with the same checker check_witness uses.
//
//   node witness/enclave_entry.mjs --record <record.json> --digest sha256:<64 hex> \
//        --source <fork commit, 40 hex> --url wss://<host>/ws --operator "<who runs it>" \
//        [--root witness/confidential_space_root.crt] [--ita-root witness/intel_trust_authority_root.crt]
//        [--added YYYY-MM-DD]
//
// It writes nothing and needs no npm packages. It prints the token's facts and the entry, and ends with
// ENCLAVE_ENTRY_OK only when:
//   - the record carries an attestation {type: "gcp", report} and a signer;
//   - the token holds against the root at the time Google issued it (iat): chain, signature, times, issuer;
//   - its image digest is the one given (the digest the fork's CI rebuilt bit for bit at --source), its
//     hardware is confidential, debugging was off since boot, the image is the STABLE production one, its
//     audience is Reclaim's, and its nonce names the record's signer;
//   - with --ita-root, the record also carries Intel Trust Authority's token about the same boot ("ita": the
//     token and the certificates Intel serves for its key), and that token holds against Intel's root at the
//     time Intel issued it, with the same claims; the entry then names Intel's root and the issuer the token
//     gives, so every record it admits must carry Intel's token too;
//   - the entry, once made, admits the record's attestation.
// A record whose attestor booted with Intel Trust Authority as its one verifier carries {type: "ita", report,
// x5c} instead (the launcher makes one verifier client per boot, so that boot has no token from Google). For it
// the entry is of the kind gcp-confidential-space-ita: its root is Intel's (--root, by default
// witness/intel_trust_authority_root.crt), it names the issuer Intel's token gives, and the same claims are held,
// the hardware being the one Intel's token names (INTEL_TDX for the machine Google's tokens call GCP_INTEL_TDX).
// The entry names only the hardware the token names. A record of the same image on other hardware fails
// until that hardware is added to the entry by hand, so the list says what every admitted record ran on.
// Add the printed object to "enclaves" in witness/attestors.json; the root files must sit next to that file.

import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// In the repository the checker is js/enclave.js; on an operator's computer it may sit next to this file
// (as witness.js does for yoriai_witness.mjs).
const HERE = dirname(fileURLToPath(import.meta.url))
const {
  checkIta, checkRecordAttestation, checkToken, ENCLAVE_KIND, HARDWARE, ITA_ENCLAVE_KIND, ITA_HARDWARE, RECLAIM_AUDIENCE, rootSha256, summary, tokenTime,
  verifyItaToken, verifyToken
} = await import(existsSync(join(HERE, 'enclave.js')) ? join(HERE, 'enclave.js') : join(HERE, '..', 'js', 'enclave.js'))

function fail (msg) {
  console.error('ENCLAVE_ENTRY_REFUSED: ' + msg)
  process.exit(1)
}

function args (argv) {
  const known = new Set(['--record', '--digest', '--source', '--url', '--operator', '--root', '--ita-root', '--added'])
  const out = {}
  for (let i = 0; i < argv.length; i += 2) {
    if (!known.has(argv[i]) || i + 1 >= argv.length) fail('usage: see the head of witness/enclave_entry.mjs (at ' + JSON.stringify(argv[i]) + ')')
    out[argv[i].slice(2)] = argv[i + 1]
  }
  return out
}

function tokyoDate () {
  const d = new Date(Date.now() + 9 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}

const opt = args(process.argv.slice(2))
for (const k of ['record', 'digest', 'source', 'url', 'operator']) if (!opt[k]) fail('--' + k + ' is required')
if (!/^sha256:[0-9a-f]{64}$/.test(opt.digest)) fail('--digest must be sha256: and 64 lowercase hex digits')
if (!/^[0-9a-f]{40}$/.test(opt.source)) fail('--source must be a full commit, 40 lowercase hex digits')
if (!/^wss:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?\/ws$/.test(opt.url)) fail('--url must be wss://<host>/ws')
if (!opt.operator.trim()) fail('--operator is empty')
const added = opt.added || tokyoDate()
if (!/^\d{4}-\d{2}-\d{2}$/.test(added)) fail('--added must be YYYY-MM-DD')

let doc
try {
  doc = JSON.parse(readFileSync(opt.record, 'utf8'))
} catch (e) {
  fail('cannot read the record: ' + e.message)
}
const record = doc && typeof doc === 'object' && doc.witness ? doc : (doc && doc.record) || null
if (!record || typeof record !== 'object') fail('the file holds no witness record')
const att = record.attestation
if (typeof record.signer !== 'string' || !/^0x[0-9a-f]{40}$/.test(record.signer)) fail('the record names no signer')
const iso = (t) => (typeof t === 'number' ? new Date(t * 1000).toISOString() : String(t))
const show = (who, s) => {
  console.log('token, as ' + who + ' issued it:')
  console.log('  iat           ' + iso(s.iat) + ' (' + s.iat + ')')
  console.log('  exp           ' + iso(s.exp))
  console.log('  iss           ' + s.iss)
  console.log('  aud           ' + JSON.stringify(s.aud))
  console.log('  hwmodel       ' + s.hwmodel)
  console.log('  swname        ' + s.swname)
  console.log('  dbgstat       ' + s.dbgstat)
  console.log('  support       ' + JSON.stringify(s.support_attributes))
  console.log('  image_digest  ' + s.image_digest)
  console.log('  eat_nonce     ' + JSON.stringify(s.eat_nonce))
}

if (att && att.type === 'ita') {
  if (opt['ita-root']) fail('--ita-root is for a record that carries both tokens; for Intel\'s token alone, --root names Intel\'s root')
  if (typeof att.report !== 'string' || !Array.isArray(att.x5c)) fail('the attestation of type ita is not {type, report, x5c}')
  const itaRootPath = opt.root || join(HERE, 'intel_trust_authority_root.crt')
  let itaRootPem
  try {
    itaRootPem = readFileSync(itaRootPath, 'utf8')
  } catch (e) {
    fail('cannot read Intel\'s root certificate: ' + e.message)
  }
  const iat = tokenTime(att.report)
  if (iat === null) fail('Intel\'s token has no usable iat')
  let iss
  try {
    iss = JSON.parse(Buffer.from(att.report.split('.')[1], 'base64url').toString('utf8')).iss
  } catch {
    fail('Intel\'s token cannot be read')
  }
  if (typeof iss !== 'string' || !iss) fail('Intel\'s token names no issuer')
  const vi = verifyItaToken(att.report, att.x5c, itaRootPem, iat, iss)
  const si = summary(vi.payload || {})
  show('Intel Trust Authority', si)
  console.log('  signer        ' + record.signer)
  if (!vi.ok) fail('Intel\'s token does not hold against ' + basename(itaRootPath) + ': ' + vi.errors.join(', '))
  if (typeof si.hwmodel !== 'string' || !ITA_HARDWARE.includes(si.hwmodel)) {
    fail('Intel\'s token names no confidential hardware this checker knows: ' + JSON.stringify(si.hwmodel === undefined ? null : si.hwmodel))
  }
  const entry = {
    kind: ITA_ENCLAVE_KIND,
    operator: opt.operator.trim(),
    url: opt.url,
    source: opt.source,
    image_digests: [opt.digest],
    audience: RECLAIM_AUDIENCE,
    hardware: [si.hwmodel],
    root: basename(itaRootPath),
    root_sha256: rootSha256(itaRootPem),
    issuer: iss,
    added
  }
  const withRoot = { ...entry, root_pem: itaRootPem }
  const ti = checkIta({ report: att.report, x5c: att.x5c }, record.signer, { ...withRoot, ita: { root_pem: itaRootPem, root_sha256: entry.root_sha256, issuer: iss } })
  if (!ti.ok) fail('Intel\'s token does not fit the entry: ' + ti.errors.join(', '))
  const r = checkRecordAttestation(att, record.signer, [withRoot])
  if (!r.ok) fail('the entry does not admit the record: ' + r.why)
  console.log('entry for "enclaves" in witness/attestors.json:')
  console.log(JSON.stringify(entry, null, 2))
  console.log('ENCLAVE_ENTRY_OK ' + r.why)
  process.exit(0)
}
if (!att || att.type !== 'gcp' || typeof att.report !== 'string') fail('the record carries no attestation of type gcp or ita')
const rootPath = opt.root || join(HERE, 'confidential_space_root.crt')

let rootPem
try {
  rootPem = readFileSync(rootPath, 'utf8')
} catch (e) {
  fail('cannot read the root certificate: ' + e.message)
}

const at = tokenTime(att.report)
if (at === null) fail('the token has no usable iat')
const v = verifyToken(att.report, rootPem, at)
const s = summary(v.payload || {})
show('Google', s)
console.log('  signer        ' + record.signer)
if (!v.ok) fail('the token does not hold against ' + basename(rootPath) + ': ' + v.errors.join(', '))
if (typeof s.hwmodel !== 'string' || !HARDWARE.includes(s.hwmodel)) {
  fail('the token names no confidential hardware this checker knows: ' + JSON.stringify(s.hwmodel === undefined ? null : s.hwmodel))
}

let ita = null
if (opt['ita-root']) {
  let itaRootPem
  try {
    itaRootPem = readFileSync(opt['ita-root'], 'utf8')
  } catch (e) {
    fail('cannot read Intel\'s root certificate: ' + e.message)
  }
  const part = att.ita
  if (!part || typeof part !== 'object' || typeof part.report !== 'string' || !Array.isArray(part.x5c)) fail('the record carries no token from Intel Trust Authority ("ita": {report, x5c})')
  const iat = tokenTime(part.report)
  if (iat === null) fail('Intel\'s token has no usable iat')
  let iss
  try {
    iss = JSON.parse(Buffer.from(part.report.split('.')[1], 'base64url').toString('utf8')).iss
  } catch {
    fail('Intel\'s token cannot be read')
  }
  if (typeof iss !== 'string' || !iss) fail('Intel\'s token names no issuer')
  const vi = verifyItaToken(part.report, part.x5c, itaRootPem, iat, iss)
  const si = summary(vi.payload || {})
  show('Intel Trust Authority', si)
  if (!vi.ok) fail('Intel\'s token does not hold against ' + basename(opt['ita-root']) + ': ' + vi.errors.join(', '))
  ita = { root: basename(opt['ita-root']), root_sha256: rootSha256(itaRootPem), issuer: iss, root_pem: itaRootPem }
}

const entry = {
  kind: ENCLAVE_KIND,
  operator: opt.operator.trim(),
  url: opt.url,
  source: opt.source,
  image_digests: [opt.digest],
  audience: RECLAIM_AUDIENCE,
  hardware: [s.hwmodel],
  root: basename(rootPath),
  root_sha256: rootSha256(rootPem),
  ...(ita ? { ita: { root: ita.root, root_sha256: ita.root_sha256, issuer: ita.issuer } } : {}),
  added
}
const withRoot = { ...entry, root_pem: rootPem, ...(ita ? { ita: { ...entry.ita, root_pem: ita.root_pem } } : {}) }
const t = checkToken(att.report, record.signer, withRoot, at)
if (!t.ok) fail('the token does not fit the entry: ' + t.errors.join(', '))
if (ita) {
  const ti = checkIta(att.ita, record.signer, withRoot)
  if (!ti.ok) fail('Intel\'s token does not fit the entry: ' + ti.errors.join(', '))
}
const r = checkRecordAttestation(att, record.signer, [withRoot])
if (!r.ok) fail('the entry does not admit the record: ' + r.why)

console.log('entry for "enclaves" in witness/attestors.json:')
console.log(JSON.stringify(entry, null, 2))
console.log('ENCLAVE_ENTRY_OK ' + r.why)
