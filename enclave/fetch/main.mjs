// SPDX-License-Identifier: Apache-2.0
// The container's entry point (no image of it has been built yet). Reads the public policy baked into the image
// (policy.json beside this file: explorers, the log's origin, vkey and pinned witnesses, the audience) and the pinned Chrome CT
// log list (log_list.json beside this file, a copy of enclave/ct/log_list.json; its sha256 is named in the boot record), boots, and serves the API on port 8080.
// It reads no secret from the environment: the only secret, a provider's API key, arrives sealed to the boot's key.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Launcher } from '../core/enclave_core.mjs'
import { FetchEnclave } from './fetch_enclave.mjs'

const here = (f) => new URL(f, import.meta.url)
const policy = JSON.parse(readFileSync(here('policy.json'), 'utf8'))
const listBytes = readFileSync(here('log_list.json'))
const enclave = new FetchEnclave({
  launcher: new Launcher(),
  policy: { ...policy, ctLogList: JSON.parse(listBytes), ctLogListSha256: createHash('sha256').update(listBytes).digest('hex') },
  port: 8080
})
await enclave.start()
const port = await enclave.listen()
console.log(JSON.stringify({ msg: 'enclave fetch ready', boot: enclave.boot.id, port }))
