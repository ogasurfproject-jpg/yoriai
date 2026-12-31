// SPDX-License-Identifier: Apache-2.0
// One number about a council of AI judges, followed down to the bits its words were chosen from, on this computer:
//
//   node portable/chain.mjs [N]        N pieces done here, drawn here from all pieces of all answers (3 when N is not given)
//        [--dir FOLDER]                where fetched records are kept, and the finished proof of link 3 (chain-1.ots)
//        [--records]                   only what the records themselves show: no pieces, no marks, and Bitcoin is not asked
//   node portable/chain.mjs pins --check | --write     the files that records/chain-1/chain.json names, against those of this repository
//
// Every link starts from what the link before it ends in:
//   1  the number: how many independent votes four judges hold on 60 questions, computed here from their votes
//   2  the log: these votes and this number are what an entry of the public log committed to
//   3  Bitcoin: the head of the log that holds the entry stands in a block, as two block explorers show it
//   4  the votes: each one is read here from an answer that a locked machine signed, with the model's file named
//   5  three companies: each judge gave the same answers, to the last bit, in a machine that Intel's word names instead of Google's, and
//      in one that no such word names: a processor of AMD's, in Microsoft's cloud, reported by itself what it ran
//   6  the bits: every one of those answers is cut into pieces; pieces drawn here, from any of the answers, are done again without a model's file
//   7  other people: the marks that people outside our company left when they did a piece on their own device are done again here
// The last line is CHAIN_WHOLE, or CHAIN_BROKEN with the link. A server that does not answer is neither: the program stops with
// STOP and can be started again. While Bitcoin has not taken the head yet, the last line is CHAIN_WAITS_FOR_BITCOIN. In the npm
// package this is `npx yoriai chain`. What a whole chain does not show is in records/chain-1/README.md.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBundle, outputText } from '../js/attested_judge.js';
import * as log from '../js/log.js';
import { measure } from '../js/measure.js';
import { votesInReply } from '../js/witness.js';
import { main as pieces } from '../pieces/remote.mjs';
import { pinned, pins as answerPins } from './repeat.mjs';
import { answersOf } from './vouchers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), SITE = 'https://yoriai-ai.com', EXPLORERS = ['https://mempool.space/api', 'https://blockstream.info/api'];
const sha = (b) => createHash('sha256').update(b).digest('hex'), read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')), day = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
export class Broken extends Error { constructor(link, why) { super(why); this.link = link; } }
const must = (ok, link, why) => { if (!ok) throw new Broken(link, why); };
export const chain = () => { const c = read('records/chain-1/chain.json'); return { ...c, request: read(c.request), answer: read(c.answer), key: read('log/key.json').public_key }; };

// The body of an address, or null for a 404 (nothing there yet). Six tries.
export async function bytesOf(url) {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'yoriai-chain' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) { if (k > 5) throw new Error(`${new URL(url).host}: ${e.message}`); await new Promise((d) => setTimeout(d, 1000 * k * k)); }
  }
}

// 1 and 2: the number from the votes, and the votes and the number in the log's entry
export async function numberAndEntry(c) {
  const m = measure(c.request);
  must(!m.error && m.effective_voters === c.answer.effective_voters, 1, `these votes give ${m.effective_voters ?? m.error}, the record says ${c.answer.effective_voters}`);
  const rows = await log.checkReceipt(c.answer.receipt, { key: c.key, request: c.request, answer: c.answer }), bad = rows.filter(([, ok]) => !ok);
  must(!bad.length && ['receipt signature', 'inclusion', 'input commitment', 'output commitment', 'answer recomputed'].every((n) => rows.some((r) => r[0] === n)), 2, `the log's receipt does not check: ${bad.map(([n, , why]) => `${n} (${why})`).join(', ')}`);
  return m;
}

// a block as the explorers show it: {hash, root, time, seen}; they have to agree
export async function block(height, get) {
  let got = null;
  const text = (b) => new TextDecoder().decode(b), seen = [];
  for (const x of EXPLORERS) {
    const h = await get(`${x}/block-height/${height}`).catch(() => null);
    if (!h) continue;
    const hash = text(h).trim(), b = await get(`${x}/block/${hash}`).catch(() => null);
    if (!b) continue;
    const j = JSON.parse(text(b)); must(j.id === hash, 3, `a block explorer answers with another block than the one asked for at height ${height}`); const one = { hash, root: j.merkle_root, time: j.timestamp };
    must(!got || (got.hash === one.hash && got.root === one.root), 3, `the block explorers show different blocks at height ${height}`);
    got = one; seen.push(new URL(x).host);
  }
  if (!got) throw new Error('no block explorer answered');
  return { ...got, seen };
}

