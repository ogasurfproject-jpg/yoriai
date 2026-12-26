// SPDX-License-Identifier: Apache-2.0
// Opens the page in a real browser, presses the button as a visitor would, and reports what it said. It speaks WebDriver to the
// browser's own driver (chromedriver, msedgedriver, geckodriver or safaridriver), which has to be on this computer. No
// dependencies.
// FOLDER is what build.mjs made, served from here, or the https address of a page that is already served.
//   node replay/drive.mjs FOLDER chrome|edge|firefox|safari MODEL ITEM[,ITEM...] REPORT.json [--driver PATH] [--binary PATH]
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { serve } from './serve.mjs'

const [folder, browser, model, items, out] = process.argv.slice(2); const opt = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined)
const DRIVER = { chrome: 'chromedriver', edge: 'msedgedriver', firefox: 'geckodriver', safari: 'safaridriver' }
const CAPS = {
  chrome: { browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage'], ...(opt('--binary') ? { binary: opt('--binary') } : {}) } },
  edge: { browserName: 'MicrosoftEdge', 'ms:edgeOptions': { args: ['--headless=new'] } },
  firefox: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'], ...(opt('--binary') ? { binary: opt('--binary') } : {}) } },
  safari: { browserName: 'safari' }
}
if (!out || !DRIVER[browser]) { console.error('usage: node replay/drive.mjs FOLDER chrome|edge|firefox|safari MODEL ITEM[,ITEM...] REPORT.json [--driver PATH] [--binary PATH]'); process.exit(2) }
const PORT = 8123; const D = 9515; const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const live = /^https:\/\//.test(folder); const site = live ? null : await serve(folder, PORT); const at = live ? new URL('/', folder).href : `http://127.0.0.1:${PORT}/`
const driver = spawn(opt('--driver') ?? DRIVER[browser], browser === 'safari' || browser === 'firefox' ? ['--port', String(D)] : [`--port=${D}`], { stdio: ['ignore', 'inherit', 'inherit'] })
driver.on('error', (e) => { console.error('no driver: ' + e.message); process.exit(3) })
async function wd (method, path, body) {
  const r = await fetch(`http://127.0.0.1:${D}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json()
  if (!r.ok) throw new Error(`${path}: ${j.value?.error} ${String(j.value?.message).slice(0, 400)}`)
  return j.value
}
const report = { format: 'yoriai-replay-page-v1', page: live ? at : 'built from this repository', browser, model, platform: `${process.platform} ${process.arch}`, results: [] }
let id
try {
  for (let k = 0; ; k++) { try { await wd('GET', '/status'); break } catch (e) { if (k > 60) throw e; await wait(500) } }
  const s = await wd('POST', '/session', { capabilities: { alwaysMatch: CAPS[browser] } }); id = `/session/${s.sessionId}`; report.version = s.capabilities.browserVersion
  const js = (script) => wd('POST', id + '/execute/sync', { script, args: [] })
  const until = async (x, minutes, tell) => { for (const t = Date.now(); Date.now() - t < minutes * 60000;) { const v = await js(`return ${x}`); if (v) return v; if (tell) await tell(); await wait(1000) } throw new Error(`no ${x} after ${minutes} minutes`) }
  let first = true; let said = ''
  await wd('POST', id + '/url', { url: `${at}?lang=en#${model}/${items.split(',')[0]}` }); await until('window.ready', 2)
  for (const item of items.split(',')) {
    if (!first) await js(`const s = document.getElementById('item'); s.value = [...s.options].find((o) => o.textContent === ${JSON.stringify(item)}).value; s.dispatchEvent(new Event('change', { bubbles: true }))`)
    first = false; await js('window.replayed = null; document.getElementById("go").click()')
    const r = await until('window.replayed', 90, async () => { const x = (await js('return document.getElementById("steps").innerText + " " + document.getElementById("now").innerText')).replace(/\s+/g, ' ').slice(-150); if (x !== said && Math.random() < 0.05) console.log((said = x)) })
    r.item === item || (r.error = `the page asked ${r.item}`)
    r.logits = await js('return document.getElementById("h2h").lastChild ? document.getElementById("h2h").innerText.split("\\n").pop() : ""'); r.steps = await js('return document.getElementById("steps").innerText')
    report.results.push(r); console.log(`${browser} ${report.version}, ${model} ${item}: ${r.error ? 'STOPPED ' + r.error : r.same ? 'SAME' : 'DIFFERS'} ${r.logits}`)
    if (r.error) break
  }
} catch (e) { report.error = e.message; console.log('STOPPED ' + e.message) }
if (id) await wd('DELETE', id).catch(() => {})
driver.kill(); site?.close(); site?.closeAllConnections()
writeFileSync(out, JSON.stringify(report, null, 1) + '\n')
const ok = report.results.length === items.split(',').length && report.results.every((r) => r.same === true)
console.log(ok ? 'PAGE_SAME' : report.error || report.results.some((r) => r.error) ? 'PAGE_STOPPED' : 'PAGE_DIFFERS'); process.exit(0)
