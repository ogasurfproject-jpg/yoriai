// SPDX-License-Identifier: Apache-2.0
// chain.mjs on the published records, and on copies of them with one thing changed, which must break at the right link:
// node portable/chain_test.mjs. Nothing is fetched: the blocks and the calendar here are made up, the records are real.
import { readFileSync } from 'node:fs';
import * as log from '../js/log.js';
import { Broken, WORD, chain, everyAnswer, inBitcoin, main, numberAndEntry, proofRead, sameUnder, votesSigned } from './chain.mjs';
import { pins as answerPins } from './repeat.mjs';

const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8')), copy = (x) => structuredClone(x), bad = [], enc = (s) => new TextEncoder().encode(s);
let refused = 0;
const breaks = async (what, link, why, f) => { try { await f(); bad.push(`${what}: passed`); } catch (e) { if (e instanceof Broken && e.link === link && e.message.includes(why)) refused++; else bad.push(`${what}: link ${e.link}, ${e.message}`); } };
const C = chain(), P = answerPins(), run = P.runs.find((r) => C.judges.every((j) => r.models.some((m) => m.name === j))), policy = read(run.policy.path);
const bundles = Object.fromEntries(C.judges.map((j) => [j, read(run.models.find((m) => m.name === j).bundle.path)])), M = 'ministral-3-3b-q4_k_m';
const with_ = (f) => { const c = copy(C); f(c); return c; };

// links 1 and 2
const m = await numberAndEntry(C);
if (m.effective_voters !== C.answer.effective_voters || C.judges.length !== 4 || Object.values(C.request.votes).some((v) => Object.keys(v).length !== 60)) bad.push('the published number');
const turn = (v) => (v === 'follows' ? 'breaks' : 'follows');
await breaks('another number', 1, 'the record says', () => numberAndEntry(with_((c) => { c.answer.effective_voters = 3.9; })));
await breaks('one vote turned, the number kept', 1, 'the record says', () => numberAndEntry(with_((c) => { c.request.votes[M].F20 = turn(c.request.votes[M].F20); })));
await breaks('two votes swapped between questions of the same kind', 2, 'input commitment', () => numberAndEntry(with_((c) => { const v = c.request.votes; const [a, b] = Object.keys(v[M]); for (const j of C.judges) [v[j][a], v[j][b]] = [v[j][b], v[j][a]]; if (c.request.gold) [c.request.gold[a], c.request.gold[b]] = [c.request.gold[b], c.request.gold[a]]; })));
await breaks('a receipt of another entry', 2, 'receipt signature', () => numberAndEntry(with_((c) => { c.answer.receipt.index += 1; })));
await breaks('another time in the entry', 2, 'leaf hash', () => numberAndEntry(with_((c) => { c.answer.receipt.body.issued_at = '2026-12-01T00:00:00Z'; })));
await breaks("another log's key", 2, 'signature', () => numberAndEntry(with_((c) => { c.key = log.b64(new Uint8Array(32).fill(7)); })));
await breaks('no salt', 2, 'does not check', () => numberAndEntry(with_((c) => { delete c.answer.receipt.salt; })));

