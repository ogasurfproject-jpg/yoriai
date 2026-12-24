#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The replays of the attested judge's first runs (comparison 2 of enclave/JUDGE_PLAN_1.md): how many answers came out with the
same text on machines of GitHub's, and how many with the same vote.

    python3 replays.py            write replays.json
    python3 replays.py --check    count again and compare with replays.json; the last line is JUDGE_REPLAYS_VERIFIED

replays/ holds what python/yoriai_judge_replay.py wrote on each machine. This program checks that each file is about a
boot of this folder and names the SHA-256 the boot's records hold for every answer, then counts. Standard library and
this repository's own files only; no network."""

import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'python'))
from yoriai_enclave_answer import vote_of_text  # noqa: E402

SERVERS = {'image_binary': "the image's own llama-server", 'other_build': 'the same commit of llama.cpp, built on the runner for AVX2'}


def load(*path):
    with open(os.path.join(HERE, *path), encoding='utf-8') as f:
        return json.load(f)


def compute():
    results = load('results.json')
    with open(os.path.join(ROOT, 'datasets', 'grounding-60-en', 'questions.json'), encoding='utf-8') as f:
        defn = json.load(f)
    boots = {b['boot']: b for b in results['boots']}
    out = []
    for name in sorted(os.listdir(os.path.join(HERE, 'replays'))):
        r = load('replays', name)
        b = boots[r['boot']]
        votes = results['votes'][next(m for m in results['votes'] if b['model'].startswith(m))]
        recorded = {x['body']['item']: x['body']['output_sha256'] for x in load(b['file'])['records'] if x['kind'] == 'answer'}
        if r['weights']['sha256'] != b['weights_sha256'] or {a['item']: a['recorded_sha256'] for a in r['answers']} != recorded:
            raise SystemExit('STOP: %s is not a replay of %s' % (name, b['file']))
        same, moved = 0, []
        for a in r['answers']:
            if a['output_sha256'] == a['recorded_sha256']:
                same += 1
                continue
            if hashlib.sha256(a['text'].encode('utf-8')).hexdigest() != a['output_sha256']:
                raise SystemExit('STOP: %s: the text of %s is not the one it names' % (name, a['item']))
            v = vote_of_text(a['text'], defn, a['item'])[0]
            if v != votes[a['item']]:
                moved.append({'question': a['item'], 'run': votes[a['item']], 'replay': v})
        out.append({'file': 'replays/' + name, 'bundle': b['file'], 'server': next(v for k, v in SERVERS.items() if k in name), 'workflow_run': name[:-5].rsplit('_', 1)[1],
                    'cpu': r['cpu']['name'], 'avx512': 'avx512f' in r['cpu']['flags'], 'questions': len(recorded), 'same_text': same, 'same_vote': len(recorded) - len(moved), 'votes_changed': moved})
    return {'format': 'yoriai-attested-judge-replays-v1', 'replays': out}


def main(argv):
    text = json.dumps(compute(), ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'replays.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                raise SystemExit('STOP: replays.json is not what these files give')
        print('JUDGE_REPLAYS_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    for r in json.loads(text)['replays']:
        print('%s, %s, %s: the same text for %d of %d, the same vote for %d' % (r['bundle'], r['server'], r['cpu'], r['same_text'], r['questions'], r['same_vote']))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
