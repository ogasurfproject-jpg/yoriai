#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""YORIAI enclave fetch (draft, yoriai-enclave-fetch-v1): the checker of the records an enclave signs when it calls a
model provider itself. Standard library only, with the public repo's python/ (yoriai_log, yoriai_enclave,
afterai_core) and the raw TDX evidence checker (yoriai_tdx, WITNESS.md section 13). Twin of js/enclave_fetch.js:
the same checks, in the same order, with the same statuses. Written new for YORIAI (Yakumo Co., Ltd.).

    python3 yoriai_enclave_fetch.py check BUNDLE.json POLICY.json

ends with WHOLE_RUN_VERIFIED, WHOLE_RUN_PENDING, RECORDS_VERIFIED or FAILED.

    python3 yoriai_enclave_fetch.py votes BUNDLE.json POLICY.json DEFINITION.json

prints, as JSON, the votes of a WHOLE_RUN_VERIFIED bundle and every missing vote with its reason (ENCLAVE_FETCH.md
section 7, Counting the votes; python/yoriai_enclave_answer.py, bundle_votes). DEFINITION.json is the election file
of the questions (for grounding 60, datasets/grounding-60-en/questions.json)."""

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
# The run config a plan's note names (ENCLAVE_FETCH.md, section 6, run_config): the note is NOTE_PREFIX and the SHA-256
# of the config's canonical bytes.
CONFIG_FORMAT = 'yoriai-run-config-v1'
NOTE_PREFIX = 'yoriai-run-plan-v1 sha256:'
SHAPES = ('anthropic-messages', 'chat-completions')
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


def _no_number(_s):
    raise ValueError('a number that is not whole')


def body_json(text):
    """The parsed request body, only when the text is exactly what the enclave's JSON.stringify gives for it: no key
    twice (a provider might read the other one), no other spacing, escaping or number form, whole numbers only. None
    otherwise."""
    try:
        v = json.loads(text, parse_float=_no_number, parse_constant=_no_number)
        if json.dumps(v, separators=(',', ':'), ensure_ascii=False) != text:
            return None
        YL.canonical(v)
        return v
    except (ValueError, TypeError, RecursionError):
        return None


def expected_body(shape, fixed, model, system, user):
    """The one request body the run config allows for a model and a question (ENCLAVE_FETCH.md, section 6, run_config)."""
    b = dict(fixed)
    if shape == 'anthropic-messages':
        b.update({'model': model, 'system': system, 'messages': [{'role': 'user', 'content': user}]})
    else:
        b.update({'model': model, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}]})
    return b


def _keys(o, want):
    return is_obj(o) and set(o) == set(want)


def config_problem(cfg):
    """None when cfg is a yoriai-run-config-v1 object, else what is wrong with it."""
    if not (_keys(cfg, ('format', 'providers', 'bundles')) and cfg['format'] == CONFIG_FORMAT):
        return 'not a %s object {format, providers, bundles}' % CONFIG_FORMAT
    provs, bunds = cfg['providers'], cfg['bundles']
    if not (isinstance(provs, list) and provs and isinstance(bunds, list) and bunds):
        return 'no providers or no bundles'
    roles, pairs = [], set()
    for b in bunds:
        if not (_keys(b, ('role', 'bundle_sha256', 'selection', 'system_text', 'user_texts')) and isinstance(b['role'], str) and b['role']
                and isinstance(b['bundle_sha256'], str) and HASH.fullmatch(b['bundle_sha256']) and is_obj(b['selection'])
                and isinstance(b['system_text'], str) and is_obj(b['user_texts']) and b['user_texts']
                and all(isinstance(v, str) and v for v in b['user_texts'].values())):
            return 'a bundle of the run config is not {role, bundle_sha256, selection, system_text, user_texts}'
        roles.append(b['role'])
        pairs.add(b['bundle_sha256'] + ' ' + str(canonical_text(b['selection'])))
    if len(set(roles)) != len(roles) or len(pairs) != len(bunds):
        return 'two bundles of the run config share a role, or a bundle and selection'
    names = []
    for p in provs:
        if not (_keys(p, ('provider', 'shape', 'fixed', 'models')) and isinstance(p['provider'], str) and p['shape'] in SHAPES
                and is_obj(p['fixed']) and not set(p['fixed']) & {'model', 'system', 'messages'} and _keys(p['models'], roles)
                and all(isinstance(m, list) and m and all(isinstance(x, str) and x for x in m) and len(set(m)) == len(m) for m in p['models'].values())):
            return 'a provider of the run config is not {provider, shape, fixed, models: {role: [model, ...]}} with models for every role'
        names.append(p['provider'])
    if len(set(names)) != len(names):
        return 'a provider is named twice in the run config'
    if canonical_text(cfg) is None:
        return 'the run config has no canonical bytes'
    return None


def _pair(bundle_sha, selection):
    return str(bundle_sha) + ' ' + str(canonical_text(selection))


def _same_plan(record, pair, provider=None):
    b = record.get('body') if is_obj(record) else None
    p = b.get('plan') if is_obj(b) else None
    return is_obj(p) and _pair(p.get('bundle_sha256'), p.get('selection')) == pair and (provider is None or p.get('provider') == provider)


def check_plan_log(bundle, run, starts, policy, own_runs=()):
    """plan_logged: the plan the run follows was in the log, under a checkpoint a pinned witness cosigned PLAN_BEFORE
    seconds or more before the selection block's time; its note names the run config the plan log carries; every run
    started in the log is shown; and every plan in the log before the run's start whose selection block is not after
    this run's belongs to that run config, or is shown to have been logged too late to be used, or belongs to an earlier
    series (a run config the plan log carries) that was closed before this run config's first plan entry: every provider
    of it started every bundle of it, the last run of each ended, and nothing of it started later. The newest such series
    must be complete: every run of it ended, every call is its config's body, and the answer that counts (the first) of
    every model to every selected question of every bundle but the trial is HTTP 200. Returns (status, detail, plans, context, earlier series)."""
    pl = bundle.get('plan_log')
    rp = run['start']['body']['plan']
    sb = run['start']['body']['selection_block']
    lg = policy.get('log') or {}
    keys = lg.get('plan_keys') or []
    need = lg.get('min_cosigners') or 1
    if not is_obj(pl):
        return 'fail', 'the bundle carries no plan log: nothing shows the plan was public before its selection block', [], None, []
    plan, sig, entries, notes = pl.get('plan'), pl.get('sig'), pl.get('entries'), pl.get('checkpoints')
    if not (is_obj(plan) and plan.get('format') == PLAN_FORMAT and set(plan) <= {'format', 'bundle_sha256', 'selection', 'note'}
            and is_obj(plan.get('selection')) and is_obj(sig)):
        return 'fail', 'the plan log holds no %s plan with its signature' % PLAN_FORMAT, [], None, []
    if plan.get('bundle_sha256') != rp.get('bundle_sha256') or canonical_text(plan['selection']) != canonical_text(rp.get('selection')):
        return 'fail', 'the logged plan is not the plan the run started with', [], None, []
    if sig.get('public_key') not in keys:
        return 'fail', 'the plan is not signed by a pinned plan key', [], None, []
    ok, why = YL.check_sig(plan, sig)
    if not ok:
        return 'fail', "the plan's signature: " + why, [], None, []
    if not (isinstance(entries, list) and entries and all(is_obj(e) for e in entries) and isinstance(notes, list) and notes):
        return 'fail', 'the plan log carries no entries of the log or no checkpoints', [], None, []
    leaves = [YL.leaf_hash(e) for e in entries]
    cps = []
    for nt in notes:
        cs = YL.check_checkpoint(nt, lg['vkey'], lg['witnesses'], lg['origin'])
        if not cs['ok']:
            return 'fail', 'a checkpoint of the plan log: ' + cs['why'], [], None, []
        if not (1 <= cs['size'] <= len(entries)) or YL.mth(leaves[:cs['size']]) != cs['root']:
            return 'fail', 'the entries of the plan log are not the log of the checkpoint of size %d' % cs['size'], [], None, []
        cps.append(cs)
    if max(c['size'] for c in cps) != len(entries):
        return 'fail', 'no checkpoint covers all %d entries of the plan log' % len(entries), [], None, []
    entry = {'log': 'yoriai-log-v1', 'kind': 'question-plan', 'plan_sha256': hexsha(YL.canonical(plan)),
             'bundle_sha256': plan['bundle_sha256'], 'selection': plan['selection'], 'signer': sig.get('kid')}
    canon = [YL.canonical(e) for e in entries]
    try:
        p = canon.index(YL.canonical(entry))
        s_ix = canon.index(YL.canonical(log_entry('start', run['start'])))
    except ValueError:
        return 'fail', 'the plan entry or the run\'s start entry is not in the plan log', [], None, []
    if s_ix < p:
        return 'fail', 'the run started before its plan was in the log', [], None, []
    t_h = block_time(sb)
    best = None
    for c in cps:
        if c['size'] > p:
            early = [x for x in c['cosigners'] if x['time'] + PLAN_BEFORE <= t_h]
            if len(early) >= need and (best is None or early[0]['time'] < best[1]['time']):
                best = (c, early[0])
    if best is None:
        return 'fail', 'no checkpoint holding the plan (index %d) was cosigned %d s or more before block %d (time %d): it may have been chosen after the block' % (
            p, PLAN_BEFORE, sb['height'], t_h), [], None, []
    # the run config the plan's note names: the calls are fixed with the questions, before the block
    cfg = pl.get('config')
    why = config_problem(cfg)
    if why:
        return 'fail', 'the run config of the plan log: ' + why, [], None, []
    note = NOTE_PREFIX + hexsha(YL.canonical(cfg))
    if plan.get('note') != note:
        return 'fail', "the plan's note does not name the run config of the plan log (%s...): the calls were not fixed with the questions" % note[:42], [], None, []
    by_pair = {_pair(b['bundle_sha256'], b['selection']): b for b in cfg['bundles']}
    mine = by_pair.get(_pair(plan['bundle_sha256'], plan['selection']))
    if mine is None:
        return 'fail', 'the run config does not name the bundle and selection of the plan', [], None, []
    prov = next((x for x in cfg['providers'] if x['provider'] == rp.get('provider')), None)
    if prov is None:
        return 'fail', "the run config does not name the run's provider %s" % rp.get('provider'), [], None, []
    if sorted(mine['user_texts']) != sorted(q['id'] for q in bundle['questions']['questions']):
        return 'fail', "the run config's user texts are not one for each question of the bundle", [], None, []
    # every plan due by this run's block: of this run config, or shown to have been logged too late to be used
    objs = {}
    for x in [y for y in (pl.get('plans') if isinstance(pl.get('plans'), list) else []) if is_obj(y)] + [plan]:
        t = canonical_text(x)
        if t is not None:
            objs[hexsha(bytes.fromhex(t))] = x
    started = {}
    for r in starts:
        try:
            started[record_hash(r)] = r
        except Exception:  # noqa: BLE001 - an unreadable record starts nothing
            pass
    logged_starts = {}
    for i, e in enumerate(entries):
        if e.get('kind') == 'enclave-fetch' and e.get('phase') == 'start' and e.get('record_sha256') not in logged_starts:
            logged_starts[e.get('record_sha256')] = i
    shown = {h: r for h, r in started.items() if h in logged_starts}
    # every run started in the log is shown: an unshown one could be an earlier series' run made later
    chains = [ch for ch in (pl.get('runs') if isinstance(pl.get('runs'), list) else []) if isinstance(ch, list) and ch and is_obj(ch[0])]
    for ch in chains:
        try:
            h_ = record_hash(ch[0])
        except Exception:  # noqa: BLE001 - an unreadable record starts nothing
            continue
        if h_ in logged_starts and h_ not in started:
            started[h_] = ch[0]
            shown[h_] = ch[0]
    for h_, i in logged_starts.items():
        if h_ not in shown:
            return 'fail', 'the log holds a run start at index %d whose record the plan log does not show: an earlier series may have been left open' % i, [], None, []
    # the earlier run configs the plan log carries, by the note that names them
    prior = {}
    for c_ in (pl.get('configs') if isinstance(pl.get('configs'), list) else []):
        why = config_problem(c_)
        if why:
            return 'fail', 'an earlier run config of the plan log: ' + why, [], None, []
        prior[NOTE_PREFIX + hexsha(YL.canonical(c_))] = {'config': c_, 'plans': []}
    # nothing in the plan log that the log does not name: an altered copy next to a true one would otherwise go unread
    def hash_in(f, x, names):
        try:
            return is_obj(x) and f(x) in names
        except Exception:  # noqa: BLE001 - what cannot be hashed is not named
            return False
    plan_hashes = set(e.get('plan_sha256') for e in entries if e.get('kind') == 'question-plan' and isinstance(e.get('plan_sha256'), str))
    plan_notes = set(x.get('note') for h_, x in objs.items() if h_ in plan_hashes and isinstance(x.get('note'), str))
    for k_, named in (('starts', lambda x: hash_in(record_hash, x, logged_starts)),
                      ('runs', lambda x: isinstance(x, list) and len(x) > 0 and hash_in(record_hash, x[0], logged_starts)),
                      ('plans', lambda x: hash_in(lambda y: hexsha(YL.canonical(y)), x, plan_hashes)),
                      ('configs', lambda x: hash_in(lambda y: NOTE_PREFIX + hexsha(YL.canonical(y)), x, plan_notes))):
        for i, x in enumerate(pl.get(k_) if isinstance(pl.get(k_), list) else []):
            if not named(x):
                return 'fail', '%s[%d] of the plan log is not one the log names: it was altered or does not belong there' % (k_, i), [], None, []
    logged_ends = {}
    for i, e in enumerate(entries):
        if e.get('kind') == 'enclave-fetch' and e.get('phase') == 'end' and e.get('record_sha256') not in logged_ends:
            logged_ends[e.get('record_sha256')] = i

    def mine_of(e):
        if e.get('kind') != 'question-plan' or not is_obj(e.get('selection')):
            return False
        pair = _pair(e.get('bundle_sha256'), e['selection'])
        po = objs.get(e.get('plan_sha256'))
        return is_obj(po) and po.get('note') == note and pair in by_pair and _pair(po.get('bundle_sha256'), po.get('selection')) == pair
    first_mine = next((i for i, e in enumerate(entries[:s_ix]) if mine_of(e)), s_ix)
    plans, seen, series = [], set(), []
    for i, e in enumerate(entries[:s_ix]):
        if e.get('kind') != 'question-plan' or not is_obj(e.get('selection')) or not whole(e['selection'].get('height')):
            continue
        h = e['selection']['height']
        pair = _pair(e.get('bundle_sha256'), e['selection'])
        po = objs.get(e.get('plan_sha256'))
        mine_ = mine_of(e)
        if mine_:
            seen.add(pair)
        if h > sb['height']:
            continue
        row = {'index': i, 'plan_sha256': e.get('plan_sha256'), 'height': h, 'k': e['selection'].get('k'), 'signer': e.get('signer'),
               'started': sum(1 for r in shown.values() if _same_plan(r, pair))}
        if mine_:
            row['status'] = 'this run config, ' + by_pair[pair]['role']
        else:
            late = None
            for r in shown.values():
                qb_ = r['body'].get('selection_block') if is_obj(r.get('body')) else None
                if not (_same_plan(r, pair) and block_ok(qb_) and qb_['height'] == h):
                    continue
                tq = block_time(qb_)
                # each pinned witness cosigns one tree for each size and never a smaller one after a larger: a witness
                # that cosigned a tree without the plan this late cannot have cosigned the plan in time. Too few of
                # the others are left to have done so only when all but need - 1 of the pinned witnesses show it.
                names = {x['name'] for c in cps if c['size'] <= i for x in c['cosigners'] if x['time'] + PLAN_BEFORE > tq}
                if len(names) >= len(lg['witnesses']) - need + 1:
                    late = (None, tq, len(names))
                    break
            ser = prior.get(po.get('note')) if is_obj(po) and _pair(po.get('bundle_sha256'), po.get('selection')) == pair else None
            if late:
                row['status'] = 'void: %d pinned witness(es) cosigned a tree without it less than %d s before its block' % (late[2], PLAN_BEFORE)
            elif ser and any(_pair(b_['bundle_sha256'], b_['selection']) == pair for b_ in ser['config']['bundles']) and i < first_mine:
                row['status'] = 'earlier series ' + po['note'][len(NOTE_PREFIX):][:16]
                ser['plans'].append(i)
                if po['note'] not in series:
                    series.append(po['note'])
            else:
                plans.append(row)
                return 'fail', 'the plan at index %d (selection block %d, k %s) is due by this run\'s block, is not of this run config, nothing shows it was logged too late to be used, and it is not of an earlier run config the plan log carries logged before this one\'s plans: the questions may have been chosen among plans after the blocks' % (
                    i, h, row['k']), plans, None, []
        plans.append(row)
    missing = [b['role'] for b in cfg['bundles'] if _pair(b['bundle_sha256'], b['selection']) not in seen]
    if missing:
        return 'fail', 'the %s bundle of the run config has no plan in the log before this run' % missing[0], plans, None, []
    # the earlier series, oldest first: each closed before this run config's first plan entry
    earlier = sorted(series, key=lambda n: max(prior[n]['plans']))
    facts = []
    for n in earlier:
        st = _series_state(prior[n]['config'], shown, logged_starts, logged_ends, own_runs, chains, first_mine)
        facts.append({'run_config': n[len(NOTE_PREFIX):], 'plans': [{'index': i, 'plan_sha256': entries[i]['plan_sha256'], 'height': entries[i]['selection']['height']} for i in prior[n]['plans']],
                      'closed': st['closed'], 'complete': st['complete'], 'runs': st['runs'], 'calls': st['calls'], 'why': st['why']})
        if not st['closed']:
            return 'fail', "the earlier series %s (plans at index %s) was not closed before this run config's first plan (index %d): %s; two series open at once could be chosen between after their blocks" % (
                n[len(NOTE_PREFIX):][:16], ', '.join(str(i) for i in prior[n]['plans']), first_mine, st['why']), plans, None, facts
    if facts and not facts[-1]['complete']:
        return 'fail', 'the series just before this one (%s) was closed without being complete (%s): a series drawn again after an incomplete one counts only after a complete series between them' % (
            facts[-1]['run_config'][:16], facts[-1]['why']), plans, None, facts
    c, w = best
    ctx = {'config': cfg, 'mine': mine, 'provider': prov, 'entries': entries, 'logged_starts': logged_starts, 'shown': shown,
           'pair': _pair(plan['bundle_sha256'], plan['selection']), 'start_index': s_ix}
    return 'pass', 'plan %s in the log at index %d, cosigned by %s at %d, %d s before block %d; run config %s; %d plan(s) due by this block, none outside the run config but void ones and those of %d earlier closed series (%d not complete)' % (
        entry['plan_sha256'][:16], p, w['name'], w['time'], t_h - w['time'], sb['height'], note[len(NOTE_PREFIX):][:16], len(plans), len(facts), sum(1 for x in facts if not x['complete'])), plans, ctx, facts


def _series_state(cfg, shown, logged_starts, logged_ends, own_runs, chains, before):
    """The state of an earlier series (run config) seen from index `before` of the log: closed (every provider started
    every bundle of it, the last run of each ended before `before`, nothing of it started at or after `before`) and
    complete (closed, every run of it ended, every call the body its config fixes, and for every bundle but the trial
    the answer that counts, the first in log order, of every model to every question its runs selected is HTTP 200)."""
    out = {'closed': True, 'complete': True, 'runs': 0, 'calls': 0, 'why': ''}

    def no(closed, why):
        if closed is False:
            out['closed'] = False
        out['complete'] = False
        if not out['why']:
            out['why'] = why
    ends_set = set(logged_ends)
    for b in cfg['bundles']:
        pair = _pair(b['bundle_sha256'], b['selection'])
        for p in cfg['providers']:
            runs = sorted(((logged_starts[h], r) for h, r in shown.items() if _same_plan(r, pair, p['provider'])), key=lambda x: x[0])
            out['runs'] += len(runs)
            if not runs:
                no(False, 'provider %s never started its %s plan' % (p['provider'], b['role']))
                continue
            if any(i >= before for i, _ in runs):
                no(False, "provider %s started its %s plan after the next series' plans were logged" % (p['provider'], b['role']))
            ends = [_chain_of(r, own_runs, chains, ends_set) for _, r in runs]
            last = ends[-1]
            if not last or logged_ends.get(record_hash(last[-1]), before) >= before:
                no(False, "the last run of provider %s on its %s plan has no end in the log before the next series' plans" % (p['provider'], b['role']))
                continue
            if any(ch is None for ch in ends):
                no(True, 'a run of provider %s on its %s plan never ended: what it was answered cannot be shown' % (p['provider'], b['role']))
                continue
            if any(logged_ends.get(record_hash(ends[k - 1][-1]), -1) > runs[k][0] for k in range(1, len(ends))):
                no(True, 'two runs of provider %s on its %s plan were open at once in the log' % (p['provider'], b['role']))
                continue
            calls = [r for ch in ends for r in ch if r.get('kind') == 'call']
            out['calls'] += len(calls)
            got = {}
            for c in calls:
                try:
                    body = body_json(request_text(c['body']['request']))
                except Exception:  # noqa: BLE001 - an unreadable request is not the fixed body
                    body = None
                user = b['user_texts'].get(c['body'].get('question_id')) if is_obj(body) else None
                if not is_obj(body) or body.get('model') not in p['models'][b['role']] or user is None or YL.canonical(body) != YL.canonical(expected_body(p['shape'], p['fixed'], body['model'], b['system_text'], user)):
                    no(True, 'a call of provider %s on its %s plan is not the body its run config fixes' % (p['provider'], b['role']))
                    break
                rsp = c['body'].get('response')
                k = (c['body'].get('question_id'), body['model'])
                if c['body'].get('sent') is True and c['body'].get('error', 'missing') is None and k not in got:
                    got[k] = rsp.get('status') if is_obj(rsp) else None
            if b['role'] == 'trial':
                continue
            for _, r in runs:
                for q in r['body'].get('selected') or []:
                    for m in p['models'][b['role']]:
                        if (q, m) not in got:
                            no(True, 'model %s of provider %s has no answer to question %s of its %s plan' % (m, p['provider'], q, b['role']))
                        elif got[(q, m)] != 200:
                            no(True, 'the answer that counts of model %s of provider %s to question %s of its %s plan is HTTP %s' % (m, p['provider'], q, b['role'], got[(q, m)]))
    return out


def _chain_of(start, own_runs, chains, logged_ends):
    """The records of an earlier run from its run_start to a run_end that is in the log, linked record to record by
    their hashes (so the logged end fixes every record between), or None."""
    h = record_hash(start)
    for x in own_runs:
        if record_hash(x['start']) == h and x['end'] and record_hash(x['end']) in logged_ends:
            return [x['start']] + ([x['open']] if x['open'] else []) + x['calls'] + [x['end']]
    for ch in chains:
        if not (isinstance(ch, list) and len(ch) >= 2 and all(is_obj(r) for r in ch)):
            continue
        try:
            if record_hash(ch[0]) != h:
                continue
            rid = start['body'].get('run')
            # v5: the records from the run's start to its logged end, as the boot's chain holds them; records of the boot's
            # other runs may lie between
            last = ch[-1]
            if not (all(r.get('boot') == start.get('boot') and is_obj(r.get('body')) and isinstance(r['body'].get('run'), str) for r in ch)
                    and last.get('kind') == 'run_end' and last['body'].get('run') == rid
                    and all((r.get('kind') in ('run_open', 'call')) if r['body'].get('run') == rid else (r.get('kind') in ('run_start', 'run_open', 'call', 'run_end')) for r in ch[1:-1])
                    and all(ch[i + 1].get('prev') == record_hash(ch[i]) for i in range(len(ch) - 1))
                    and record_hash(last) in logged_ends):
                continue
        except Exception:  # noqa: BLE001 - an unreadable chain shows nothing
            continue
        return [r for r in ch if r['body'].get('run') == start['body'].get('run')]
    return None


def check_series(ctx, bundle, run, own_runs):
    """series: every provider of the run config started every plan of it (none dropped), and this run is the first of
    its plan and provider, or every earlier one ended incomplete, in the log, with its records. Returns (status, detail,
    series, earlier calls)."""
    cfg, entries, shown = ctx['config'], ctx['entries'], ctx['shown']
    series, missing = [], []
    for b in cfg['bundles']:
        pair = _pair(b['bundle_sha256'], b['selection'])
        for p in cfg['providers']:
            n = sum(1 for r in shown.values() if _same_plan(r, pair, p['provider']))
            series.append({'provider': p['provider'], 'role': b['role'], 'starts': n})
            if not n:
                missing.append((p['provider'], b['role']))
    if missing:
        return 'fail', 'provider %s never started the %s plan of the run config in the log: a provider may have been dropped after the block' % missing[0], series, []
    me = record_hash(run['start'])
    my_ix = ctx['logged_starts'][me]
    pr = run['start']['body']['plan'].get('provider')
    earlier = sorted((ctx['logged_starts'][h], h) for h, r in shown.items() if h != me and _same_plan(r, ctx['pair'], pr) and ctx['logged_starts'][h] < my_ix)
    logged_ends = {e.get('record_sha256') for e in entries if e.get('kind') == 'enclave-fetch' and e.get('phase') == 'end'}
    end_ix = {}
    for i, e in enumerate(entries):
        if e.get('kind') == 'enclave-fetch' and e.get('phase') == 'end' and e.get('record_sha256') not in end_ix:
            end_ix[e.get('record_sha256')] = i
    chains = (bundle.get('plan_log') or {}).get('runs')
    chains = chains if isinstance(chains, list) else []
    # v5: the runs of one plan and provider follow one another in the log: each starts after the one before it ended
    my_end = end_ix.get(record_hash(run['end'])) if run.get('end') else None
    later = [ctx['logged_starts'][h] for h, r in shown.items() if h != me and _same_plan(r, ctx['pair'], pr) and ctx['logged_starts'][h] > my_ix]
    if any(my_end is None or ix < my_end for ix in later):
        return 'fail', "another run of this plan and provider started (log index %d) before this run's end was logged: the two were open at once" % min(later), series, []
    prev = []
    for ix, h in earlier:
        ch = _chain_of(shown[h], own_runs, chains, logged_ends)
        if ch is not None and end_ix.get(record_hash(ch[-1]), -1) > my_ix:
            return 'fail', 'an earlier run of this plan and provider (start at log index %d) ended after this run started: the two were open at once' % ix, series, []
        if ch is None:
            return 'fail', 'an earlier run of this plan and provider (start at log index %d) has no end in the log with its records: what it was answered cannot be shown, so this run does not count' % ix, series, []
        if ch[-1]['body'].get('complete') is True:
            return 'fail', 'an earlier run of this plan and provider (start at log index %d) ended complete: that run counts, not this one' % ix, series, []
        prev += [r for r in ch if r.get('kind') == 'call']
    return 'pass', '%d provider(s) started each of the %d plan(s) of the run config; %s' % (
        len(cfg['providers']), len(cfg['bundles']), 'this run is the first of its plan and provider' if not earlier else
        '%d earlier run(s) of its plan and provider ended incomplete, and their answers come first' % len(earlier)), series, prev


def check_run_config(ctx, run, prev):
    """run_config: every call of this run (and of the earlier runs of its plan and provider) is the one request body the
    run config fixes for its model and question, and every model of the config has an answer to every selected
    question; the first answer of each counts. Returns (status, detail, first answers)."""
    mine, prov = ctx['mine'], ctx['provider']
    models = prov['models'][mine['role']]
    texts = mine['user_texts']
    calls = prev + run['calls']
    for c in calls:
        b = c['body']
        try:
            got = body_json(request_text(b['request']))
        except (ValueError, KeyError, TypeError, UnicodeDecodeError):
            got = None
        if not is_obj(got):
            return 'fail', 'record %d of run %s: the request body is not the JSON the enclave writes' % (c['seq'], str(b.get('run'))[:8]), []
        m = got.get('model')
        if m not in models:
            return 'fail', 'record %d of run %s: model %s is not one the run config names for %s (%s)' % (c['seq'], str(b.get('run'))[:8], m, prov['provider'], mine['role']), []
        user = texts.get(b.get('question_id'))
        if user is None or YL.canonical(got) != YL.canonical(expected_body(prov['shape'], prov['fixed'], m, mine['system_text'], user)):
            return 'fail', 'record %d of run %s: the request is not the one the run config fixes for model %s and question %s (system text, user text or fixed fields)' % (
                c['seq'], str(b.get('run'))[:8], m, b.get('question_id')), []
    first = {}
    for c in calls:
        b = c['body']
        k = (b.get('question_id'), json.loads(request_text(b['request']))['model'])
        if b.get('sent') is True and b.get('error', 'missing') is None and k not in first:
            first[k] = c
    sel = run['start']['body']['selected']
    answers = [{'question_id': q, 'model': m, 'run': first[(q, m)]['body']['run'], 'seq': first[(q, m)]['seq'],
                'status': (first[(q, m)]['body'].get('response') or {}).get('status')} for q in sel for m in models if (q, m) in first]
    missing = [(q, m) for q in sel for m in models if (q, m) not in first]
    if missing:
        return 'fail', '%d of %d answers missing: model %s has no answer to question %s' % (len(missing), len(sel) * len(models), missing[0][1], missing[0][0]), answers
    return 'pass', '%d call(s), every one the request the run config fixes; %d model(s) answered all %d selected questions, the first answer of each counts' % (
        len(calls), len(models), len(sel)), answers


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
    # v5: several runs may be started before any opens (a series' starts in one go); each run's records keep their order
    runs = []
    prob = None
    by_id = {}
    for r in recs[1:]:
        b = r['body']
        if r['kind'] == 'boot':
            prob = 'record %d is a second boot record' % r['seq']
            break
        if r['kind'] == 'run_start':
            if not (isinstance(b.get('run'), str) and re.fullmatch(r'[0-9a-f]{32}', b['run']) and is_obj(b.get('plan')) and isinstance(b.get('selected'), list) and block_ok(b.get('selection_block'))):
                prob = 'record %d: a run start without run, plan, selected and selection block' % r['seq']
                break
            if b['run'] in by_id:
                prob = 'record %d starts run %s a second time' % (r['seq'], b['run'])
                break
            x = {'id': b['run'], 'start': r, 'open': None, 'calls': [], 'end': None}
            by_id[b['run']] = x
            runs.append(x)
            continue
        cur = by_id.get(b.get('run')) if isinstance(b.get('run'), str) else None
        if not cur or cur['end']:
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

    # 15. plan logged, 16. series, 17. run config
    ctx = None
    if st[0] != 'pass':
        add('plan_logged', 'fail', 'not checked: the selection does not hold')
    else:
        extra = (bundle.get('plan_log') or {}).get('starts') if is_obj(bundle.get('plan_log')) else None
        s_, d, facts['plans'], ctx, prior = check_plan_log(bundle, run, [x['start'] for x in runs] + [r for r in (extra if isinstance(extra, list) else []) if is_obj(r)], policy, runs)
        facts['earlier_series'] = prior
        facts['earlier_series_closed_incomplete'] = sum(1 for x in prior if x['closed'] and not x['complete'])
        add('plan_logged', s_, d)
    if ctx is None:
        add('series', 'fail', 'not checked: plan_logged does not hold')
        add('run_config', 'fail', 'not checked: plan_logged does not hold')
    else:
        s_, d, facts['series'], prev = check_series(ctx, bundle, run, runs)
        add('series', s_, d)
        s_, d, facts['first_answers'] = check_run_config(ctx, run, prev)
        add('run_config', s_, d)

    # 18. end logged, 19. complete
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
    if len(argv) == 5 and argv[1] == 'votes':
        # ENCLAVE_FETCH.md section 7, "Counting the votes": only a WHOLE_RUN_VERIFIED bundle gives votes
        import yoriai_enclave_answer as EA
        docs = []
        for p in argv[2:5]:
            with open(p, encoding='utf-8') as f:
                docs.append(json.load(f))
        bundle, policy, defn = docs
        res = check_bundle(bundle, policy)
        out = EA.bundle_votes(bundle, res, defn)
        out['verdict'] = res['verdict']
        print(json.dumps(out, indent=1, sort_keys=True, ensure_ascii=False))
        return 1 if 'error' in out else 0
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
