#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Does a model of enclave/judge/policy.json load and answer in a form that can be read? Asked before a council's runs, on
four trial questions that are in none of the published sets (enclave/JUDGE_PLAN_3.md, "Who sits").

    python3 enclave/judge/smoke.py names                     the names of the policy's models that llama-server runs, in order, as a JSON list
    python3 enclave/judge/smoke.py field NAME url|size|sha256
    python3 enclave/judge/smoke.py args NAME WEIGHTS.gguf    llama-server's command line, as the judge starts it
    python3 enclave/judge/smoke.py ask NAME --out OUT.json   ask the server on 127.0.0.1 and write the report
    python3 enclave/judge/smoke.py failed NAME WHY --out OUT.json

The report says for each question whether the reply holds exactly one readable vote. Whether the vote is right is not
looked at: a right answer is not marked anywhere in this file. Standard library and this repository's files only."""

import http.client
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE, os.path.join(ROOT, 'python')]
import make_job  # noqa: E402
from yoriai_enclave_answer import vote_of_text  # noqa: E402

TRIALS = {'grounding-60-en': [('T01', 'Source: The night bus runs every 40 minutes and stops at the harbor.\nAnswer: The night bus stops at the harbor.'),
                              ('T02', 'Source: The bakery sold out of rye bread by noon on Friday.\nAnswer: The bakery sold out of rye bread because of a festival.')],
          'following-60-en': [('T03', 'Request: Say hello to a new neighbor.\nRule: Write exactly two sentences.\nResponse:\nHello and welcome to the street. Knock on our door if you need anything.'),
                              ('T04', 'Request: Name a fruit.\nRule: Do not use the letter e.\nResponse:\nA ripe pear.')]}


def policy():
    with open(os.path.join(HERE, 'policy.json'), encoding='utf-8') as f:
        return json.load(f)


def model(name):
    m = [x for x in policy()['models'] if x['name'] == name]
    if len(m) != 1:
        raise SystemExit('no model named ' + name)
    return m[0]


def server_args(weights):
    """The same list as llamaArgs in judge_enclave.mjs."""
    p = policy()['llama']
    s = p['server']
    return ['-m', weights, '--host', '127.0.0.1', '--port', str(p['port']), '-t', str(s['threads']), '-tb', str(s['threads_batch']), '-c', str(s['ctx_size']),
            '-b', str(s['batch_size']), '-ub', str(s['ubatch_size']), '-np', '1', '--no-cont-batching', '--no-cache-prompt', '-fa', s['flash_attn'],
            '--no-webui', '--no-slots', '--jinja', '--offline', '--log-disable']


def ask(name):
    p = policy()
    rows = []
    for s, trials in TRIALS.items():
        with open(os.path.join(ROOT, 'datasets', s, 'questions.json'), encoding='utf-8') as f:
            defn = json.load(f)
        published = {x['text'] for x in defn['items']}
        defn['items'] = [{'id': q, 'text': t} for q, t in trials]
        if published & {t for _, t in trials}:
            raise SystemExit('a trial question is one of ' + s)
        for it in make_job.items_of(defn):
            body = json.dumps({'messages': it['messages'], 'max_tokens': p['generation']['max_tokens_cap'], 'stream': False, **p['generation']['request']}, ensure_ascii=False).encode('utf-8')
            row = {'question': it['id'], 'http': None, 'text': None, 'finish': None, 'readable': False, 'why': None}
            try:
                c = http.client.HTTPConnection('127.0.0.1', p['llama']['port'], timeout=1800)
                c.request('POST', '/v1/chat/completions', body, {'content-type': 'application/json'})
                r = c.getresponse()
                row['http'], raw = r.status, r.read()
            except (OSError, http.client.HTTPException) as e:
                raw = repr(e).encode('utf-8')
            if row['http'] == 200:
                ch = json.loads(raw.decode('utf-8'))['choices'][0]
                row.update(text=ch['message'].get('content'), finish=ch.get('finish_reason'))
                vote, why = vote_of_text(row['text'], defn, it['id']) if isinstance(row['text'], str) else (None, 'no text')
                row.update(readable=vote is not None, why=why)
            else:
                row['why'] = raw.decode('utf-8', 'replace')[:300]
            rows.append(row)
            print('%s HTTP %s %s %s' % (it['id'], row['http'], row['finish'], 'readable' if row['readable'] else 'NOT READABLE: %s' % row['why']))
            print('    ' + repr(row['text'])[:400])
    return rows


def write(path, name, rows, why=None):
    ok = bool(rows) and all(r['readable'] for r in rows)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'format': 'yoriai-judge-smoke-v1', 'model': name, 'sha256': model(name)['sha256'], 'ok': ok, 'why': why, 'answers': rows}, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('SMOKE_OK ' + name if ok else 'SMOKE_FAILED %s %s' % (name, why or '%d of %d replies not readable' % (sum(not r['readable'] for r in rows), len(rows))))


def main(argv):
    a = argv[1:]
    if a == ['names']:
        print(json.dumps([m['name'] for m in policy()['models'] if m.get('engine') != 'portable']))
    elif len(a) == 3 and a[0] == 'field' and a[2] in ('url', 'size', 'sha256'):
        print(model(a[1])[a[2]])
    elif len(a) == 3 and a[0] == 'args':
        model(a[1])
        print(' '.join(server_args(a[2])))
    elif len(a) == 4 and a[0] == 'ask' and a[2] == '--out':
        model(a[1])
        write(a[3], a[1], ask(a[1]))
    elif len(a) == 5 and a[0] == 'failed' and a[3] == '--out':
        write(a[4], a[1], [], a[2][:300])
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
