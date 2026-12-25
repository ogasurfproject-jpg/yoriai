#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The numbers of enclave/JUDGE_PLAN_4.md (1, 3 and 4 of "What will be compared"), computed from the bundles in this folder. It
was put in the repository with the plan, before the runs.

    python3 compute.py            write results.json
    python3 compute.py --check    compute again and compare with results.json; the last line is PORTABLE_COUNCIL_VERIFIED

bundle_<model>.json is each model's bundle; a place without one has to be named in empty_seats.json with the reason. Every
bundle is checked first (python/yoriai_attested_judge.py, with check_policy.json beside it), and it has to be a run of the
portable judge on the module the policy names. The votes are read and the sets are measured by the functions of
records/attested-judge-2/compute.py. Standard library and this repository's own files only; no network."""

import base64
import hashlib
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
spec = importlib.util.spec_from_file_location('yoriai_council_compute', os.path.join(ROOT, 'records', 'attested-judge-2', 'compute.py'))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
load, stop, J = C.load, C.stop, C.J
EARLIER = os.path.join(ROOT, 'records', 'portable-judge-1')


def earlier():
    """{(model, question): the SHA-256 of the logits} of records/portable-judge-1/, where all of its machines agreed."""
    out = {}
    for d, _, files in sorted(os.walk(EARLIER)):
        for f in sorted(files):
            if not f.endswith('.json'):
                continue
            r = load(d, f)
            for x in r.get('answers', []):
                if out.setdefault((r['model'], x['id']), x['logits_sha256']) != x['logits_sha256']:
                    stop('the machines of records/portable-judge-1/ do not agree on %s %s' % (r['model'], x['id']))
    return out


def logits(bundle):
    """{question: the signed SHA-256 of the logits, or None} of a bundle whose check has passed."""
    ex = {e['seq']: e for e in bundle['exchanges']}
    out = {}
    for r in bundle['records']:
        if r['kind'] == 'answer':
            got = r['body']['output_sha256'] is not None
            out[r['body']['item']] = json.loads(base64.b64decode(ex[r['seq']]['response_b64']).decode('utf-8'))['portable']['logits_sha256'] if got else None
    return out


def main(argv):
    policy, pinned = load(HERE, 'check_policy.json'), load(ROOT, 'enclave', 'judge', 'policy.json')
    seats = [m for m in pinned['models'] if m.get('engine') == 'portable']
    p = os.path.join(HERE, 'empty_seats.json')
    empty = load(p) if os.path.exists(p) else {}
    job = next(j for j in pinned['jobs'] if j['name'] == C.JOB)
    before = earlier()
    outputs, boots, bits, ids = {}, [], {}, set()
    for m in seats:
        f = 'bundle_%s.json' % m['name']
        if not os.path.exists(os.path.join(HERE, f)):
            if m['name'] not in empty:
                stop('no bundle of %s, and its place is not named as empty' % m['name'])
            continue
        b = load(HERE, f)
        if J.check_bundle(b, policy)['verdict'] != 'VERIFIED':
            stop(f + ' is not VERIFIED')
        boot, i = b['records'][0]['body'], C.sha_boot(b['records'][0]['body'])
        module = 'wasm-%s-%s-%s' % (pinned['portable']['commit'][:7], m['module'], pinned['portable']['modules'][m['module']]['wasm_sha256'])
        if boot['weights']['name'] != m['name'] or boot['weights']['sha256'] != m['sha256'] or boot['llama']['build_info'] != module or i in ids \
                or hashlib.sha256(base64.b64decode(b['job_b64'])).hexdigest() != job['sha256']:
            stop('%s is not the run of %s on the plan\'s module and questions' % (f, m['name']))
        ids.add(i)
        blocks = [x['body']['block']['height'] for x in b['records']]
        boots.append({'file': f, 'model': m['name'], 'weights_sha256': m['sha256'], 'module': module, 'boot': i, 'blocks': [min(blocks), max(blocks)],
                      'answers': sum(1 for x in b['records'] if x['kind'] == 'answer')})
        outputs[m['name']], signed = C.texts(b), logits(b)
        asked = sorted(q for n, q in before if n == m['name'])
        bits[m['name']] = {'asked_before': len(asked), 'same_bits': sum(signed[q] == before[(m['name'], q)] for q in asked),
                           'other_bits': [q for q in asked if signed[q] != before[(m['name'], q)]]}
    if len(outputs) < 2:
        stop('fewer than two models have a bundle')
    r = C.compute(outputs, boots, [m['name'] for m in seats], [], empty, C.people_sets())
    sets = {s: {'votes': x['votes'], 'missing': x['missing'], 'four': x['open'], 'closed': x['closed'], 'eight_people': x['eight_people']} for s, x in r['sets'].items()}
    res = {'format': 'yoriai-portable-council-results-v1', 'plan': 'enclave/JUDGE_PLAN_4.md', 'models': [m['name'] for m in seats], 'empty': empty, 'boots': boots,
           'bits_published_before': bits, 'sets': sets}
    text = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'results.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                stop('results.json is not what these bundles give')
        print('PORTABLE_COUNCIL_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    print('bits published before the enclave ran: the same in %d of %d' % (sum(x['same_bits'] for x in bits.values()), sum(x['asked_before'] for x in bits.values())))
    for s, x in sets.items():
        for k in ('four', 'closed'):
            y = x[k]
            print('%s, %s: %d voters hold %s; majority right %s; right each %s of %d; all wrong on %d' % (s, k, y['voters'], y['effective_voters'], y['majority_accuracy'],
                                                                                                          sorted(y['right'].values()), y['questions_with_a_right_answer'], len(y['all_wrong'])))
        print('%s: votes missing %s' % (s, {m: len(v) for m, v in x['missing'].items() if v} or 'none'))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
