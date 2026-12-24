#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The numbers of the council of open models (enclave/JUDGE_PLAN_3.md; the comparisons are 2 to 6 of "What will be compared" in
enclave/JUDGE_PLAN_2.md), computed from the bundles in this folder. It was put in the repository with the plan, before the runs.

    python3 compute.py            write results.json
    python3 compute.py --check    compute again and compare with results.json; the last line is COUNCIL_RESULTS_VERIFIED

smoke/<model>.json are the reports of the smoke test, for every model of enclave/judge/policy.json: the council is the first
eight, in the policy's order, whose report says ok, or all of them when fewer than eight do. bundle_<model>.json is each one's
bundle; a seat without a bundle has to be named in empty_seats.json with the reason. Every bundle is checked first (python/yoriai_attested_judge.py, with
check_policy.json beside it), and the three sets are read through their own compute.py, which checks their signed records.
Standard library and this repository's own files only; no network."""

import base64
import hashlib
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'python'))
import yoriai_attested_judge as J  # noqa: E402
from yoriai_enclave_answer import vote_of_text  # noqa: E402
from yoriai_judge_replay import output_text, sha_boot  # noqa: E402
from yoriai_measure import measure  # noqa: E402

SETS = ['grounding-60-en', 'following-60-en', 'scope-60-en']
SEATS = 8
JOB = 'people-180-en'


def stop(msg):
    raise SystemExit('STOP: ' + msg)


def load(*path):
    with open(os.path.join(*path), encoding='utf-8') as f:
        return json.load(f)


def people_sets():
    """The three sets as datasets/people-sets/select_across.py reads them: the closed council's votes and the right answers."""
    spec = importlib.util.spec_from_file_location('yoriai_select_across', os.path.join(ROOT, 'datasets', 'people-sets', 'select_across.py'))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return {s: m.read_set(s) for s in SETS}


def council(policy_models, reports):
    """The first eight models, in the policy's order, whose smoke report is ok. -> (seats, passed over)"""
    seats, out = [], []
    for m in policy_models:
        r = reports.get(m['name'])
        if r is None or r['model'] != m['name'] or r['sha256'] != m['sha256']:
            stop('no smoke report of ' + m['name'])
        if r['ok'] is not (len(r['answers']) == 4 and all(a['readable'] for a in r['answers'])):
            stop('the smoke report of %s does not say what its answers say' % m['name'])
        if len(seats) == SEATS:
            break
        (seats if r['ok'] else out).append(m['name'])
    if len(seats) < 2:
        stop('only %d models passed the smoke test' % len(seats))
    return seats, out


def texts(bundle):
    """{question: (text or None, finish_reason or why)} of a bundle whose check has passed."""
    ex = {e['seq']: e for e in bundle['exchanges']}
    out = {}
    for r in bundle['records']:
        if r['kind'] != 'answer':
            continue
        t, why = None, r['body']['error']
        if r['body']['output_sha256'] is not None:
            raw = base64.b64decode(ex[r['seq']]['response_b64'])
            t = output_text(raw)
            why = json.loads(raw.decode('utf-8'))['choices'][0].get('finish_reason')
            if t is None or hashlib.sha256(t.encode('utf-8')).hexdigest() != r['body']['output_sha256']:
                stop('record %d: the text is not the recorded one' % r['seq'])
        out[r['body']['item']] = (t, why)
    return out


def brief(options, votes, gold):
    m = measure({'options': options, 'votes': votes, 'gold': gold})
    if 'error' in m:
        stop(m['error'])
    g = m['gold']
    # SPEC.md 6b: the questions at least two voters answered, on which every voter that answered is wrong
    cast = {q: [v[q] for v in votes.values() if v.get(q) is not None] for q in gold}
    wrong = sorted(q for q in gold if len(cast[q]) > 1 and all(x != gold[q] for x in cast[q]))
    if len(wrong) != m['joint_errors']['all_wrong']:
        stop('the questions all judges get wrong are not as many as python/yoriai_measure.py counts')
    return {'voters': m['voters'], 'questions': m['questions'], 'effective_voters': m['effective_voters'], 'item_baseline': m['item_baseline'],
            'mean_pairwise_agreement': m['mean_pairwise_agreement'], 'right': {v: sum(1 for q in gold if votes[v].get(q) == gold[q]) for v in sorted(votes)},
            'questions_with_a_right_answer': len(gold), 'majority_accuracy': g['majority_accuracy'], 'split_questions': g['split_questions'],
            'best_single_accuracy': g['best_single_accuracy'], 'mean_error_phi': g['mean_error_phi'], 'kish_effective_voters': g['kish_effective_voters'],
            'all_wrong': wrong}


