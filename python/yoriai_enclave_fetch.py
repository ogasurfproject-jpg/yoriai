#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""YORIAI enclave fetch (draft, yoriai-enclave-fetch-v1): the checker of the records an enclave signs when it calls a
model provider itself. Standard library only, with the public repo's python/ (yoriai_log, yoriai_enclave,
afterai_core) and the raw TDX evidence checker (yoriai_tdx, WITNESS.md section 13). Twin of js/enclave_fetch.js:
the same checks, in the same order, with the same statuses. Written new for YORIAI (Yakumo Co., Ltd.).

    python3 yoriai_enclave_fetch.py check BUNDLE.json POLICY.json

ends with WHOLE_RUN_VERIFIED, WHOLE_RUN_PENDING, RECORDS_VERIFIED or FAILED."""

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

FORMAT = 'yoriai-enclave-fetch-v1'
BUNDLE_FORMAT = 'yoriai-enclave-fetch-bundle-v1'
QUESTIONS_FORMAT = 'yoriai-question-bundle-v1'
SELECT_METHOD = 'yoriai-enclave-select-v1'
NONCE_PREFIX = 'yoriai_keyset:'
KEM_SUITE = 'X25519-HKDF-SHA256-ChaCha20Poly1305'
ZERO = '0' * 64
SLACK = 7200
PLAN_FORMAT = 'yoriai-question-plan-v1'
# A plan counts only when a pinned witness cosigned a checkpoint holding it this long before the selection block's own
# time: a block's time may be up to two hours ahead of the time it was mined (Bitcoin's MAX_FUTURE_BLOCK_TIME, 7200 s),
# and ten minutes are left for the witness's clock. ENCLAVE_FETCH.md, section 6, plan_logged.
PLAN_BEFORE = 7200 + 600
HASH = re.compile(r'[0-9a-f]{64}')
KINDS = ('boot', 'run_start', 'run_open', 'call', 'run_end')
SECRET_HEADERS = ('authorization', 'x-api-key', 'x-goog-api-key', 'cookie', 'proxy-authorization', 'api-key')
KEY_PATTERNS = [re.compile(r'sk-ant-[A-Za-z0-9_-]{16,}'), re.compile(r'sk-(?:proj-)?[A-Za-z0-9_-]{20,}'),
                re.compile(r'AIza[0-9A-Za-z_-]{30,}'), re.compile(r'xai-[A-Za-z0-9]{20,}'),
                re.compile(r'Bearer\s+[A-Za-z0-9._~+/=-]{16,}', re.I)]
RECORD_CHECKS = ('format', 'attestation', 'evidence', 'signatures', 'sequence', 'chain', 'no_key', 'blocks', 'tls',
                 'sct', 'run', 'start_logged')


def is_obj(x):
    return isinstance(x, dict)


def whole(x):
    return isinstance(x, int) and not isinstance(x, bool) and 0 <= x <= 2 ** 53 - 1


def hexsha(b):
    return hashlib.sha256(b).hexdigest()


def record_hash(r):
    return hexsha(YL.canonical(r))


def keyset_hash(ks):
    return hexsha(YL.canonical(ks))


def without_sig(r):
    return {k: v for k, v in r.items() if k != 'sig'}


def log_entry(phase, record):
    return {'log': 'yoriai-log-v1', 'kind': 'enclave-fetch', 'phase': phase, 'boot': record['boot'], 'seq': record['seq'],
            'record_sha256': record_hash(record)}


def block_time(block):
    return int.from_bytes(bytes.fromhex(block['header'])[68:72], 'little')


def check_plan_log(bundle, run, starts, policy):
    """plan_logged: the plan the run follows was in the log, under a checkpoint a pinned witness cosigned PLAN_BEFORE
    seconds or more before the selection block's time, and every plan in the log before the run's start whose selection
    block is not after this run's was started. Returns (status, detail, plans)."""
    pl = bundle.get('plan_log')
    rp = run['start']['body']['plan']
    sb = run['start']['body']['selection_block']
    lg = policy.get('log') or {}
    keys = lg.get('plan_keys') or []
    need = lg.get('min_cosigners') or 1
    if not is_obj(pl):
        return 'fail', 'the bundle carries no plan log: nothing shows the plan was public before its selection block', []
    plan, sig, entries, notes = pl.get('plan'), pl.get('sig'), pl.get('entries'), pl.get('checkpoints')
    if not (is_obj(plan) and plan.get('format') == PLAN_FORMAT and set(plan) <= {'format', 'bundle_sha256', 'selection', 'note'}
            and is_obj(plan.get('selection')) and is_obj(sig)):
        return 'fail', 'the plan log holds no %s plan with its signature' % PLAN_FORMAT, []
    if plan.get('bundle_sha256') != rp.get('bundle_sha256') or canonical_text(plan['selection']) != canonical_text(rp.get('selection')):
        return 'fail', 'the logged plan is not the plan the run started with', []
    if sig.get('public_key') not in keys:
        return 'fail', 'the plan is not signed by a pinned plan key', []
    ok, why = YL.check_sig(plan, sig)
    if not ok:
        return 'fail', "the plan's signature: " + why, []
    if not (isinstance(entries, list) and entries and all(is_obj(e) for e in entries) and isinstance(notes, list) and notes):
        return 'fail', 'the plan log carries no entries of the log or no checkpoints', []
    leaves = [YL.leaf_hash(e) for e in entries]
    cps = []
    for nt in notes:
        cs = YL.check_checkpoint(nt, lg['vkey'], lg['witnesses'], lg['origin'])
        if not cs['ok']:
            return 'fail', 'a checkpoint of the plan log: ' + cs['why'], []
        if not (1 <= cs['size'] <= len(entries)) or YL.mth(leaves[:cs['size']]) != cs['root']:
            return 'fail', 'the entries of the plan log are not the log of the checkpoint of size %d' % cs['size'], []
        cps.append(cs)
    if max(c['size'] for c in cps) != len(entries):
        return 'fail', 'no checkpoint covers all %d entries of the plan log' % len(entries), []
    entry = {'log': 'yoriai-log-v1', 'kind': 'question-plan', 'plan_sha256': hexsha(YL.canonical(plan)),
             'bundle_sha256': plan['bundle_sha256'], 'selection': plan['selection'], 'signer': sig.get('kid')}
    canon = [YL.canonical(e) for e in entries]
    try:
        p = canon.index(YL.canonical(entry))
        s_ix = canon.index(YL.canonical(log_entry('start', run['start'])))
    except ValueError:
        return 'fail', 'the plan entry or the run\'s start entry is not in the plan log', []
    if s_ix < p:
        return 'fail', 'the run started before its plan was in the log', []
    t_h = block_time(sb)
    best = None
    for c in cps:
        if c['size'] > p:
            early = [x for x in c['cosigners'] if x['time'] + PLAN_BEFORE <= t_h]
            if len(early) >= need and (best is None or early[0]['time'] < best[1]['time']):
                best = (c, early[0])
    if best is None:
        return 'fail', 'no checkpoint holding the plan (index %d) was cosigned %d s or more before block %d (time %d): it may have been chosen after the block' % (
            p, PLAN_BEFORE, sb['height'], t_h), []
    started = {}
    for r in starts:
        try:
            started[record_hash(r)] = r
        except Exception:  # noqa: BLE001 - an unreadable record starts nothing
            pass
    logged_starts = {e.get('record_sha256') for e in entries[:len(entries)] if e.get('kind') == 'enclave-fetch' and e.get('phase') == 'start'}
    plans = []
    for i, e in enumerate(entries[:s_ix]):
        if e.get('kind') != 'question-plan' or not is_obj(e.get('selection')) or not whole(e['selection'].get('height')):
            continue
        if e['selection']['height'] > sb['height']:
            continue
        runs_ = [h for h, r in started.items() if h in logged_starts and is_obj(r.get('body')) and is_obj(r['body'].get('plan'))
                 and r['body']['plan'].get('bundle_sha256') == e.get('bundle_sha256')
                 and canonical_text(r['body']['plan'].get('selection')) == canonical_text(e['selection'])]
        plans.append({'index': i, 'plan_sha256': e.get('plan_sha256'), 'height': e['selection']['height'], 'k': e['selection'].get('k'),
                      'signer': e.get('signer'), 'started': len(runs_)})
    unrun = [x for x in plans if not x['started']]
    if unrun:
        u = unrun[0]
        return 'fail', 'the plan at index %d (selection block %d, k %s) is in the log before this run and was never started: a plan may have been dropped after its block' % (
            u['index'], u['height'], u['k']), plans
    c, w = best
    return 'pass', 'plan %s in the log at index %d, cosigned by %s at %d, %d s before block %d; %d plan(s) up to this run, every one started' % (
        entry['plan_sha256'][:16], p, w['name'], w['time'], t_h - w['time'], sb['height'], len(plans)), plans


