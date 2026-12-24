#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Replay an attested judge's run (ATTESTED_JUDGE.md, "Replaying a run"): the same request bytes, sent to a llama.cpp
server of your own on the same weights, and the answers' texts compared with the run's. Nothing of YORIAI's and no
enclave has to be trusted for this: the weights come from their publisher, llama.cpp from its own repository, and the
bytes sent are the ones in the bundle. Standard library only.

    python3 yoriai_judge_replay.py args BUNDLE.json WEIGHTS.gguf [--port 8091] [--threads 4]
    python3 yoriai_judge_replay.py run BUNDLE.json WEIGHTS.gguf [--port 8091] [--out REPLAY.json] [--first N]

args prints the server's command line, the one in the bundle's boot record with your file and port in it. Start
llama-server (llama.cpp at the commit in enclave/judge/policy.json) with it, then run. run hashes WEIGHTS.gguf and
stops unless its size and SHA-256 are the ones in the boot record, asks the server which file it serves, sends every
recorded request in order, and prints for each answer whether its text has the SHA-256 the record holds. The last line
is REPLAY_SAME n of n, or REPLAY_DIFFERS with the count. A different text is no proof of a false record: llama.cpp does
not promise the same bits on every CPU and build. The same texts leave nothing to explain."""

import base64
import hashlib
import http.client
import json
import os
import platform
import sys
import time

BUNDLE_FORMAT = 'yoriai-attested-judge-bundle-v1'


def sha(b):
    return hashlib.sha256(b).hexdigest()


def file_sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 22), b''):
            h.update(chunk)
    return h.hexdigest()


def output_text(raw):
    """choices[0].message.content of the server's answer, or None."""
    try:
        t = json.loads(raw.decode('utf-8'))['choices'][0]['message']['content']
        return t if isinstance(t, str) else None
    except (ValueError, KeyError, IndexError, TypeError):
        return None


def load(path):
    with open(path, encoding='utf-8') as f:
        b = json.load(f)
    if not isinstance(b, dict) or b.get('format') != BUNDLE_FORMAT:
        sys.exit('not a ' + BUNDLE_FORMAT + ' bundle')
    boot = b['records'][0]
    if boot.get('kind') != 'boot':
        sys.exit('the bundle does not start with a boot record')
    ex = {e['seq']: e for e in b.get('exchanges', [])}
    asked = [r for r in b['records'] if r['kind'] == 'answer' and r['body']['request_sha256'] is not None]
    for r in asked:
        q = base64.b64decode(ex[r['seq']]['request_b64'])
        if sha(q) != r['body']['request_sha256']:
            sys.exit('record %d: the request bytes are not the ones it names' % r['seq'])
    return boot['body'], asked, ex


def server_args(boot, weights, port, threads=None):
    out = [weights if a == '<weights>' else str(port) if a == '<port>' else a for a in boot['llama']['args']]
    if threads:
        for flag in ('-t', '-tb'):
            out[out.index(flag) + 1] = str(threads)
    return out


def call(port, method, path, body=None):
    c = http.client.HTTPConnection('127.0.0.1', port, timeout=3600)
    try:
        c.request(method, path, body, {'content-type': 'application/json'} if body else {})
        r = c.getresponse()
        return r.status, r.read()
    finally:
        c.close()


def cpu():
    """The CPU's name and the vector instructions llama.cpp cares about, for the report."""
    try:
        with open('/proc/cpuinfo', encoding='utf-8') as f:
            lines = f.read().split('\n')
        name = next((x.split(':', 1)[1].strip() for x in lines if x.startswith('model name')), platform.machine())
        flags = next((x.split(':', 1)[1].split() for x in lines if x.startswith('flags')), [])
        want = ('avx2', 'fma', 'f16c', 'avx512f', 'avx512_vnni', 'avx512_bf16', 'avx512_vbmi', 'avx512vbmi', 'amx_int8')
        return {'name': name, 'flags': [x for x in want if x in flags]}
    except OSError:
        return {'name': platform.processor() or platform.machine(), 'flags': []}


def run(boot, asked, ex, weights, port, first=None, out=None):
    w = boot['weights']
    size = os.path.getsize(weights)
    if size != w['size']:
        sys.exit('%s has %d bytes, the run\'s weights have %d' % (weights, size, w['size']))
    print('hashing %s (%d bytes) ...' % (weights, size), flush=True)
    got = file_sha(weights)
    if got != w['sha256']:
        sys.exit('%s has SHA-256 %s, the run\'s weights have %s' % (weights, got, w['sha256']))
    print('weights: %s, SHA-256 %s, the file the run names' % (w['name'], got))
    st, raw = call(port, 'GET', '/props')
    if st != 200:
        sys.exit('the server answers /props with HTTP %d' % st)
    props = json.loads(raw.decode('utf-8'))
    if os.path.basename(str(props.get('model_path'))) != os.path.basename(weights):
        sys.exit('the server serves %s, not %s' % (props.get('model_path'), weights))
    print('server: %s (the run: %s)' % (props.get('build_info'), boot['llama']['build_info']))
    rows, same = [], 0
    todo = asked[:first] if first else asked
    for r in todo:
        t0 = time.time()
        st, raw = call(port, 'POST', '/v1/chat/completions', base64.b64decode(ex[r['seq']]['request_b64']))
        text = output_text(raw) if st == 200 else None
        h = None if text is None else sha(text.encode('utf-8'))
        ok = h is not None and h == r['body']['output_sha256']
        same += ok
        rows.append({'item': r['body']['item'], 'seq': r['seq'], 'output_sha256': h, 'recorded_sha256': r['body']['output_sha256'], 'same': ok, **({} if ok else {'text': text, 'status': st})})
        print('%-6s %s  %s  %.1f s' % (r['body']['item'], 'same  ' if ok else 'DIFFERS', (h or 'no text')[:16], time.time() - t0), flush=True)
    if out:
        with open(out, 'w', encoding='utf-8') as f:
            json.dump({'format': 'yoriai-judge-replay-v1', 'boot': sha_boot(boot), 'weights': {'name': w['name'], 'sha256': got}, 'server': props.get('build_info'), 'cpu': cpu(), 'same': same, 'of': len(todo), 'answers': rows}, f, ensure_ascii=False, indent=1)
            f.write('\n')
    print(('REPLAY_SAME %d of %d' if same == len(todo) else 'REPLAY_DIFFERS: the same text for %d of %d') % (same, len(todo)))
    return 0 if same == len(todo) else 1


def sha_boot(boot):
    """The boot id: the SHA-256 of the keyset's canonical bytes (LOG.md section 1)."""
    return sha(json.dumps(boot['keyset'], sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode('utf-8'))


def main(argv):
    if len(argv) < 4 or argv[1] not in ('args', 'run'):
        print(__doc__)
        return 2
    opt = {'--port': '8091', '--threads': None, '--out': None, '--first': None}
    rest = argv[4:]
    while rest:
        if rest[0] not in opt or len(rest) < 2:
            print(__doc__)
            return 2
        opt[rest[0]] = rest[1]
        rest = rest[2:]
    boot, asked, ex = load(argv[2])
    port = int(opt['--port'])
    if argv[1] == 'args':
        print(' '.join(server_args(boot, argv[3], port, opt['--threads'])))
        return 0
    return run(boot, asked, ex, argv[3], port, int(opt['--first']) if opt['--first'] else None, opt['--out'])


if __name__ == '__main__':
    sys.exit(main(sys.argv))