// link 3, with a calendar and blocks made up here: digest -> append -> sha256 -> merkle root of block 900001
const digest = log.anchorDigest(C.answer.receipt.inclusion.head), cat = (...x) => Uint8Array.from(x.flatMap((y) => [...y])), HEAD = cat(log.OTS_MAGIC, [1, 8]);
const salted = cat([0xf0, 4, 1, 2, 3, 4], [0x08]), root = log.otsApply(0x08, new Uint8Array(0), log.otsApply(0xf0, Uint8Array.of(1, 2, 3, 4), digest)), H = 900001;
const varint = (n) => { const o = []; for (; n > 127; n = Math.floor(n / 128)) o.push((n % 128) | 128); return [...o, n]; }, HV = varint(H), CAL = 'https://alice.btc.calendar.opentimestamps.org';
const bitcoin = [0, 0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01, HV.length, ...HV], pending = [0, 0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e, CAL.length + 1, CAL.length, ...enc(CAL)];
const done = cat(HEAD, digest, salted, bitcoin), waiting = cat(HEAD, digest, salted, pending), rootHex = log.hex(root.slice().reverse()), A = C.answer.receipt.body.after_block;
// the block that the finished proof beside the record leads to, whose merkle root the made-up explorers below repeat
const REAL = log.otsWalk(proofRead(C, new Uint8Array(readFileSync(new URL('../records/chain-1/proof.ots', import.meta.url))))[1]).filter(([k]) => k === 'bitcoin').sort((a, b) => a[1] - b[1])[0];
const world = (o = {}) => async (u) => {
  const s = new URL(u), x = s.pathname;
  if (o.down?.some((d) => s.host.includes(d))) throw new Error('down');
  if (s.host === 'yoriai-ai.com') return x === `/log/anchor/${C.answer.receipt.inclusion.head.size}` ? (o.proof ? enc(JSON.stringify({ ots: log.b64(o.proof) })) : null) : null;
  if (s.host.endsWith('opentimestamps.org')) return x === `/timestamp/${log.hex(root)}` && o.ready ? Uint8Array.from(bitcoin) : null;
  const other = o.lies === s.host, hash = { [H]: 'ab'.repeat(32), [REAL[1]]: 'ad'.repeat(32), [A.height]: o.after ?? A.hash };
  if (x.startsWith('/api/block-height/')) return enc(other ? 'cd'.repeat(32) : hash[x.split('/').pop()]);
  return enc(JSON.stringify({ id: o.other ?? x.split('/').pop(), merkle_root: x.includes('ab'.repeat(32)) ? o.root ?? rootHex : x.includes('ad'.repeat(32)) ? o.root ?? log.hex(REAL[2].slice().reverse()) : '00'.repeat(32), timestamp: 1800000000 }));
};
for (const [what, get, proof] of [['a finished proof at hand', world(), done], ['the proof of the log, finished by a calendar', world({ proof: waiting, ready: true }), null], ['one explorer silent', world({ down: ['mempool'] }), done]]) {
  const b = await inBitcoin(C, get, proof); if (!b || b.height !== H || b.after.height !== A.height) bad.push(what);
  else if (what.includes('calendar') && (await inBitcoin(C, world({ down: ['yoriai', 'opentimestamps'] }), b.proof))?.height !== H) bad.push('the finished proof does not stand without the servers');
}
if (await inBitcoin(C, world(), null) !== null || await inBitcoin(C, world({ proof: waiting }), null) !== null) bad.push('a proof that Bitcoin does not hold yet was not said to be waiting');
for (const [what, get, proof] of [['every calendar silent', world({ proof: waiting, down: ['opentimestamps'] }), null], ['every explorer silent', world({ down: ['mempool', 'blockstream'] }), done]]) {
  try { await inBitcoin(C, get, proof); bad.push(`${what}: passed`); } catch (e) { if (e instanceof Broken) bad.push(`${what} was called broken`); }
}
await breaks('a proof for another head', 3, 'another head', () => inBitcoin(with_((c) => { c.answer.receipt.inclusion.head.size += 1; }), world(), done));
await breaks('a block without it', 3, 'does not hold', () => inBitcoin(C, world({ root: '11'.repeat(32) }), done));
await breaks('an explorer that answers with another block', 3, 'another block than the one asked for', () => inBitcoin(C, world({ other: '12'.repeat(32) }), done));
await breaks('two explorers that differ', 3, 'different blocks', () => inBitcoin(C, world({ lies: 'blockstream.info' }), done));
await breaks('another block before the entry', 3, 'not the one the entry names', () => inBitcoin(C, world({ after: 'ef'.repeat(32) }), done));
await breaks('half a proof', 3, 'cannot be read', () => inBitcoin(C, world(), done.slice(0, 60)));

// link 4
const signed = await votesSigned(C, bundles, policy);
if (Object.values(signed).reduce((s, x) => s + x.votes, 0) !== 240 || new Set(Object.values(signed).map((x) => x.weights)).size !== 4 || new Set(Object.values(signed).map((x) => x.boot)).size !== 4) bad.push('240 votes of four files in four boots');
await breaks('a vote that nobody cast', 4, `the vote of ${M} on F20`, () => votesSigned(with_((c) => { c.request.votes[M].F20 = turn(c.request.votes[M].F20); }), bundles, policy));
await breaks('two judges under each other\'s name', 4, 'is of', () => votesSigned(C, { ...bundles, [C.judges[0]]: bundles[C.judges[1]], [C.judges[1]]: bundles[C.judges[0]] }, policy));
await breaks('a judge more', 4, 'not those of the judges', () => votesSigned(with_((c) => { c.request.votes.another = c.request.votes[M]; }), bundles, policy));
const b1 = copy(bundles[M]), e1 = b1.exchanges.find((x) => b1.records.some((r) => r.seq === x.seq && r.body.item === 'F20')), x1 = Buffer.from(e1.response_b64, 'base64');
x1[x1.length - 9] ^= 1; e1.response_b64 = x1.toString('base64');
await breaks('one bit of an answer turned over', 4, 'does not check', () => votesSigned(C, { ...bundles, [M]: b1 }, policy));
const b2 = copy(bundles[M]); b2.records.pop();
await breaks('the last record left out', 4, 'does not check', () => votesSigned(C, { ...bundles, [M]: b2 }, policy));