def compute(outputs, meta, seats, passed_over, empty, sets):
    """outputs: {model: {question: (text, finish_reason)}} for every seat with a bundle."""
    pooled = load(ROOT, 'datasets', 'people-sets', 'pooled_results.json')['sets']
    res = {'format': 'yoriai-attested-council-results-v1', 'plan': 'enclave/JUDGE_PLAN_3.md', 'council': seats, 'passed_over': passed_over, 'empty_seats': empty,
           'boots': meta, 'sets': {}}
    for s in SETS:
        defn, d = load(ROOT, 'datasets', s, 'questions.json'), sets[s]
        votes, missing = {}, {}
        for m, answers in outputs.items():
            votes[m], missing[m] = {}, {}
            for it in defn['items']:
                t, why = answers[it['id']]
                v, no = vote_of_text(t, defn, it['id'])
                votes[m][it['id']] = v
                if v is None:
                    missing[m][it['id']] = no + (' (the answer was cut at max_tokens)' if why == 'length' else '')
        closed = {m: dict(v) for m, v in d['votes']['1'].items()}
        e8 = brief(d['labels'], closed, d['gold'])
        if e8['effective_voters'] != pooled[s]['rounds']['1']['E']:
            stop(s + ': the closed council does not give its published number')
        res['sets'][s] = {'votes': votes, 'missing': missing, 'open': brief(d['labels'], votes, d['gold']), 'closed': e8,
                          'both': brief(d['labels'], dict(closed, **votes), d['gold']), 'eight_people': pooled[s]['rounds']['1']['P']}
    return res


def main(argv):
    policy = load(HERE, 'check_policy.json')
    pinned = load(ROOT, 'enclave', 'judge', 'policy.json')
    reports = {n[:-5]: load(HERE, 'smoke', n) for n in os.listdir(os.path.join(HERE, 'smoke')) if n.endswith('.json')}
    seats, passed_over = council(pinned['models'], reports)
    p = os.path.join(HERE, 'empty_seats.json')
    empty = load(p) if os.path.exists(p) else {}
    job = next(j for j in pinned['jobs'] if j['name'] == JOB)
    outputs, meta, ids = {}, [], set()
    for m in seats:
        f = 'bundle_%s.json' % m
        if not os.path.exists(os.path.join(HERE, f)):
            if m not in empty:
                stop('no bundle of %s, and its seat is not named as empty' % m)
            continue
        b = load(HERE, f)
        r = J.check_bundle(b, policy)
        if r['verdict'] != 'VERIFIED':
            stop('%s is %s' % (f, r['verdict']))
        boot, i = b['records'][0]['body'], sha_boot(b['records'][0]['body'])
        if boot['weights']['name'] != m or i in ids or hashlib.sha256(base64.b64decode(b['job_b64'])).hexdigest() != job['sha256']:
            stop('%s is not the run of %s on the plan\'s questions' % (f, m))
        ids.add(i)
        blocks = [x['body']['block']['height'] for x in b['records']]
        meta.append({'file': f, 'model': m, 'weights_sha256': boot['weights']['sha256'], 'boot': i, 'blocks': [min(blocks), max(blocks)],
                     'answers': sum(1 for x in b['records'] if x['kind'] == 'answer')})
        outputs[m] = texts(b)
    res = compute(outputs, meta, seats, passed_over, empty, people_sets())
    text = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'results.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                stop('results.json is not what these bundles give')
        print('COUNCIL_RESULTS_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    for s in SETS:
        x = res['sets'][s]
        for k in ('open', 'closed', 'both'):
            y = x[k]
            print('%s, %s: %d voters hold %s; majority right %s; right each %s of %d; all wrong on %d' % (s, k, y['voters'], y['effective_voters'], y['majority_accuracy'], sorted(y['right'].values()), y['questions_with_a_right_answer'], len(y['all_wrong'])))
        print('%s: votes missing %s' % (s, {m: len(v) for m, v in x['missing'].items() if v} or 'none'))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