// 3: the head of the receipt in Bitcoin. null while the calendars have not put it in a block. proof: an OpenTimestamps proof that
// is at hand; without one the log's own is asked for. What comes back carries the finished proof, which needs nobody's server.
const blocksOf = (node) => log.otsWalk(node).filter(([kind]) => kind === 'bitcoin').sort((a, b) => a[1] - b[1]);
export function proofRead(c, proof) {
  let d, node;
  try { [d, node] = log.otsParseFile(proof); } catch (e) { throw new Broken(3, `the proof cannot be read: ${e.message}`); }
  must(log.hex(d) === log.hex(log.anchorDigest(c.answer.receipt.inclusion.head)), 3, 'the proof is for another head of the log');
  return [d, node];
}
export async function inBitcoin(c, get, proof = null) {
  const head = c.answer.receipt.inclusion.head;
  if (!proof) {
    const b = await get(`${SITE}/log/anchor/${head.size}`);
    if (!b) return null;
    proof = log.unb64(JSON.parse(new TextDecoder().decode(b)).ots);
  }
  const [d, node] = proofRead(c, proof), blocks = () => blocksOf(node);
  if (!blocks().length) {
    let asked = 0, silent = 0;
    await log.otsUpgrade(node, async (u) => { asked++; return get(u).catch(() => { silent++; return null; }); });
    if (!blocks().length && asked && asked === silent) throw new Error('no calendar of the proof answered');
  }
  if (!blocks().length) return null;
  const [, height, root] = blocks()[0], b = await block(height, get);
  must(log.hex(root.slice().reverse()) === b.root, 3, `block ${height} does not hold what the proof leads to`);
  const after = c.answer.receipt.body.after_block, a = await block(after.height, get);
  must(a.hash === after.hash, 3, `block ${after.height} is not the one the entry names`);
  return { height, time: b.time, seen: b.seen, after: { height: after.height, time: a.time }, proof: log.otsFile(d, node) };
}

// 4: every vote of the request, read from the signed answers. bundles: {judge: bundle}. Returns {judge: {boot, weights, blocks}}.
export async function votesSigned(c, bundles, policy) {
  const out = {}, judges = Object.keys(c.request.votes);
  must(judges.join() === c.judges.join(), 4, 'the votes are not those of the judges the record names');
  for (const j of judges) {
    const v = await checkBundle(bundles[j], policy);
    must(v.verdict === 'VERIFIED', 4, `the signed record of ${j} does not check: ${v.checks.filter(([, s]) => s === 'fail').map(([n, , d]) => `${n}: ${d}`).join('; ')}`);
    must(v.facts.weights.name === j, 4, `the signed record under ${j} is of ${v.facts.weights.name}`);
    const ex = new Map(bundles[j].exchanges.map((e) => [e.seq, e])), votes = {};
    for (const r of bundles[j].records) {
      if (r.kind !== 'answer' || !Object.hasOwn(c.request.votes[j], r.body.item)) continue;
      const t = outputText(Buffer.from(ex.get(r.seq).response_b64, 'base64')), x = votesInReply(t)[r.body.item];
      must(sha(Buffer.from(t ?? '')) === r.body.output_sha256 && !Object.hasOwn(votes, r.body.item), 4, `the answer of ${j} to ${r.body.item} is not the signed one`);
      votes[r.body.item] = typeof x === 'string' ? x.trim().toLowerCase() : null;
    }
    const qs = Object.keys(c.request.votes[j]), wrong = qs.filter((q) => votes[q] !== c.request.votes[j][q]);
    must(!wrong.length, 4, `the vote of ${j} on ${wrong[0]} is not what it answered`);
    out[j] = { boot: v.facts.boot, weights: v.facts.weights.sha256, votes: qs.length };
  }
  return out;
}

