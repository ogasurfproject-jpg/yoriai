// Run js/enclave_answer.js (ENCLAVE_FETCH.md section 7, Reading the answers) against vectors/enclave-answer-v1.json:
// made-up answers of enclave fetch calls in the three ways a body's length is given, and answers it must not read.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { httpBody, readAnswer } from '../js/enclave_answer.js'

export async function run() {
  const doc = JSON.parse(readFileSync(new URL('./enclave-answer-v1.json', import.meta.url), 'utf8'))
  let total = 0; const bad = []
  for (const c of doc.cases) {
    total += 1
    const raw = Buffer.from(c.raw_b64, 'base64')
    const a = readAnswer(raw, c.shape)
    const h = httpBody(raw)
    const got = { status: a.status, framing: a.framing, problem: a.problem, body_sha256: a.problem ? null : createHash('sha256').update(h.body).digest('hex'), text: a.text, votes: a.votes }
    if (JSON.stringify(got) !== JSON.stringify(c.expect)) bad.push(c.name)
  }
  return [total, bad]
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [t, b] = await run()
  console.log(`javascript enclave answer: ${t - b.length} of ${t} vectors match${b.length ? ' (' + b.join(', ') + ')' : ''}`)
  process.exit(b.length ? 1 : 0)
}
