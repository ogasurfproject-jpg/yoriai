#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The numbers of the attested judge's first runs (enclave/JUDGE_PLAN_1.md, "What will be compared"), computed from the
bundles in this folder. It was put in the repository with the plan, before the runs.

    python3 compute.py            write results.json
    python3 compute.py --check    compute again and compare with results.json; the last line is JUDGE_RESULTS_VERIFIED

It checks every bundle first (python/yoriai_attested_judge.py, with check_policy.json beside it) and stops unless each is
VERIFIED. Standard library and this repository's own files only; no network."""

import base64
import hashlib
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

MODELS = [('ministral-3-8b', ('bundle_ministral_1.json', 'bundle_ministral_2.json')),
          ('qwen3-8b', ('bundle_qwen3_1.json', 'bundle_qwen3_2.json'))]
SERIES = os.path.join(ROOT, 'records', 'enclave-fetch-h981144-20261223_133544', 'publish', 'votes.json')
SET = os.path.join(ROOT, 'datasets', 'grounding-60-en')


def stop(msg):
    raise SystemExit('STOP: ' + msg)


def load(*path):
    with open(os.path.join(*path), encoding='utf-8') as f:
        return json.load(f)


def texts(bundle):
    """{question: (text or None, finish_reason)} of a bundle whose check has passed."""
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


def votes_of(answers, defn):
    votes, missing = {}, {}
    for q, (t, why) in answers.items():
        o, w = vote_of_text(t, defn, q)
        if o is None:
            missing[q] = w + (' (the answer was cut at max_tokens)' if why == 'length' else '')
        votes[q] = o
    return votes, missing


def against_people(votes, gold):
    qs = [q for q in gold if q in votes]
    wrong = [q for q in qs if votes[q] != gold[q]]
    return {'questions': len(qs), 'right': len(qs) - len(wrong), 'wrong': [{'question': q, 'vote': votes[q], 'people': gold[q]} for q in sorted(wrong)]}


def council_round_1(defn):
    """The eight models of the set's own council, first round, from its signed ballots."""
    out = {}
    d = os.path.join(SET, 'record', 'ballots')
    for name in sorted(os.listdir(d)):
        if name.endswith('.r1.json'):
            b = load(d, name)['payload']
            out[b['model_reported']] = b['votes']
    return out


def brief(m):
    if 'error' in m:
        stop(m['error'])
    g = m.get('gold') or {}
    return {'voters': m['voters'], 'questions': m['questions'], 'effective_voters': m['effective_voters'], 'item_baseline': m['item_baseline'],
            'mean_pairwise_agreement': m['mean_pairwise_agreement'], 'accuracy': g.get('accuracy'), 'majority_accuracy': g.get('majority_accuracy'),
            'mean_error_phi': g.get('mean_error_phi'), 'kish_effective_voters': g.get('kish_effective_voters')}


def compute(outputs, meta):
    """outputs: {model: [answers of boot 1, answers of boot 2]}, each {question: (text, finish_reason)}."""
    defn = load(SET, 'questions.json')
    labels = [o['id'] for o in defn['options']]
    people = load(SET, 'people_counts.json')
    gold = {q: v['gold'] for q, v in people['items'].items() if v.get('gold')}
    series = load(SERIES)
    res = {'format': 'yoriai-attested-judge-results-v1', 'plan': 'enclave/JUDGE_PLAN_1.md', 'boots': meta, 'repeat': {}, 'votes': {}, 'missing': {}, 'against_people': {}}
    mine = {}
    for name, (a, b) in outputs.items():
        same = [q for q in a if a[q][0] is not None and a[q][0] == b[q][0]]
        va, missing = votes_of(a, defn)
        vb, _ = votes_of(b, defn)
        res['repeat'][name] = {'questions': len(a), 'same_text': len(same), 'different': sorted(set(a) - set(same)), 'same_vote': sum(1 for q in va if va[q] == vb[q])}
        res['votes'][name], res['missing'][name] = va, missing
        res['against_people'][name] = against_people(va, gold)
        mine[name] = va
    council = council_round_1(defn)
    if len(council) != 8:
        stop('the council of grounding 60 does not have eight models')
    for m, v in council.items():
        res['against_people'][m + ' (council, round 1)'] = against_people(v, gold)
    sel, theirs = series['selected'], series['votes']
    take = lambda v: {q: v.get(q) for q in sel}  # noqa: E731
    g20 = {q: gold[q] for q in sel if q in gold}
    eight = {m: take(v) for m, v in theirs.items()}
    ten = dict(eight, **{m: take(v) for m, v in mine.items()})
    res['on_the_20'] = {'selected': sel, 'eight': brief(measure({'options': labels, 'votes': eight, 'gold': g20})), 'ten': brief(measure({'options': labels, 'votes': ten, 'gold': g20}))}
    if res['on_the_20']['eight']['effective_voters'] != series['measure']['effective_voters']:
        stop('the eight models do not give the published number of the third series')
    # the same over all 60 questions, with the first round of the set's own council in place of the third series
    c60 = {m: dict(v) for m, v in council.items()}
    res['on_all_60'] = {'eight': brief(measure({'options': labels, 'votes': c60, 'gold': gold})), 'ten': brief(measure({'options': labels, 'votes': dict(c60, **mine), 'gold': gold}))}
    return res


def main(argv):
    policy = load(HERE, 'check_policy.json')
    outputs, meta, ids = {}, [], set()
    for name, files in MODELS:
        outputs[name] = []
        for f in files:
            b = load(HERE, f)
            r = J.check_bundle(b, policy)
            if r['verdict'] != 'VERIFIED':
                stop('%s is %s' % (f, r['verdict']))
            boot = b['records'][0]['body']
            i = sha_boot(boot)
            if i in ids:
                stop('%s is a boot already counted' % f)
            ids.add(i)
            blocks = [x['body']['block']['height'] for x in b['records']]
            meta.append({'file': f, 'model': boot['weights']['name'], 'weights_sha256': boot['weights']['sha256'], 'boot': i, 'blocks': [min(blocks), max(blocks)],
                         'answers': sum(1 for x in b['records'] if x['kind'] == 'answer')})
            outputs[name].append(texts(b))
    res = compute(outputs, meta)
    text = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'results.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                stop('results.json is not what these bundles give')
        print('JUDGE_RESULTS_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    for m, r in res['repeat'].items():
        print('%s: %d of %d texts the same in both boots; right on %d of %d; %d votes missing' % (m, r['same_text'], r['questions'], res['against_people'][m]['right'], res['against_people'][m]['questions'], len(res['missing'][m])))
    for k, what in (('on_the_20', 'the 20 questions of the third series'), ('on_all_60', 'all 60 questions')):
        print('%s: eight models %s effective voters, ten %s' % (what, res[k]['eight']['effective_voters'], res[k]['ten']['effective_voters']))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