// 5: the machines above are named by Google's token. Each judge ran again in one that Intel's token names (who: 'intel'), and in one whose
// AMD processor signed the report itself (who: 'amd'), and gave the same answers.
export const WORD = { intel: 'Intel', amd: 'AMD' };
export async function sameUnder(who, c, bundles, other, policies) {
  let answers = 0;
  for (const j of c.judges) {
    const v = await checkBundle(other[j], policies[j]);
    must(v.verdict === 'VERIFIED' && v.facts.token.from === who, 5, `the record of ${j} under ${WORD[who]}'s word does not check: ${v.checks.filter(([, s]) => s === 'fail').map(([n, , d]) => `${n}: ${d}`).join('; ') || `the word is not ${WORD[who]}'s`}`);
    must(v.facts.weights.name === j, 5, `the record under ${WORD[who]}'s word for ${j} is of ${v.facts.weights.name}`);
    const a = answersOf(bundles[j]), b = answersOf(other[j]), not = [...a.keys()].filter((q) => ['request', 'text', 'tokens', 'numbers'].some((p) => !a.get(q) || a.get(q)[p] !== b.get(q)?.[p]));
    must(!not.length && a.size === b.size, 5, `the answers of ${j} under Google's word and under ${WORD[who]}'s are not the same: ${not.join(', ')}`);
    answers += a.size;
  }
  return answers;
}

// 6: the list of all pieces (records/pieces-2/council.json) is about the answers that the votes were read from, every one of them
// run and bundles, when given: the records of link 4. The list has to name those records and, for every answer, the seq of that question in them.
export function everyAnswer(c, list, run = null, bundles = null) {
  const want = c.judges.flatMap((j) => Object.keys(c.request.votes[j]).map((q) => `${j} ${q}`)).sort().join(), got = list.answers.map((x) => `${x.model} ${x.item}`).sort().join();
  must(want === got && c.judges.every((j) => list.models[j]?.sha256), 6, 'the list of pieces is not about the answers behind these votes');
  must(list.answers.every((x) => Number.isInteger(x.pieces) && x.pieces > 0 && /^[0-9a-f]{64}$/.test(x.leaves_sha256)), 6, 'the list of pieces names no pieces');
  if (run && bundles) {
    for (const j of c.judges) must(list.models[j].bundle === run.models.find((y) => y.name === j)?.bundle.path, 6, `the list of pieces names another signed record of ${j} than the one the votes were read from`);
    for (const x of list.answers) { const r = bundles[x.model].records.find((y) => y.seq === x.seq); must(r && r.kind === 'answer' && r.body.item === x.item, 6, `the list of pieces names answer ${x.seq} of ${x.model} for ${x.item}, which is not its answer to ${x.item}`); }
  }
  return list.answers.reduce((s, x) => s + x.pieces, 0);
}

// what remote.mjs and any.mjs find untrue (a number, a list, a mark or a signed record that does not check) breaks the link; a server that does not answer stops
const untrue = async (link, f) => { try { return await f(); } catch (e) { if (e?.name === 'Untrue') throw new Broken(link, e.message); throw e; } };

const made = () => {
  const c = read('records/chain-1/chain.json'), pin = ({ path }) => { const b = readFileSync(join(ROOT, path)); return { path, size: b.length, sha256: sha(b) }; };
  for (const who of Object.keys(WORD)) for (const j of c.judges) c[who][j] = { bundle: pin(c[who][j].bundle), policy: pin(c[who][j].policy) };
  return JSON.stringify(c, null, 1) + '\n';
};

export async function main(argv, cmd = 'node portable/chain.mjs', say = console.log, get = bytesOf, work = pieces) {
  if (argv[0] === 'pins') {
    const p = join(ROOT, 'records/chain-1/chain.json');
    if (argv[1] === '--write') writeFileSync(p, made());
    else if (made() !== readFileSync(p, 'utf8')) { say('CHAIN_PINS_DIFFER chain.json does not name the files of this repository'); return 1; }
    say('CHAIN_PINNED');
    return 0;
  }
  const a = [...argv], i = a.indexOf('--dir'), dir = resolve(i < 0 ? join(homedir(), '.cache', 'yoriai') : a.splice(i, 2)[1] ?? (() => { throw new Error('--dir needs a value'); })());
  const k = a.indexOf('--records'), only = k >= 0 && a.splice(k, 1).length > 0, n = Number(a[0] ?? 3);
  if (a.length > 1 || !Number.isInteger(n) || n < 1) throw new Error(`usage: ${cmd} [N] [--dir FOLDER] [--records]`);
  try {
    const c = chain(), judges = Object.keys(c.request.votes), qs = Object.keys(c.request.votes[judges[0]]).length, r = c.answer.receipt;
    const m = await numberAndEntry(c);
    say(`1  the number     ${judges.length} AI judges, ${qs} questions, ${judges.length * qs} votes: they hold ${m.effective_voters} independent votes, computed here`);
    say(`2  the log        entry ${r.index} of the public log committed to these votes and this number on ${r.body.issued_at.slice(0, 16).replace('T', ' ')} UTC; its signature and its place in the log check`);
    const own = [join(ROOT, 'records/chain-1/proof.ots'), join(dir, 'chain-1.ots')];
    let waits = false;
    if (only) {
      const to = blocksOf(proofRead(c, new Uint8Array(readFileSync(own[0])))[1])[0];
      must(to, 3, 'the proof beside the record names no block');
      say(`3  Bitcoin        the proof beside the record leads from the head of the log to block ${to[1]}; whether the block holds it was not asked (--records)`);
    } else {
      const at = own.find((p) => existsSync(p)), b = await inBitcoin(c, get, at ? new Uint8Array(readFileSync(at)) : null);
      waits = !b;
      if (b && !at) { mkdirSync(dir, { recursive: true }); writeFileSync(own[1], b.proof); }
      say(b ? `3  Bitcoin        made after block ${b.after.height} (${day(b.after.time)}) and before block ${b.height} (${day(b.time)}); ${b.seen.join(' and ')} ${b.seen.length > 1 ? 'agree' : 'shows it'}`
        : '3  Bitcoin        the calendars have the head of the log and Bitcoin does not yet; this takes some hours');
    }
    const P = answerPins(), run = P.runs.find((x) => judges.every((j) => x.models.some((y) => y.name === j))), quiet = () => {};
    const fetched = async (p, base) => JSON.parse((await pinned(p, base, dir, quiet))[1]), bundles = {};
    for (const j of judges) bundles[j] = await fetched(run.models.find((y) => y.name === j).bundle, P.base);
    const signed = await votesSigned(c, bundles, await fetched(run.policy, P.base));
    say(`4  the votes      all ${Object.values(signed).reduce((s, x) => s + x.votes, 0)} are read here from answers that ${judges.length} locked machines signed, each naming the model's file:`);
    for (const j of judges) { const y = run.models.find((z) => z.name === j); say(`                  ${y.title}, ${y.maker}: ${signed[j].votes} votes, file ${signed[j].weights.slice(0, 16)}…, boot ${signed[j].boot.slice(0, 16)}…`); }
    const again = {};
    for (const who of Object.keys(WORD)) {
      const other = {}, policies = {};
      for (const j of judges) { other[j] = await fetched(c[who][j].bundle, c.base); policies[j] = await fetched(c[who][j].policy, c.base); }
      again[who] = await sameUnder(who, c, bundles, other, policies);
    }
    must(again.intel === again.amd, 5, 'the machines did not answer the same number of questions');
    say(`5  whose word     Google signed which program ran in those machines. The same ${judges.length} judges answered again in ${judges.length} machines that Intel vouches for, and in ${judges.length} in Microsoft's cloud whose AMD processors signed it themselves: all ${again.amd} answers, the ${judges.length * qs} votes here among them, are the same in every bit under all three`);
    const cut = read(c.pieces), many = everyAnswer(c, cut, run, bundles);
    if (only) { say(`6  the bits       not done (--records); all ${cut.answers.length} answers are cut into pieces, ${many} in all\n7  other people   not done (--records)\n\nCHAIN_RECORDS_HOLD ${m.effective_voters}: links 1, 2, 4 and 5`); return 0; }
    say(`6  the bits       all ${cut.answers.length} answers are cut into pieces, ${many} in all. ${n} of them, drawn on this computer from any of the answers:\n`);
    must(await untrue(6, () => work([String(n), '--any', '--ends', '1', '--dir', dir], cmd)) === 0, 6, 'a piece done here is not the recorded one');
    say(`\n7  other people   ${c.others.length} people outside our company did a piece on their own device and told us. Their marks, done again here:\n`);
    must(await untrue(7, () => work([...c.others.flatMap((x) => ['--mark', String(x.mark)]), '--dir', dir], cmd)) === 0, 7, 'a mark does not hold what its piece gives');
    const list = await get(`https://pieces.yoriai-ai.com/marks/${c.others[0].mark}`), lines = JSON.parse(new TextDecoder().decode(list)).lines;
    for (const x of c.others) must(lines[x.mark - c.others[0].mark] === x.line + '\n', 7, `mark ${x.mark} on the list is not the one we were told about`);
    for (const x of c.others) say(`   mark ${x.mark}: ${x.who}, ${x.device}, ${x.date}`);
    say(`\n${waits ? 'CHAIN_WAITS_FOR_BITCOIN' : 'CHAIN_WHOLE'} ${m.effective_voters} independent votes of ${judges.length}, ${waits ? 'every other link holds' : 'from Bitcoin to the bits'}`);
    return waits ? 3 : 0;
  } catch (e) {
    say(e instanceof Broken ? `\nCHAIN_BROKEN at link ${e.link}: ${e.message}` : `\nSTOP: ${e.message}`);
    return e instanceof Broken ? 1 : 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('STOP: ' + e.message); process.exit(2); });
}