def select_questions(ids, block_hash, k):
    scored = sorted((hexsha((SELECT_METHOD + '\n' + block_hash + '\n' + i).encode('utf-8')), i) for i in ids)
    return [i for _, i in scored[:k]]


def strings(v, out=None):
    out = [] if out is None else out
    if isinstance(v, str):
        out.append(v)
    elif isinstance(v, list):
        for x in v:
            strings(x, out)
    elif isinstance(v, dict):
        for k, x in v.items():
            out.append(k)
            strings(x, out)
    return out


def request_text(req):
    return X.unb64(req['body_b64']).decode('utf-8')


def asks_question(body_text, text):
    try:
        return isinstance(text, str) and len(text) > 0 and any(text in x for x in strings(json.loads(body_text)))
    except (ValueError, TypeError):
        return False


def block_ok(b):
    return is_obj(b) and whole(b.get('height')) and isinstance(b.get('hash'), str) and HASH.fullmatch(b['hash']) is not None and isinstance(b.get('header'), str)


def canonical_text(v):
    try:
        return YL.canonical(v).hex()
    except Exception:  # noqa: BLE001
        return None


def q_ok_of(qb):
    return (is_obj(qb) and qb.get('format') == QUESTIONS_FORMAT and isinstance(qb.get('questions'), list)
            and all(is_obj(q) and isinstance(q.get('id'), str) and isinstance(q.get('text'), str) and q['text'] for q in qb['questions'])
            and len({q['id'] for q in qb['questions']}) == len(qb['questions']))


