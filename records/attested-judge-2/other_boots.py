#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The boots of the council's runs that are not counted: why each one is not, and whether what it did answer is the same text as
in the counted boot of that model. Written after the runs, when it was known that there are such boots.

    python3 other_boots.py            write other_boots.json
    python3 other_boots.py --check    the same again, compared with other_boots.json; the last line is OTHER_BOOTS_VERIFIED

other_boots/<model>__<start, UTC>__bundle.json is the bundle of a boot that came to its end, __error.json what a boot wrote that
did not. A bundle here may fail the check "complete", because an item has no answer; every other check has to pass. Standard
library and this repository's own files only; no network."""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'python'))
import yoriai_attested_judge as J  # noqa: E402
from yoriai_judge_replay import sha_boot  # noqa: E402


def stop(msg):
    raise SystemExit('STOP: ' + msg)


def load(*path):
    with open(os.path.join(HERE, *path), encoding='utf-8') as f:
        return json.load(f)


def answers(bundle):
    return {r['body']['item']: r['body'] for r in bundle['records'] if r['kind'] == 'answer'}


def compute():
    policy = load('check_policy.json')
    d = os.path.join(HERE, 'other_boots')
    out = []
    for name in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        model, start, kind = name[:-5].split('__')
        x = load('other_boots', name)
        if kind == 'error':
            out.append({'file': 'other_boots/' + name, 'model': model, 'start': start, 'answers': 0, 'why': x['error']})
            continue
        r = J.check_bundle(x, policy)
        fell = [c[0] for c in r['checks'] if c[1] == 'fail']
        if [c for c in fell if c != 'complete']:
            stop('%s fails %s' % (name, ', '.join(fell)))
        boot = x['records'][0]['body']
        if boot['weights']['name'] != model:
            stop('%s is not a boot of %s' % (name, model))
        mine, counted = answers(x), answers(load('bundle_%s.json' % model))
        if set(mine) != set(counted):
            stop('%s holds other items than the counted boot' % name)
        got = [q for q in mine if mine[q]['output_sha256'] is not None]
        out.append({'file': 'other_boots/' + name, 'model': model, 'start': start, 'boot': sha_boot(boot), 'verdict': r['verdict'], 'answers': len(got),
                    'without_answer': {q: mine[q]['error'] for q in sorted(mine) if mine[q]['output_sha256'] is None},
                    'same_text_as_counted': sum(1 for q in got if mine[q]['output_sha256'] == counted[q]['output_sha256']),
                    'why': 'an item has no answer' if fell else 'another boot of the model was started before it'})
    return {'format': 'yoriai-attested-council-other-boots-v1', 'boots': out}


def main(argv):
    text = json.dumps(compute(), ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'other_boots.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                stop('other_boots.json is not what these files give')
        print('OTHER_BOOTS_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    for b in json.loads(text)['boots']:
        print('%s, started %s: %d answers, %s; %s' % (b['model'], b['start'], b['answers'], b.get('verdict', 'no bundle'), b['why'] if not b['answers'] else 'the same text as the counted boot for %d' % b['same_text_as_counted']))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