// link 5
const each = (who, k) => Object.fromEntries(C.judges.map((j) => [j, read(C[who][j][k].path)])), [J0, J1] = C.judges;
for (const who of ['intel', 'amd']) {
  const I = each(who, 'bundle'), IP = each(who, 'policy'), under = (b, i, p) => sameUnder(who, C, b, i, p), word = WORD[who];
  if (await under(bundles, I, IP) !== 720) bad.push(`720 answers under Google's word and under ${word}'s`);
  await breaks(`Google's record in the place of ${word}'s`, 5, `the word is not ${word}'s`, () => under(bundles, { ...I, [M]: bundles[M] }, { ...IP, [M]: policy }));
  await breaks(`two judges under each other's name, ${word}`, 5, 'is of', () => under(bundles, { ...I, [J0]: I[J1], [J1]: I[J0] }, { ...IP, [J0]: IP[J1], [J1]: IP[J0] }));
  const wrong = who === 'intel' ? { ita: { ...IP[J0].ita, root_pem: policy.enclave.root_pem } } : { snp: { ...IP[J0].snp, roots: Object.fromEntries(Object.keys(IP[J0].snp.roots).map((k) => [k, '11'.repeat(32)])) } };
  await breaks(`a policy with another root than ${word}'s`, 5, 'root', () => under(bundles, I, { ...IP, [J0]: { ...IP[J0], ...wrong } }));
  await breaks(`an answer of another judge, ${word}`, 5, 'not the same', () => under({ ...bundles, [J0]: bundles[J1] }, I, IP));
  const b3 = copy(I[J1]), e3 = b3.exchanges[7], x3 = Buffer.from(e3.response_b64, 'base64'); x3[x3.length - 9] ^= 1; e3.response_b64 = x3.toString('base64');
  await breaks(`one bit of an answer under ${word}'s word`, 5, 'does not check', () => under(bundles, { ...I, [J1]: b3 }, IP));
  if (who === 'amd') {
    const flip = (part, at) => { const b = copy(I[J1]), s = b.attestation.snp, x = Buffer.from(s[part], 'base64'); x[at < 0 ? x.length + at : at] ^= 1; s[part] = x.toString('base64'); return b; };
    for (const [part, at] of [['report', 0x90], ['report', 0xc0], ['report', 0x2a0], ['security_policy', -9], ['reference_info', -9]]) await breaks(`one bit of the ${part} at ${at}`, 5, 'does not check', () => under(bundles, { ...I, [J1]: flip(part, at) }, IP));
  }
}

// link 6
const list6 = read(C.pieces); if (!(everyAnswer(C, list6) > 240)) bad.push('the pieces of all answers');
await breaks('an answer that is not in pieces', 6, 'not about the answers', () => everyAnswer(C, { ...list6, answers: list6.answers.slice(1) }));
await breaks('an answer to another question', 6, 'not about the answers', () => everyAnswer(C, { ...list6, answers: list6.answers.map((x, i) => (i ? x : { ...x, item: 'F99' })) }));

// the whole program: the lines it ends in, with the pieces made up
const lines = async (args, get, work) => { const o = []; const code = await main([...args, '--dir', new URL('..', import.meta.url).pathname + 'records/chain-1/none'], 'x', (l) => o.push(...String(l).split('\n')), get, work); return [code, o.filter((l) => /^(CHAIN_|STOP)/.test(l)).join('|')]; };
const at = C.others[0].mark, list = (o, w) => async (u) => (u.startsWith('https://pieces.') ? enc(JSON.stringify({ lines: Array.from({ length: 9 }, (_, i) => (C.others.find((x) => x.mark === at + i)?.line ?? 'x') + (o ?? '\n')) })) : world(w)(u));
if (P.base) for (const [what, args, get, work, code, end] of [
  ['only the records', ['--records'], async () => { throw new Error('nothing is to be asked'); }, null, 0, 'CHAIN_RECORDS_HOLD'],
  ['every link', ['2'], list(), async () => 0, 0, 'CHAIN_WHOLE'],
  ['a block that does not hold it', ['2'], list(undefined, { root: '11'.repeat(32) }), async () => 0, 1, 'CHAIN_BROKEN at link 3'],
  ['a server that does not answer', ['2'], async () => { throw new Error('down'); }, async () => 0, 2, 'STOP: no block explorer answered'],
  ['pieces that cannot be fetched', ['2'], list(), async () => { throw new Error('no numbers'); }, 2, 'STOP: no numbers'],
  ['a piece that differs', ['2'], list(), async (a) => (a[0] === '2' ? 1 : 0), 1, 'CHAIN_BROKEN at link 6'],
  ['a mark that does not hold', ['2'], list(), async (a) => (a[0] === '--mark' ? 1 : 0), 1, 'CHAIN_BROKEN at link 7'],
  ['another line on the list', ['2'], list('y\n'), async () => 0, 1, 'CHAIN_BROKEN at link 7']]) {
  const [c, l] = await lines(args, get, work).catch((e) => [e.message, '']);
  if (c !== code || !l.startsWith(end)) bad.push(`${what}: ${c} ${l}`);
}
console.log(bad.length ? bad.join('\n') : `CHAIN_TEST_OK ${m.effective_voters} from 240 signed votes, ${refused} changed copies broken at their link`);
process.exit(bad.length ? 1 : 0);
