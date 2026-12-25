#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The replays of the council of eight open models (enclave/JUDGE_PLAN_3.md, and comparison 1 of JUDGE_PLAN_2.md): how many of each
model's 180 answers came out with the same text on a machine of GitHub's, and how many with the same vote.

    python3 replays.py            write replays.json
    python3 replays.py --check    count again and compare with replays.json; the last line is COUNCIL_REPLAYS_VERIFIED

replays/ holds what python/yoriai_judge_replay.py wrote on each machine, as <model>__<server>__<workflow run>.json. This
program checks that each file is about a boot of this folder and names the SHA-256 the boot's records hold for every answer,
then counts. Standard library and this repository's own files only; no network."""

import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'python'))
from yoriai_enclave_answer import vote_of_text  # noqa: E402

SERVERS = {'image_binary': "the image's own llama-server", 'other_build': 'the same commit of llama.cpp, built on the runner for AVX2'}


def stop(msg):
    raise SystemExit('STOP: ' + msg)


def load(*path):
    with open(os.path.join(*path), encoding='utf-8') as f:
        return json.load(f)


def compute():
    results = load(HERE, 'results.json')
    defns = {s: load(ROOT, 'datasets', s, 'questions.json') for s in results['sets']}
    where = {it['id']: s for s, d in defns.items() for it in d['items']}
    boots = {b['boot']: b for b in results['boots']}
    out = []
    if not os.path.isdir(os.path.join(HERE, 'replays')):
        stop('there are no replays yet')
    for name in sorted(os.listdir(os.path.join(HERE, 'replays'))):
        model, server, run = name[:-5].split('__')
        r = load(HERE, 'replays', name)
        b = boots.get(r['boot'])
        if b is None or b['model'] != model or r['weights']['sha256'] != b['weights_sha256']:
            stop('%s is not about a boot of this folder' % name)
        recorded = {x['body']['item']: x['body']['output_sha256'] for x in load(HERE, b['file'])['records'] if x['kind'] == 'answer'}
        if {a['item']: a['recorded_sha256'] for a in r['answers']} != recorded or len(r['answers']) != len(recorded):
            stop('%s does not hold the recorded SHA-256 of every answer of %s' % (name, b['file']))
        same, moved = 0, []
        for a in r['answers']:
            if a['output_sha256'] is not None and a['output_sha256'] == a['recorded_sha256']:
                same += 1
                continue
            if 'text' not in a or (a['text'] is not None and hashlib.sha256(a['text'].encode('utf-8')).hexdigest() != a['output_sha256']):
                stop('%s: the text of %s is not the one it names' % (name, a['item']))
            s = where[a['item']]
            v = None if a['text'] is None else vote_of_text(a['text'], defns[s], a['item'])[0]
            was = results['sets'][s]['votes'][model][a['item']]
            if v != was:
                moved.append({'question': a['item'], 'run': was, 'replay': v})
        out.append({'file': 'replays/' + name, 'model': model, 'bundle': b['file'], 'server': SERVERS[server], 'workflow_run': run, 'cpu': r['cpu']['name'],
                    'avx512': 'avx512f' in r['cpu']['flags'], 'questions': len(recorded), 'same_text': same, 'same_vote': len(recorded) - len(moved), 'votes_changed': moved})
    return {'format': 'yoriai-attested-council-replays-v1', 'replays': out}


def main(argv):
    text = json.dumps(compute(), ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'replays.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                stop('replays.json is not what these files give')
        print('COUNCIL_REPLAYS_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    for r in json.loads(text)['replays']:
        print('%s, %s, %s: the same text for %d of %d, the same vote for %d' % (r['model'], r['server'], r['cpu'], r['same_text'], r['questions'], r['same_vote']))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