def token_payload(t):
    try:
        p = t.split('.')[1]
        return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)).decode('utf-8'))
    except (ValueError, IndexError, AttributeError):
        return None


def check_bundle(bundle, policy):
    state = {'checks': [], 'facts': {}}
    try:
        return _check_bundle(bundle, policy, state)
    except Exception as e:  # noqa: BLE001 - a bundle that cannot be read is one answer
        state['checks'].append(['malformed', 'fail', 'the bundle cannot be read here: %s' % str(e)[:120]])
        return {'verdict': 'FAILED', 'checks': state['checks'], 'facts': state['facts']}


def _check_bundle(bundle, policy, state):
    checks, facts = state['checks'], state['facts']

    def add(name, status, detail):
        checks.append([name, status, detail])

    def done():
        records_ok = all(s in ('pass', 'skip') for n, s, _ in checks if n in RECORD_CHECKS)
        allok = all(s in ('pass', 'skip') for _, s, _ in checks)
        pending = not allok and all(s != 'fail' for _, s, _ in checks)
        verdict = 'WHOLE_RUN_VERIFIED' if allok else ('WHOLE_RUN_PENDING' if records_ok and pending else ('RECORDS_VERIFIED' if records_ok else 'FAILED'))
        return {'verdict': verdict, 'checks': checks, 'facts': facts}

    mt = policy.get('max_target')
    max_target = int(mt, 16) if isinstance(mt, str) else (mt if isinstance(mt, int) else X.MAX_TARGET)

    # 1. format
    recs = bundle.get('records') if is_obj(bundle) and isinstance(bundle.get('records'), list) else None
    fmt = []
    if not is_obj(bundle) or bundle.get('format') != BUNDLE_FORMAT:
        fmt.append('not a bundle')
    elif not recs:
        fmt.append('no records')
    else:
        for i, r in enumerate(recs):
            if not (is_obj(r) and r.get('format') == FORMAT and isinstance(r.get('boot'), str) and HASH.fullmatch(r['boot'])
                    and whole(r.get('seq')) and isinstance(r.get('prev'), str) and HASH.fullmatch(r['prev'])
                    and r.get('kind') in KINDS and is_obj(r.get('body')) and is_obj(r.get('sig'))):
                fmt.append('record %d is not a record' % i)
            else:
                try:
                    YL.canonical(r)
                except Exception:  # noqa: BLE001
                    fmt.append('record %d has no canonical bytes' % i)
        if not fmt and recs[0]['kind'] != 'boot':
            fmt.append('the first record is not the boot record')
        if not fmt and any(r['boot'] != recs[0]['boot'] for r in recs):
            fmt.append('records of more than one boot')
    if fmt:
        add('format', 'fail', fmt[0])
        return done()
    add('format', 'pass', '%d records of boot %s' % (len(recs), recs[0]['boot'][:16]))
    boot = recs[0]
    ks = boot['body'].get('keyset')
    facts['boot'] = boot['boot']

    # 2. attestation
    att = bundle.get('attestation') if is_obj(bundle.get('attestation')) else {}
    payload = None
    errs = []
    if not (is_obj(ks) and isinstance(ks.get('sign'), str) and isinstance(ks.get('kem'), str) and ks.get('suite') == FORMAT and ks.get('kem_suite') == KEM_SUITE):
        errs.append('the boot record has no keyset')
    elif keyset_hash(ks) != boot['boot']:
        errs.append('the boot id is not the hash of the keyset')
    battest = boot['body'].get('attestation')
    if not isinstance(att.get('gcp'), str):
        errs.append('no token')
    else:
        tok_hash = hexsha(att['gcp'].encode('utf-8'))
        if not is_obj(battest) or battest.get('token_sha256') != tok_hash:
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
    add('attestation', 'fail' if errs else 'pass', ', '.join(errs) if errs else "Google's token names keyset %s in image %s" % (boot['boot'][:16], facts['token']['image_digest']))

    # 3. evidence
    named = battest.get('evidence_sha256') if is_obj(battest) else None
    if not is_obj(att.get('evidence')):
        if policy.get('evidence_required'):
            add('evidence', 'fail', 'no raw evidence, and the policy requires it')
        else:
            add('evidence', 'skip', 'no raw evidence')
    elif named != hexsha(YL.canonical(att['evidence'])):
        add('evidence', 'fail', 'the evidence is not the one the boot record names')
    elif not policy.get('intel') or not payload:
        add('evidence', 'fail', 'no Intel root in the policy, or no token to bind the evidence to')
    else:
        v = YT.verify_evidence_for_token(att['evidence'], payload, policy['intel']['collateral'], base64.b64decode(policy['intel']['root_der_b64']), int(payload['iat']))
        add('evidence', 'pass' if v['ok'] else 'fail', "TD quote to Intel's root, TCB %s" % v['facts'].get('tcb_status') if v['ok'] else ', '.join(v['reasons']))

    # 4. signatures
    bad = None
    for r in recs:
        ok, why = YL.check_sig(without_sig(r), r['sig'], ks['sign']) if is_obj(ks) and isinstance(ks.get('sign'), str) else (False, 'no keyset')
        if not ok:
            bad = 'record %d: %s' % (r['seq'], why)
            break
    add('signatures', 'fail' if bad else 'pass', bad or "%d records signed by the boot's key" % len(recs))

    # 5. sequence, 6. chain
    skip = next((i for i, r in enumerate(recs) if r['seq'] != i), None)
    add('sequence', 'pass' if skip is None else 'fail', 'seq 0 to %d, none missing' % (len(recs) - 1) if skip is None else 'record %d has seq %d, not %d' % (skip, recs[skip]['seq'], skip))
    brk = None
    if boot['prev'] != ZERO:
        brk = 'the boot record does not start the chain'
    for i in range(1, len(recs)):
        if brk:
            break
        if recs[i]['prev'] != record_hash(recs[i - 1]):
            brk = 'record %d does not name the hash of record %d' % (i, i - 1)
    add('chain', 'fail' if brk else 'pass', brk or 'every record names the hash of the one before it')

    # 7. no key
    leak = None
    for r in recs:
        if r['kind'] == 'call' and is_obj(r['body'].get('request')):
            req = r['body']['request']
            for h in req.get('headers') if isinstance(req.get('headers'), list) else []:
                if isinstance(h, list) and h and isinstance(h[0], str) and h[0].lower() in SECRET_HEADERS:
                    leak = 'record %d keeps the header %s' % (r['seq'], h[0])
            text = ''
            try:
                text = request_text(req)
            except (ValueError, KeyError, TypeError, UnicodeDecodeError):
                leak = leak or 'record %d: the request body is not UTF-8 base64' % r['seq']
            for p in KEY_PATTERNS:
                if not leak and p.search(text):
                    leak = 'record %d: the request body holds a string shaped like an API key' % r['seq']
        for s in strings(r):
            for p in KEY_PATTERNS:
                if not leak and p.search(s):
                    leak = 'record %d holds a string shaped like an API key' % r['seq']
        if leak:
            break
    add('no_key', 'fail' if leak else 'pass', leak or 'no key header and nothing shaped like a key in any record')

    # 8. blocks
    prob = None
    last = -1
    floor = facts['token']['iat'] if is_obj(facts.get('token')) and whole(facts['token'].get('iat')) else 0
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
            prob = 'record %d names block %d, more than two hours before a time the enclave had already seen' % (r['seq'], b['height'])
            break
        if r['kind'] == 'boot' and c['time'] > floor + SLACK:
            prob = "the boot record names a block more than two hours after the token's time"
            break
        last = b['height']
        if r['kind'] == 'run_open' and is_obj(r['body'].get('log')):
            cs = YL.check_checkpoint(r['body']['log'].get('checkpoint'), policy['log']['vkey'], policy['log']['witnesses'], policy['log']['origin'])
            if cs['ok']:
                for x in cs['cosigners']:
                    floor = max(floor, x['time'])
    add('blocks', 'fail' if prob else 'pass', prob or 'every record names a Bitcoin block, heights %d to %d' % (recs[0]['body']['block']['height'], last))

    # 9. tls, 10. sct
    logs = X.log_index(policy['ct']['log_list'])
    calls = [r for r in recs if r['kind'] == 'call']
    tls_prob = sct_prob = None
    n = 0
    ops = set()
    min_scts = policy['ct'].get('min_scts') or 2
    for r in calls:
        q, t = r['body'].get('request'), r['body'].get('tls')
        prov = policy['providers'].get(r['body'].get('provider')) if isinstance(r['body'].get('provider'), str) else None
        if not prov:
            tls_prob = 'record %d: provider not in the policy' % r['seq']
            break
        if not (is_obj(q) and q.get('method') == 'POST' and q.get('host') == prov['host'] and q.get('path') == prov['path'] and q.get('key_header') == prov['key_header']):
            tls_prob = 'record %d: the request is not to %s%s' % (r['seq'], prov['host'], prov['path'])
            break
        if r['body'].get('sent') is not True:
            continue
        if not (is_obj(t) and t.get('servername') == prov['host'] and t.get('version') in ('TLSv1.2', 'TLSv1.3')
                and isinstance(t.get('chain_der_b64'), list) and len(t['chain_der_b64']) >= 2 and all(isinstance(x, str) for x in t['chain_der_b64'])):
            tls_prob = 'record %d: no TLS session to %s with a chain of two or more certificates' % (r['seq'], prov['host'])
            break
        try:
            certs = [X.Cert(X.unb64(x)) for x in t['chain_der_b64']]
        except (ValueError, IndexError, TypeError, UnicodeDecodeError):
            tls_prob = 'record %d: a certificate cannot be read' % r['seq']
            break
        leaf = certs[0]
        time_ = X.check_header(r['body']['block'], max_target).get('time') if block_ok(r['body'].get('block')) else None
        if not whole(time_):
            tls_prob = 'record %d: its block cannot be read' % r['seq']
            break
        if not X.host_matches(leaf.san, prov['host']):
            tls_prob = 'record %d: the certificate is not for %s' % (r['seq'], prov['host'])
            break
        chain_ok = True
        for i in range(len(certs) - 1):
            if certs[i].issuer != certs[i + 1].subject or not certs[i + 1].ca or not X.verify_with_spki(certs[i + 1].spki, certs[i].sig_oid, certs[i].tbs_bytes, certs[i].signature):
                chain_ok = False
        if not chain_ok:
            tls_prob = 'record %d: a certificate of the chain is not signed by the next one' % r['seq']
            break
        if leaf.not_before > time_ + SLACK or leaf.not_after + SLACK < time_:
            tls_prob = 'record %d: the certificate was not valid at the time of its block' % r['seq']
            break
        n += 1
        if not sct_prob:
            s = X.check_scts(leaf, certs[1], logs)
            if len(s['valid']) < min_scts:
                sct_prob = 'record %d: %d valid SCTs from distinct listed logs, %d needed' % (r['seq'], len(s['valid']), min_scts)
            else:
                ops.update(v['operator'] for v in s['valid'])
    add('tls', 'fail' if tls_prob else 'pass', tls_prob or "%d TLS sessions to the provider's host, chains signed link by link, certificates valid at their blocks" % n)
    add('sct', 'fail' if (sct_prob or tls_prob) else 'pass', sct_prob or ('not checked: tls failed' if tls_prob else 'every certificate has %d or more SCTs from distinct logs of the pinned list (operators: %s)' % (min_scts, ', '.join(sorted(ops)))))

    # 11. run structure
    runs = []
    prob = None
    cur = None
    for r in recs[1:]:
        b = r['body']
        if r['kind'] == 'boot':
            prob = 'record %d is a second boot record' % r['seq']
            break
        if r['kind'] == 'run_start':
            if cur:
                prob = 'record %d starts a run while another is open' % r['seq']
                break
            if not (isinstance(b.get('run'), str) and re.fullmatch(r'[0-9a-f]{32}', b['run']) and is_obj(b.get('plan')) and isinstance(b.get('selected'), list) and block_ok(b.get('selection_block'))):
                prob = 'record %d: a run start without run, plan, selected and selection block' % r['seq']
                break
            cur = {'id': b['run'], 'start': r, 'open': None, 'calls': [], 'end': None}
            runs.append(cur)
            continue
        if not cur or b.get('run') != cur['id']:
            prob = 'record %d (%s) is outside an open run' % (r['seq'], r['kind'])
            break
        if r['kind'] == 'run_open':
            if cur['open'] or cur['calls']:
                prob = 'record %d: a second run_open' % r['seq']
                break
            if b.get('start_seq') != cur['start']['seq'] or b.get('start_hash') != record_hash(cur['start']):
                prob = 'record %d: run_open does not name its run_start' % r['seq']
                break
            cur['open'] = r
        elif r['kind'] == 'call':
            if not cur['open']:
                prob = "record %d: a call before the run's start was logged" % r['seq']
                break
            if b.get('call_no') != len(cur['calls']):
                prob = 'record %d: call number %s, not %d' % (r['seq'], b.get('call_no'), len(cur['calls']))
                break
            if b.get('question_id') not in cur['start']['body']['selected']:
                prob = 'record %d: a question that was not selected' % r['seq']
                break
            if b.get('provider') != cur['start']['body']['plan'].get('provider'):
                prob = "record %d: another provider than the plan's" % r['seq']
                break
            cur['calls'].append(r)
        elif r['kind'] == 'run_end':
            if b.get('start_seq') != cur['start']['seq'] or b.get('calls') != len(cur['calls']) or not isinstance(b.get('complete'), bool):
                prob = 'record %d: run_end does not count its run' % r['seq']
                break
            answered = {c['body']['question_id'] for c in cur['calls'] if c['body'].get('sent') is True and c['body'].get('error', 'missing') is None}
            allq = all(q in answered for q in cur['start']['body']['selected'])
            if b['complete'] != allq:
                prob = 'record %d: run_end says complete %s, the calls say %s' % (r['seq'], b['complete'], allq)
                break
            cur['end'] = r
            cur = None
    if not prob and not runs:
        prob = 'no run in the records'
    add('run', 'fail' if prob else 'pass', prob or '; '.join('run %s: %d calls' % (x['id'][:8], len(x['calls'])) for x in runs))

    def proof_check(proof, record, phase):
        if not is_obj(proof):
            return 'pending', 'no proof'
        want = log_entry(phase, record)
        try:
            same = is_obj(proof.get('entry')) and YL.canonical(proof['entry']) == YL.canonical(want)
        except Exception:  # noqa: BLE001
            same = False
        if not same:
            return 'fail', 'the log entry is not the %s entry of record %d' % (phase, record['seq'])
        cs = YL.check_checkpoint(proof.get('checkpoint'), policy['log']['vkey'], policy['log']['witnesses'], policy['log']['origin'])
        if not cs['ok']:
            return 'fail', 'the checkpoint: ' + cs['why']
        try:
            incl = (proof.get('size') == cs['size'] and whole(proof.get('index')) and isinstance(proof.get('path'), list)
                    and all(isinstance(x, str) and HASH.fullmatch(x) for x in proof['path'])
                    and YL.verify_inclusion(proof['index'], proof['size'], YL.leaf_hash(proof['entry']), [bytes.fromhex(x) for x in proof['path']], cs['root']))
        except (ValueError, TypeError):
            incl = False
        if not incl:
            return 'fail', 'the entry is not in the checkpoint of size %d' % cs['size']
        need = policy['log'].get('min_cosigners') or 1
        if len(cs['cosigners']) < need:
            return 'pending', 'in the log at index %d, but %d pinned cosignature(s), %d needed' % (proof['index'], len(cs['cosigners']), need)
        return 'pass', 'in the log at index %d, checkpoint of size %d cosigned by %s' % (proof['index'], cs['size'], ', '.join(x['name'] for x in cs['cosigners']))

    # 12. start logged
    st = ('pass', '')
    parts = []
    for x in runs:
        if not x['open']:
            if x['calls'] or x['end']:
                st = ('fail', 'run %s has no run_open' % x['id'][:8])
            else:
                parts.append('run %s: start not yet confirmed' % x['id'][:8])
            continue
        s, d = proof_check(x['open']['body'].get('log'), x['start'], 'start')
        if s != 'pass':
            st = ('fail', 'run %s: the enclave went on without a cosigned proof: %s' % (x['id'][:8], d))
            break
        parts.append('run %s: %s' % (x['id'][:8], d))
    add('start_logged', st[0], '; '.join(parts) if st[0] == 'pass' else st[1])

    run = (runs[0] if len(runs) == 1 else None) if 'run' not in bundle else next((x for x in runs if x['id'] == bundle['run']), None)
    if not run:
        add('whole_run', 'fail', 'the bundle does not name one run of the records')
        return done()
    plan = run['start']['body']['plan']
    qb = bundle.get('questions')

    # 13. anchor
    q_ok = q_ok_of(qb)
    if not q_ok:
        st = ('fail', 'the bundle carries no question bundle')
    elif hexsha(YL.canonical(qb)) != plan.get('bundle_sha256') or run['start']['body'].get('bundle_sha256') != plan.get('bundle_sha256'):
        st = ('fail', 'the question bundle is not the one the plan names')
    elif not is_obj(plan.get('bundle_anchor')) or not block_ok(plan['bundle_anchor'].get('block')):
        st = ('fail', 'the plan has no Bitcoin anchor of the question bundle')
    else:
        ab = plan['bundle_anchor']['block']
        try:
            digest, node = YL.ots_parse_file(X.unb64(plan['bundle_anchor']['ots_b64']))
            hc = X.check_header(ab, max_target)
            root = ab['header'][72:136]
            if digest.hex() != plan['bundle_sha256']:
                st = ('fail', 'the timestamp is of another digest')
            elif not hc['ok']:
                st = ('fail', 'the anchor block: ' + hc['problems'][0])
            elif not any(k == 'bitcoin' and h == ab['height'] and msg.hex() == root for k, h, msg in YL.ots_walk(node)):
                st = ('fail', 'the timestamp does not lead to the merkle root of block %d' % ab['height'])
            elif not ab['height'] < plan['selection']['height']:
                st = ('fail', 'the anchor block is not before the selection block')
            else:
                st = ('pass', 'question bundle %s in Bitcoin block %d, before selection block %d' % (plan['bundle_sha256'][:16], ab['height'], plan['selection']['height']))
        except Exception as e:  # noqa: BLE001 - an unreadable proof is one answer
            st = ('fail', 'the timestamp cannot be read: %s' % str(e)[:80])
    add('anchor', st[0], st[1])

    # 14. selection
    sb = run['start']['body']['selection_block']
    s = plan.get('selection')
    if not q_ok:
        st = ('fail', 'the bundle carries no question bundle')
    elif not block_ok(run['start']['body'].get('block')):
        st = ('fail', 'the run start names no block')
    elif not (is_obj(s) and s.get('method') == SELECT_METHOD and whole(s.get('k')) and s['k'] >= 1 and whole(s.get('height'))):
        st = ('fail', 'the plan names no selection')
    elif canonical_text(qb.get('selection')) != canonical_text(s):
        st = ('fail', 'the selection is not the one fixed in the anchored question bundle')
    elif sb['height'] != s['height'] or not X.check_header(sb, max_target)['ok']:
        st = ('fail', 'the selection block is not a valid block %d' % s['height'])
    elif run['start']['body']['block']['height'] < s['height']:
        st = ('fail', 'the run started before its selection block')
    elif not is_obj(qb) or not isinstance(qb.get('questions'), list) or s['k'] > len(qb['questions']):
        st = ('fail', 'more questions to select than the bundle holds')
    else:
        want = select_questions([q['id'] for q in qb['questions']], sb['hash'], s['k'])
        if want != run['start']['body']['selected']:
            st = ('fail', 'the selected questions are not those block %d selects' % s['height'])
        else:
            texts = {q['id']: q['text'] for q in qb['questions']}
            badc = None
            for c in run['calls']:
                try:
                    okq = asks_question(request_text(c['body']['request']), texts.get(c['body']['question_id']))
                except (ValueError, KeyError, TypeError, UnicodeDecodeError):
                    okq = False
                if not okq:
                    badc = c
                    break
            st = ('fail', 'record %d does not ask its question' % badc['seq']) if badc else ('pass', '%d of %d questions selected by block %d, every call asks its question' % (s['k'], len(qb['questions']), s['height']))
    add('selection', st[0], st[1])

    # 15. plan logged
    if st[0] != 'pass':
        add('plan_logged', 'fail', 'not checked: the selection does not hold')
    else:
        s_, d, facts['plans'] = check_plan_log(bundle, run, [x['start'] for x in runs] + [r for r in ((bundle.get('plan_log') or {}).get('starts') or []) if is_obj(r)], policy)
        add('plan_logged', s_, d)

    # 16. end logged, 17. complete
    if not run['end']:
        add('end_logged', 'fail', 'the run has no run_end in the records')
        add('complete', 'fail', 'the run did not end')
    else:
        s_, d = proof_check(bundle.get('end_proof'), run['end'], 'end')
        add('end_logged', s_, d)
        per = {}
        for c in run['calls']:
            per[c['body']['question_id']] = per.get(c['body']['question_id'], 0) + 1
        facts['calls'] = len(run['calls'])
        facts['retries'] = sum(v - 1 for v in per.values())
        add('complete', 'pass' if run['end']['body']['complete'] else 'fail', '%d calls for %d selected questions, %d repeated, %d failed' % (
            len(run['calls']), len(run['start']['body']['selected']), facts['retries'], sum(1 for c in run['calls'] if c['body'].get('error', 'missing') is not None)))
    return done()


def main(argv):
    if len(argv) != 4 or argv[1] != 'check':
        print(__doc__)
        return 2
    with open(argv[2], encoding='utf-8') as f:
        bundle = json.load(f)
    with open(argv[3], encoding='utf-8') as f:
        policy = json.load(f)
    res = check_bundle(bundle, policy)
    for name, status, detail in res['checks']:
        print('%-13s %-7s %s' % (name, status, detail))
    print(res['verdict'])
    return 0 if res['verdict'] in ('WHOLE_RUN_VERIFIED', 'RECORDS_VERIFIED', 'WHOLE_RUN_PENDING') else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
