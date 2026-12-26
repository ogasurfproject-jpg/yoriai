#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""The signed answers of this folder, asked again on GitHub's machines (enclave/JUDGE_PLAN_4.md, "What will be compared", 2): for how
many are the text, the tokens and the bits of every logit the ones the enclave signed.

    python3 replays.py            write replays.json
    python3 replays.py --check    count again and compare with replays.json; the last line is PORTABLE_REPLAYS_VERIFIED

replays/ holds what portable/replay.mjs wrote on each machine, as <model>__<runner>__<first question>.json. This program checks
that each report is about the bundle beside it, on the module and the weights its boot names, and compares the SHA-256 of the
logits that each machine computed with the signed one itself. Whether the text and the tokens were the same is read from the
report. Standard library and this repository's own files only; no network."""

import base64
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def stop(msg):
    raise SystemExit('STOP: ' + msg)


def signed(model):
    """(SHA-256 of the bundle's file, its boot record, {seq: (question, signed SHA-256 of the logits)})."""
    with open(os.path.join(HERE, 'bundle_%s.json' % model), 'rb') as f:
        raw = f.read()
    b = json.loads(raw.decode('utf-8'))
    ex = {e['seq']: base64.b64decode(e['response_b64']) for e in b['exchanges'] if e.get('response_b64')}
    out = {}
    for r in b['records']:
        if r['kind'] == 'answer' and r['body']['output_sha256'] is not None:
            if hashlib.sha256(ex[r['seq']]).hexdigest() != r['body']['response_sha256']:
                stop('bundle_%s.json, record %d: the bytes are not the ones it names' % (model, r['seq']))
            out[r['seq']] = (r['body']['item'], json.loads(ex[r['seq']].decode('utf-8'))['portable']['logits_sha256'])
    return hashlib.sha256(raw).hexdigest(), b['records'][0]['body'], out


def compute():
    cache, files, cover, other = {}, [], {}, []
    folder = os.path.join(HERE, 'replays')
    for name in sorted(os.listdir(folder)):
        model, runner, first = name[:-5].split('__')
        with open(os.path.join(folder, name), encoding='utf-8') as f:
            r = json.load(f)
        if model not in cache:
            cache[model] = signed(model)
        sha, boot, answers = cache[model]
        if r['format'] != 'yoriai-portable-replay-v1' or r['bundle_sha256'] != sha or r['model'] != model or r['weights_sha256'] != boot['weights']['sha256'] \
                or r['wasm_sha256'] != boot['llama']['build_info'].split('-')[-1]:
            stop('%s is not about the run of %s in this folder' % (name, model))
        kind = r['machine']['cpu'].split(',')[0]
        n = {'text': 0, 'tokens': 0, 'bits': 0}
        for a in r['answers']:
            q, want = answers[a['seq']]
            if q != a['item'] or a['logits'] != (a['logits_sha256'] == want):
                stop('%s, %s: the report does not agree with the signed record' % (name, a['item']))
            n['text'] += a['text'] is True
            n['tokens'] += a['tokens'] is True
            n['bits'] += a['logits'] is True
            c = cover.setdefault(model, {}).setdefault(kind, {})
            c[q] = c.get(q, True) and a['text'] is True and a['tokens'] is True and a['logits'] is True
            if not (a['text'] is True and a['tokens'] is True and a['logits'] is True):
                other.append({'file': name, 'question': q, 'text': a['text'], 'tokens': a['tokens'], 'logits': a['logits']})
        files.append({'file': 'replays/' + name, 'model': model, 'runner': runner, 'machine': r['machine']['cpu'], 'node': r['machine']['node'], 'answers': len(r['answers']),
                      'same_text': n['text'], 'same_tokens': n['tokens'], 'same_bits': n['bits']})
    return {'format': 'yoriai-portable-council-replays-v1', 'files': files, 'different': other,
            'models': {m: {'signed_answers': len(cache[m][2]), **{k: {'asked_again': len(c), 'same': sum(c.values())} for k, c in sorted(x.items())}} for m, x in sorted(cover.items())}}


def main(argv):
    x = compute()
    text = json.dumps(x, ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    p = os.path.join(HERE, 'replays.json')
    if '--check' in argv:
        with open(p, encoding='utf-8') as f:
            if f.read() != text:
                stop('replays.json is not what these files give')
        print('PORTABLE_REPLAYS_VERIFIED')
        return 0
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
    for m, k in x['models'].items():
        print('%s: %d signed answers; %s' % (m, k['signed_answers'], '; '.join('%s %d of %d the same' % (o, v['same'], v['asked_again']) for o, v in k.items() if o != 'signed_answers')))
    print('%d of %d replays gave the signed text, tokens and bits' % (sum(f['answers'] for f in x['files']) - len(x['different']), sum(f['answers'] for f in x['files'])))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
