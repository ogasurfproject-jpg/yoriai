// YORIAI: the witness/attestors.json entry for an attestor that runs in Google Confidential Space
// (WITNESS.md, section 13), made from one witness record that carries the attestor's token, and checked
// against that record with the same checker check_witness uses.
//
//   node witness/enclave_entry.mjs --record <record.json> --digest sha256:<64 hex> \
//        --source <fork commit, 40 hex> --url wss://<host>/ws --operator "<who runs it>" \
//        [--root witness/confidential_space_root.crt] [--added YYYY-MM-DD]
//
// It writes nothing and needs no npm packages. It prints the token's facts and the entry, and ends with
// ENCLAVE_ENTRY_OK only when:
//   - the record carries an attestation {type: "gcp", report} and a signer;
//   - the token holds against the root at the time Google issued it (iat): chain, signature, times, issuer;
//   - its image digest is the one given (the digest the fork's CI rebuilt bit for bit at --source), its
//     hardware is confidential, debugging was off since boot, the image is the STABLE production one, its
//     audience is Reclaim's, and its nonce names the record's signer;
//   - the entry, once made, admits the record's attestation.
// The entry names only the hardware the token names. A record of the same image on other hardware fails
// until that hardware is added to the entry by hand, so the list says what every admitted record ran on.
// Add the printed object to "enclaves" in witness/attestors.json; the root file must sit next to that file.

import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// In the repository the checker is js/enclave.js; on an operator's computer it may sit next to this file
// (as witness.js does for yoriai_witness.mjs).
const HERE = dirname(fileURLToPath(import.meta.url))
const {
  checkRecordAttestation, checkToken, ENCLAVE_KIND, HARDWARE, RECLAIM_AUDIENCE, rootSha256, summary, tokenTime, verifyToken
} = await import(existsSync(join(HERE, 'enclave.js')) ? join(HERE, 'enclave.js') : join(HERE, '..', 'js', 'enclave.js'))

function fail (msg) {
  console.error('ENCLAVE_ENTRY_REFUSED: ' + msg)
  process.exit(1)
}

function args (argv) {
  const known = new Set(['--record', '--digest', '--source', '--url', '--operator', '--root', '--added'])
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
const rootPath = opt.root || join(HERE, 'confidential_space_root.crt')

let doc
try {
  doc = JSON.parse(readFileSync(opt.record, 'utf8'))
} catch (e) {
  fail('cannot read the record: ' + e.message)
}
const record = doc && typeof doc === 'object' && doc.witness ? doc : (doc && doc.record) || null
if (!record || typeof record !== 'object') fail('the file holds no witness record')
const att = record.attestation
if (!att || att.type !== 'gcp' || typeof att.report !== 'string') fail('the record carries no attestation of type gcp')
if (typeof record.signer !== 'string' || !/^0x[0-9a-f]{40}$/.test(record.signer)) fail('the record names no signer')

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
const iso = (t) => (typeof t === 'number' ? new Date(t * 1000).toISOString() : String(t))
console.log('token, as Google issued it:')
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
console.log('  signer        ' + record.signer)
if (!v.ok) fail('the token does not hold against ' + basename(rootPath) + ': ' + v.errors.join(', '))
if (typeof s.hwmodel !== 'string' || !HARDWARE.includes(s.hwmodel)) {
  fail('the token names no confidential hardware this checker knows: ' + JSON.stringify(s.hwmodel === undefined ? null : s.hwmodel))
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
  added
}
const withRoot = { ...entry, root_pem: rootPem }
const t = checkToken(att.report, record.signer, withRoot, at)
if (!t.ok) fail('the token does not fit the entry: ' + t.errors.join(', '))
const r = checkRecordAttestation(att, record.signer, [withRoot])
if (!r.ok) fail('the entry does not admit the record: ' + r.why)

console.log('entry for "enclaves" in witness/attestors.json:')
console.log(JSON.stringify(entry, null, 2))
console.log('ENCLAVE_ENTRY_OK ' + r.why)
