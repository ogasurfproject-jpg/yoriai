#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""YORIAI attested judge (draft, yoriai-attested-judge-v1): the checker of the records an enclave signs when it
answers with open weights it fetched and checked itself. Standard library only, with the public repo's python/
(yoriai_log, yoriai_enclave, afterai_core), the raw TDX evidence checker (yoriai_tdx, WITNESS.md section 13) and the
x509ct (Bitcoin headers). Twin of js/attested_judge.js: the same checks, in the same order, with the same
statuses. Written new for YORIAI (Yakumo Co., Ltd.).

    python3 yoriai_attested_judge.py check BUNDLE.json POLICY.json

prints one line per check and ends with VERIFIED or FAILED."""

import base64
import hashlib
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import x509ct as X  # noqa: E402
import yoriai_log as YL  # noqa: E402
import yoriai_enclave as YE  # noqa: E402
import yoriai_tdx as YT  # noqa: E402

FORMAT = 'yoriai-attested-judge-v1'
BUNDLE_FORMAT = 'yoriai-attested-judge-bundle-v1'
JOB_FORMAT = 'yoriai-judge-job-v1'
NONCE_PREFIX = 'yoriai_keyset:'
WEIGHTS_NONCE_PREFIX = 'yoriai_weights:'
KEM_SUITE = 'X25519-HKDF-SHA256-ChaCha20Poly1305'
ZERO = '0' * 64
SLACK = 7200
CHECKS = ('format', 'attestation', 'evidence', 'weights', 'signatures', 'sequence', 'chain', 'blocks', 'generation',
          'answers', 'complete')
KINDS = ('boot', 'job', 'answer', 'end')
HASH = re.compile(r'[0-9a-f]{64}')
MISSING = object()  # a missing key, which js sees as undefined and never equal to null


def is_obj(x):
    return isinstance(x, dict)


def whole(x):
    return isinstance(x, int) and not isinstance(x, bool) and -(2 ** 53 - 1) <= x <= 2 ** 53 - 1


def num_eq(x, v):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and x == v


def is_hash(x):
    return isinstance(x, str) and HASH.fullmatch(x) is not None


def hexsha(b):
    return hashlib.sha256(b).hexdigest()


def canon_hex(v):
    try:
        return YL.canonical(v).hex()
    except Exception:  # no canonical bytes
        return None


def same(a, b):
    x = canon_hex(a)
    return x is not None and x == canon_hex(b)


def record_hash(r):
    return hexsha(YL.canonical(r))


def without_sig(r):
    return {k: v for k, v in r.items() if k != 'sig'}


def token_payload(t):
    try:
        p = t.split('.')[1]
        return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)).decode('utf-8'))
    except (ValueError, IndexError, AttributeError):
        return None


def block_ok(b):
    return is_obj(b) and whole(b.get('height')) and b['height'] >= 0 and is_hash(b.get('hash')) and isinstance(b.get('header'), str)


def output_text(b):
    try:
        c = json.loads(b.decode('utf-8'))['choices'][0]['message']['content']
        return c if isinstance(c, str) else None
    except Exception:  # not an answer
        return None


def is_null(o, k):
    """o has the key k and its value is null (JSON's null, not a missing key), as `o.k === null` in js."""
    return k in o and o[k] is None


def check_bundle(bundle, policy):
    checks = []
    facts = {}
    try:
        return _check(bundle, policy, checks, facts)
    except Exception as e:  # malformed beyond the checks
        checks.append(['malformed', 'fail', 'the bundle cannot be read here: ' + repr(e)[:120]])
        return {'verdict': 'FAILED', 'checks': checks, 'facts': facts}


def _check(bundle, policy, checks, facts):
    def add(n, s, d):
        checks.append([n, s, d])

    def done():
        return {'verdict': 'VERIFIED' if all(s in ('pass', 'skip') for _, s, _ in checks) else 'FAILED', 'checks': checks, 'facts': facts}

    mt = policy.get('max_target')
    max_target = int(mt, 16) if isinstance(mt, str) else (mt if whole(mt) or isinstance(mt, int) else X.MAX_TARGET)

    # 1. format
    recs = bundle.get('records') if is_obj(bundle) and isinstance(bundle.get('records'), list) else None
    fmt = None
    if not is_obj(bundle) or bundle.get('format') != BUNDLE_FORMAT:
        fmt = 'not a ' + BUNDLE_FORMAT + ' bundle'
    elif not recs:
        fmt = 'no records'
    else:
        for i, r in enumerate(recs):
            if not (is_obj(r) and r.get('format') == FORMAT and is_hash(r.get('boot')) and whole(r.get('seq')) and r['seq'] >= 0
                    and is_hash(r.get('prev')) and r.get('kind') in KINDS and is_obj(r.get('body')) and is_obj(r.get('sig'))):
                fmt = 'record %d is not a %s record' % (i, FORMAT)
                break
            if canon_hex(r) is None:
                fmt = 'record %d has no canonical bytes' % i
                break
        if not fmt and recs[0]['kind'] != 'boot':
            fmt = 'the first record is not the boot record'
        if not fmt and any(r['boot'] != recs[0]['boot'] for r in recs):
            fmt = 'records of more than one boot'
        if not fmt and any(r['kind'] == 'boot' for r in recs[1:]):
            fmt = 'a second boot record'
    if fmt:
        add('format', 'fail', fmt)
        return done()
    add('format', 'pass', '%d records of boot %s' % (len(recs), recs[0]['boot'][:16]))
    boot = recs[0]
    ks = boot['body'].get('keyset')
    w = boot['body'].get('weights') if is_obj(boot['body'].get('weights')) else {}
    facts['boot'] = boot['boot']

    # 2. attestation
    att = bundle.get('attestation') if is_obj(bundle.get('attestation')) else {}
    payload = None
    nonces = []
    errs = []
    battest = boot['body'].get('attestation')
    if not (is_obj(ks) and isinstance(ks.get('sign'), str) and isinstance(ks.get('kem'), str) and ks.get('suite') == FORMAT and ks.get('kem_suite') == KEM_SUITE):
        errs.append('the boot record has no keyset')
    elif hexsha(YL.canonical(ks)) != boot['boot']:
        errs.append('the boot id is not the hash of the keyset')
    if not isinstance(att.get('gcp'), str):
        errs.append('no token')
    else:
        if not is_obj(battest) or battest.get('token_sha256') != hexsha(att['gcp'].encode('utf-8')):
            errs.append('the token is not the one the boot record names')
        tp = token_payload(att['gcp'])
        iat = tp.get('iat') if is_obj(tp) else None
        v = YE.verify_token(att['gcp'], policy['enclave']['root_pem'], now=iat if whole(iat) else 0)
        errs += v['errors']
        payload = v.get('payload')
        s = YE.summary(payload or {})
        auds = s['aud'] if isinstance(s['aud'], list) else [s['aud']]
        if policy['enclave']['audience'] not in auds:
            errs.append('wrong_audience')
        n = s['eat_nonce']
        nonces = n if isinstance(n, list) else ([n] if isinstance(n, str) else [])
        if NONCE_PREFIX + boot['boot'] not in nonces:
            errs.append('nonce_does_not_name_the_keyset')
        if s['swname'] != 'CONFIDENTIAL_SPACE':
            errs.append('not_confidential_space')
        if s['dbgstat'] != 'disabled-since-boot':
            errs.append('debugging_not_disabled')
        if s['hwmodel'] not in (policy['enclave'].get('hardware') or []):
            errs.append('unknown_hardware')
        if not isinstance(s['support_attributes'], list) or 'STABLE' not in s['support_attributes']:
            errs.append('not_the_stable_production_image')
        if s['image_digest'] not in (policy['enclave'].get('image_digests') or []):
            errs.append('image_not_allowed')
        iat_n = s['iat']
        facts['token'] = {'iat': int(iat_n) if isinstance(iat_n, (int, float)) and not isinstance(iat_n, bool) and iat_n == int(iat_n) else None, 'hwmodel': s['hwmodel'], 'image_digest': s['image_digest']}
    errs = list(dict.fromkeys(errs))
    add('attestation', 'fail' if errs else 'pass', ', '.join(errs) if errs else "Google's token names keyset %s in pinned image %s" % (boot['boot'][:16], facts['token']['image_digest']))

    # 3. evidence
    named = battest.get('evidence_sha256') if is_obj(battest) else None
    if not is_obj(att.get('evidence')):
        add('evidence', 'fail' if policy.get('evidence_required') else 'skip', 'no raw evidence, and the policy requires it' if policy.get('evidence_required') else 'no raw evidence')
    elif named != hexsha(YL.canonical(att['evidence'])):
        add('evidence', 'fail', 'the evidence is not the one the boot record names')
    elif not policy.get('intel') or not payload:
        add('evidence', 'fail', 'no Intel root in the policy, or no token to bind the evidence to')
    else:
        v = YT.verify_evidence_for_token(att['evidence'], payload, policy['intel']['collateral'], base64.b64decode(policy['intel']['root_der_b64']), int(payload['iat']))
        add('evidence', 'pass' if v['ok'] else 'fail', "TD quote to Intel's root, TCB %s" % v['facts'].get('tcb_status') if v['ok'] else ', '.join(v['reasons']))

    # 4. weights
    p = None
    pinned = next((m for m in (policy.get('models') or []) if is_obj(m) and m.get('sha256') == w.get('sha256')), None)
    wn = [x for x in nonces if isinstance(x, str) and x.startswith(WEIGHTS_NONCE_PREFIX)]
    if not is_hash(w.get('sha256')) or not whole(w.get('size')):
        p = 'the boot record names no weights'
    elif not pinned:
        p = 'weights %s are not in the pinned list' % w['sha256'][:16]
    elif pinned.get('size') != w['size']:
        p = 'weights %s: %d bytes, the pinned list says %s' % (w['sha256'][:16], w['size'], pinned.get('size'))
    elif len(wn) != 1 or wn[0] != WEIGHTS_NONCE_PREFIX + w['sha256']:
        p = 'the token names other weights' if wn else 'the token does not name the weights'
    else:
        bad = next((r for r in recs if r['kind'] == 'answer' and r['body'].get('weights_sha256') != w['sha256']), None)
        if bad:
            p = 'record %d names other weights' % bad['seq']
    if not p:
        facts['weights'] = {'name': pinned.get('name'), 'sha256': w['sha256'], 'size': w['size']}
    add('weights', 'fail' if p else 'pass', p or 'weights %s (%s, %d bytes), pinned, named in the token, in every answer' % (pinned.get('name'), w['sha256'][:16], w['size']))

    # 5. signatures
    bad = None
    for r in recs:
        if is_obj(ks) and isinstance(ks.get('sign'), str):
            ok, why = YL.check_sig(without_sig(r), r['sig'], ks['sign'])
        else:
            ok, why = False, 'no keyset'
        if not ok:
            bad = 'record %d: %s' % (r['seq'], why)
            break
    add('signatures', 'fail' if bad else 'pass', bad or "%d records signed by the boot's key" % len(recs))

    # 6. sequence, 7. chain
    skip = next((i for i, r in enumerate(recs) if r['seq'] != i), None)
    add('sequence', 'pass' if skip is None else 'fail', 'seq 0 to %d, none missing' % (len(recs) - 1) if skip is None else 'record %d has seq %d, not %d' % (skip, recs[skip]['seq'], skip))
    brk = 'the boot record does not start the chain' if boot['prev'] != ZERO else None
    for i in range(1, len(recs)):
        if brk:
            break
        if recs[i]['prev'] != record_hash(recs[i - 1]):
            brk = 'record %d does not name the hash of record %d' % (i, i - 1)
    add('chain', 'fail' if brk else 'pass', brk or 'every record names the hash of the one before it')

    # 8. blocks
    prob = None
    last = -1
    floor = facts['token']['iat'] if facts.get('token') and whole(facts['token'].get('iat')) else 0
    for r in recs:
        b = r['body'].get('block')
        if not block_ok(b):
            prob = 'record %d names no block' % r['seq']
            break
        c = X.check_header(b, max_target)
        if not c['ok']:
            prob = 'record %d: %s' % (r['seq'], c['problems'][0])
            break
        if b['height'] < last:
            prob = 'record %d names block %d, older than block %d of an earlier record' % (r['seq'], b['height'], last)
            break
        if c['time'] + SLACK < floor:
            prob = "record %d names block %d of time %d, more than two hours before the token's time %d" % (r['seq'], b['height'], c['time'], floor)
            break
        if r['kind'] == 'boot' and c['time'] > floor + SLACK:
            prob = "the boot record names block %d of time %d, more than two hours after the token's time %d" % (b['height'], c['time'], floor)
            break
        last = b['height']
    add('blocks', 'fail' if prob else 'pass', prob or 'every record names a Bitcoin block, heights %d to %d' % (recs[0]['body']['block']['height'], last))

    # 9. generation
    gen = boot['body'].get('generation')
    gen_sha = None
    if is_obj(gen):
        ch = canon_hex(gen)
        gen_sha = hexsha(bytes.fromhex(ch)) if ch is not None else None
    llama = boot['body'].get('llama')
    largs = llama.get('args') if is_obj(llama) and isinstance(llama.get('args'), list) else None
    p = None
    if not is_obj(gen) or not is_obj(gen.get('request')) or not whole(gen.get('max_tokens_cap')):
        p = 'the boot record names no generation setting'
    elif not (num_eq(gen['request'].get('temperature'), 0) and num_eq(gen['request'].get('top_k'), 1) and whole(gen['request'].get('seed')) and gen['request'].get('cache_prompt') is False):
        p = 'the generation is not greedy with a fixed seed and no prompt cache'
    elif policy.get('generation') and not same(policy['generation'], gen):
        p = 'the generation is not the pinned one'
    elif largs is None or not all(x in largs for x in ('-np', '1', '--no-cache-prompt', '--no-cont-batching')):
        p = 'the server was not started with one slot, no prompt cache and no continuous batching'
    else:
        bad = next((r for r in recs if r['kind'] == 'answer' and r['body'].get('generation_sha256', MISSING) != gen_sha), None)
        if bad:
            p = 'record %d names another generation setting' % bad['seq']
    if not p:
        ti = largs.index('-t') if '-t' in largs else -1
        threads = largs[ti + 1] if 0 <= ti < len(largs) - 1 else '?'
    add('generation', 'fail' if p else 'pass', p or 'temperature 0, top_k 1, seed %d, threads %s, in every answer' % (gen['request']['seed'], threads))

    # 10. answers
    answers = [r for r in recs if r['kind'] == 'answer']
    p = None
    n = 0
    ex = bundle.get('exchanges') if isinstance(bundle.get('exchanges'), list) else []
    by_seq = {}
    for e in ex:
        if is_obj(e) and whole(e.get('seq')):
            if e['seq'] in by_seq:
                p = 'two exchanges for record %d' % e['seq']
                break
            by_seq[e['seq']] = e
    for r in answers:
        if p:
            break
        b = r['body']
        if is_null(b, 'request_sha256'):
            if not (isinstance(b.get('error'), str) and b['error'].startswith('refused: ')):
                p = 'record %d has no request and no refusal' % r['seq']
            continue
        e = by_seq.get(r['seq'])
        if not e:
            p = 'record %d: no exchange in the bundle' % r['seq']
            break
        try:
            q = X.unb64(e.get('request_b64'))
            s = X.unb64(e.get('response_b64'))
        except ValueError:
            p = 'record %d: the exchange is not base64' % r['seq']
            break
        if hexsha(q) != b.get('request_sha256'):
            p = 'record %d: the request bytes do not hash to the record' % r['seq']
            break
        if hexsha(s) != b.get('response_sha256'):
            p = 'record %d: the response bytes do not hash to the record' % r['seq']
            break
        try:
            body = json.loads(q.decode('utf-8'))
        except ValueError:
            p = 'record %d: the request is not JSON' % r['seq']
            break
        if not is_obj(body) or not is_obj(gen) or not is_obj(gen.get('request')) or not whole(gen.get('max_tokens_cap')):
            p = 'record %d: no generation to compare' % r['seq']
            break
        fixed = {k: v for k, v in body.items() if k not in ('messages', 'max_tokens', 'stream')}
        mt_ = b.get('max_tokens')
        if not same(fixed, gen['request']) or body.get('stream') is not False or body.get('max_tokens') != mt_ or not whole(mt_) or isinstance(body.get('max_tokens'), bool) or mt_ > gen['max_tokens_cap']:
            p = 'record %d: the request sent is not the fixed generation setting' % r['seq']
            break
        msgs = body.get('messages')
        if not isinstance(msgs, list) or not msgs or not is_obj(msgs[0]) or msgs[0].get('role') != 'system':
            p = 'record %d: the request does not start with a system message' % r['seq']
            break
        t = output_text(s)
        want = None if t is None else hexsha(t.encode('utf-8'))
        if want != b.get('output_sha256', MISSING):
            p = 'record %d: the output text does not hash to the record' % r['seq']
            break
        if is_null(b, 'error') != (b.get('status') == 200 and t is not None):
            p = 'record %d: status and error disagree' % r['seq']
            break
        n += 1
    if not p and any(not is_obj(e) or not any(r['seq'] == e.get('seq') for r in answers) for e in ex):
        p = 'an exchange that no answer record names'
    add('answers', 'fail' if p else 'pass', p or '%d answers: request and response bytes match their records, every request is the fixed setting' % n)
    facts['answers'] = len(answers)

    # 11. complete
    jobs = [r for r in recs if r['kind'] == 'job']
    ends = [r for r in recs if r['kind'] == 'end']
    if not jobs:
        if len(ends) == 1 and ends[0] is recs[-1] and ends[0]['body'].get('answers') == len(answers):
            st = ['skip', 'no job; the boot ended after %d answers' % len(answers)]
        elif ends:
            st = ['fail', 'the end record does not close the records or count them']
        else:
            st = ['skip', 'no job and no end record: more answers of this boot may exist']
    elif len(jobs) > 1:
        st = ['fail', 'more than one job record']
    elif len(ends) != 1 or ends[0] is not recs[-1]:
        st = ['fail', 'the job has no end record closing the records']
    else:
        jr = jobs[0]
        job = None
        job_sha = None
        try:
            jb = X.unb64(bundle.get('job_b64'))
            job_sha = hexsha(jb)
            job = json.loads(jb.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            job = None
        after = [r for r in recs if r['seq'] > jr['seq'] and r['kind'] == 'answer']
        if any(r['kind'] == 'answer' and r['seq'] < jr['seq'] for r in recs):
            st = ['fail', 'answers before the job record']
        elif not is_obj(job) or job.get('format') != JOB_FORMAT or not isinstance(job.get('items'), list) or not all(is_obj(x) for x in job['items']):
            st = ['fail', 'the bundle carries no job']
        elif job_sha != jr['body'].get('job_sha256'):
            st = ['fail', 'the job is not the one the job record names']
        elif isinstance(policy.get('jobs'), list) and not any(is_obj(x) and x.get('sha256') == job_sha for x in policy['jobs']):
            st = ['fail', 'job %s is not in the pinned list' % job_sha[:16]]
        elif jr['body'].get('items') != len(job['items']) or len(after) != len(job['items']) or any(r['body'].get('item') != job['items'][i].get('id') for i, r in enumerate(after)):
            st = ['fail', "the answers are not the job's items, each once, in order"]
        elif ends[0]['body'].get('answers') != len(answers) or ends[0]['body'].get('job_seq') != jr['seq']:
            st = ['fail', 'the end record does not count the job']
        else:
            msgs_bad = None
            for i, r in enumerate(after):
                if is_null(r['body'], 'request_sha256'):
                    continue
                e = next((x for x in ex if is_obj(x) and x.get('seq') == r['seq']), None)
                try:
                    q = json.loads(X.unb64(e.get('request_b64')).decode('utf-8'))
                    if not same(q.get('messages'), job['items'][i].get('messages')):
                        msgs_bad = r
                        break
                except Exception:  # unreadable
                    msgs_bad = r
                    break
            errs_n = len([r for r in after if not is_null(r['body'], 'error')])
            if msgs_bad:
                st = ['fail', 'record %d does not ask its item' % msgs_bad['seq']]
            elif errs_n:
                st = ['fail', '%d of %d items have no answer' % (errs_n, len(after))]
            else:
                st = ['pass', 'all %d items of job %s answered once, in order' % (len(after), jr['body']['job_sha256'][:16])]
    add('complete', st[0], st[1])
    return done()


def main(argv):
    if len(argv) != 4 or argv[1] != 'check':
        print(__doc__)
        return 2
    with open(argv[2], encoding='utf-8') as f:
        bundle = json.load(f)
    with open(argv[3], encoding='utf-8') as f:
        policy = json.load(f)
    r = check_bundle(bundle, policy)
    for n, s, d in r['checks']:
        print('%-12s %-5s %s' % (n, s, d))
    print(r['verdict'])
    return 0 if r['verdict'] == 'VERIFIED' else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
