// SPDX-License-Identifier: Apache-2.0
// Entry of the YORIAI attested judge image. Reads the policy baked into the image (never from the environment) and a few
// tee-env values that only choose among what the policy allows:
//   WEIGHTS_NAME  one of policy.models[].name (its URL, size and SHA-256 come from the policy)
//   JOB_NAME      batch: one of policy.jobs[].name, a yoriai-judge-job-v1 file baked into the image (its path and
//                 SHA-256 come from the policy), so the image digest in Google's token fixes the questions too
//   OUT_GCS       batch: gs://bucket/prefix/ where the bundle is written (bundle-<boot>.json, then done-<boot>.json)
//   MODE          "batch" (default) or "serve"; JOB_GCS, batch: a job read from gs://bucket/object instead of the image.
//                 The image's launch policy lets the operator set neither (Dockerfile), so an image run takes its own jobs.
// Batch mode needs no inbound port: it writes the bundle with the VM's service account, through the metadata server,
// then exits (restart policy Never). Nothing secret is read: the service account token is used for the storage calls
// only and is never written. Written new for YORIAI (Yakumo Co., Ltd.).
import { readFileSync } from 'node:fs'
import { Launcher, sha256hex } from '../core/enclave_core.mjs'
import { JudgeEnclave } from './judge_enclave.mjs'

const POLICY_PATH = process.env.YORIAI_POLICY_PATH_FOR_TESTS || '/app/policy.json'
const METADATA = 'http://metadata.google.internal'
const STORAGE = 'https://storage.googleapis.com'

export function parseGs (u, { prefix = false } = {}) {
  const m = /^gs:\/\/([a-z0-9][a-z0-9._-]{1,61}[a-z0-9])\/(.*)$/.exec(u || '')
  if (!m || (!prefix && !m[2]) || (prefix && m[2] && !m[2].endsWith('/'))) throw new Error('not a gs:// ' + (prefix ? 'prefix ending in /' : 'object'))
  return { bucket: m[1], name: m[2] }
}

// A job of the image: named in the policy, read from the image, and checked against the policy's SHA-256.
export function imageJob (policy, name) {
  const j = (policy.jobs || []).find((x) => x.name === name)
  if (!j) throw new Error(`no job named ${String(name).slice(0, 60)} in the policy`)
  const bytes = readFileSync(j.path)
  if (sha256hex(bytes) !== j.sha256) throw new Error(`job ${j.name}: the file is not the one the policy pins`)
  return bytes
}

export class Gcs {
  constructor ({ metadata = METADATA, storage = STORAGE } = {}) { Object.assign(this, { metadata, storage }) }
  async token () {
    const r = await fetch(`${this.metadata}/computeMetadata/v1/instance/service-accounts/default/token`, { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(20000) })
    if (r.status !== 200) throw new Error(`metadata token: HTTP ${r.status}`)
    return (await r.json()).access_token
  }

  async get ({ bucket, name }) {
    const r = await fetch(`${this.storage}/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`, { headers: { authorization: 'Bearer ' + await this.token() }, signal: AbortSignal.timeout(60000) })
    if (r.status !== 200) throw new Error(`gcs get: HTTP ${r.status}`)
    return Buffer.from(await r.arrayBuffer())
  }

  async put ({ bucket, name }, bytes) {
    const r = await fetch(`${this.storage}/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(name)}&ifGenerationMatch=0`, { method: 'POST', headers: { authorization: 'Bearer ' + await this.token(), 'content-type': 'application/json' }, body: bytes, signal: AbortSignal.timeout(120000) })
    if (r.status !== 200) throw new Error(`gcs put: HTTP ${r.status}`)
  }
}

// testSeed: tests and vectors only (a fixed signing key). The image never passes it.
export async function main (env = process.env, { testSeed = null } = {}) {
  const policy = JSON.parse(readFileSync(POLICY_PATH, 'utf8'))
  const mode = env.MODE || 'batch'
  const gcs = new Gcs(policy.test_endpoints || {})
  const launcher = new Launcher(policy.test_endpoints && policy.test_endpoints.launcher_socket ? { socketPath: policy.test_endpoints.launcher_socket } : {})
  const app = new JudgeEnclave({ launcher, policy, modelName: env.WEIGHTS_NAME, weightsPath: policy.weights_path || '/tmp/weights/model.gguf', llamaPort: policy.llama.port || 8091, testSeed })
  if (mode === 'serve') {
    await app.start()
    const port = await app.listen(Number(env.PORT || 8080))
    console.log(`yoriai-attested-judge: boot ${app.boot.id.slice(0, 16)} serving on ${port}`)
    return app
  }
  if (mode !== 'batch') throw new Error('MODE is batch or serve')
  const out = parseGs(env.OUT_GCS, { prefix: true })
  try {
    // the job first: a wrong name stops before any weights are fetched
    if (env.JOB_NAME && env.JOB_GCS) throw new Error('JOB_NAME or JOB_GCS, not both')
    const jobBytes = env.JOB_NAME ? imageJob(policy, env.JOB_NAME) : await gcs.get(parseGs(env.JOB_GCS))
    await app.start()
    const job = JSON.parse(jobBytes.toString('utf8'))
    const end = await app.runJob(job, jobBytes)
    const bundle = Buffer.from(JSON.stringify(app.bundle(jobBytes)))
    const name = `${out.name}bundle-${app.boot.id}.json`
    await gcs.put({ bucket: out.bucket, name }, bundle)
    await gcs.put({ bucket: out.bucket, name: `${out.name}done-${app.boot.id}.json` }, Buffer.from(JSON.stringify({ boot: app.boot.id, bundle: name, bundle_sha256: sha256hex(bundle), answers: end.body.answers, errors: end.body.errors })))
    console.log(`yoriai-attested-judge: boot ${app.boot.id.slice(0, 16)} wrote ${end.body.answers} answers`)
  } catch (e) {
    // The error names no secret (none is held). Records already made stay in the bundle if one could be written.
    const msg = String(e.message || e).slice(0, 300)
    try { await gcs.put({ bucket: out.bucket, name: `${out.name}error-${Date.now()}.json` }, Buffer.from(JSON.stringify({ error: msg, boot: app.boot ? app.boot.id : null, bundle: app.chain ? app.bundle() : null }))) } catch {}
    console.log('yoriai-attested-judge: stopped: ' + msg)
    process.exitCode = 2
  } finally { app.close() }
  return app
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.log('yoriai-attested-judge: ' + String(e.message || e).slice(0, 300)); process.exit(2) })
