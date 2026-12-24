#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The question files of the attested judge (enclave/judge/jobs/), made from the published sets.

    python3 enclave/judge/make_job.py            write every file named in JOBS
    python3 enclave/judge/make_job.py --check    make them again and compare; the last line is JOBS_VERIFIED

One question per call. The texts are the ones the enclave fetch program sends for a set (ENCLAVE_FETCH.md section 7):
grounding-60-en.json came from that program's run config, and this file has to give the same bytes for it. Standard
library only."""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
JOBS = {'grounding-60-en': ['grounding-60-en'], 'people-180-en': ['grounding-60-en', 'following-60-en', 'scope-60-en']}
SYSTEM = "%s\nYou are one member of a council. You cannot see the other members' votes. Choose exactly one of the options for every item. There is no option to abstain."
USER = ("%s\n\nPurpose: %s\n\nOptions (id: meaning):\n%s\n\nItems:\n[%s] %s\n\nReply with JSON of the following form only. Do not write anything before or after it.\n"
        "Put the key %s in votes, its value being an option id (%s). reasons uses the same key, within %d characters.\n"
        '{"votes": {"%s": "<id>"}, "reasons": {"%s": "reason"}}')


def items_of(defn):
    opts = '\n'.join('  %s: %s. %s' % (o['id'], o['label'], o['desc']) for o in defn['options'])
    ids = ', '.join(o['id'] for o in defn['options'])
    for it in defn['items']:
        q = it['id']
        yield {'id': q, 'messages': [{'role': 'system', 'content': SYSTEM % defn['role_prompt']},
                                     {'role': 'user', 'content': USER % (defn['title'], defn['purpose'], opts, q, it['text'], q, ids, defn['reason_chars'], q, q)}]}


def job(sets):
    items = []
    for s in sets:
        with open(os.path.join(ROOT, 'datasets', s, 'questions.json'), encoding='utf-8') as f:
            items += items_of(json.load(f))
    if len({x['id'] for x in items}) != len(items):
        raise SystemExit('STOP: two questions share an id')
    return (json.dumps({'format': 'yoriai-judge-job-v1', 'items': items}, ensure_ascii=False, indent=1) + '\n').encode('utf-8')


def main(argv):
    for name, sets in JOBS.items():
        p = os.path.join(HERE, 'jobs', name + '.json')
        b = job(sets)
        if '--check' in argv:
            with open(p, 'rb') as f:
                if f.read() != b:
                    raise SystemExit('STOP: %s is not what the sets give' % name)
        else:
            with open(p, 'wb') as f:
                f.write(b)
    if '--check' in argv:
        print('JOBS_VERIFIED')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
