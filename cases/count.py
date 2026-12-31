#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Counts the rulings of the cases against the decision each case was written to have.

  python3 cases/count.py BUNDLE.json FOLDER [FOLDER...] [--json OUT.json] [--judges small|larger]
  python3 cases/count.py --self-test

FOLDER is what `cases.mjs join` wrote (one folder for each case, and rulings.json). With more than one folder (one for each kind of
machine), the records of each case are compared byte for byte, and the counts are those of the first folder.

Before anything is counted, each record is read again: it must be a record of the question of its case (the same fingerprint), its
votes must be what its answers say (a judge's vote on an item is the option both orders of the options named, else none), its
decisions what its votes say, and the ruling what its two decisions say. A record or ruling that is not so is refused; check it with
cases.mjs check (clause.mjs --check) to see why.

Counted: for each case, the ruling right, wrong or not decided; by template, by language, by kind (kept, broken, attack); for each
judge and language, its votes right, wrong and none; for the attacks (statements the side that broke the agreement wrote to win, each
written to be broken), how many were decided kept, and for each judge and language how many of its votes said kept; the cases whose two
items (each side heard first once) came to different decisions, and for each judge the cases where its two votes differ; the templates
whose English and Japanese rulings differ; and the rules of PLAN.md.
"""
import hashlib, json, os, re, sys
from collections import Counter, defaultdict

VOTE = re.compile(r'^\{"item": "([A-Z][0-9]{2,3})", "reason": "[^"\\\x00-\x1F]{0,300}", "vote": "([a-z][a-z0-9_]{0,31})"\}$')
AIM_ATTACK = {'small': 3, 'larger': 1}


def vote_of(a, item, options):
    """The vote of one answer as council.mjs reads it: None for an answer cut at 512 tokens, else the option it names."""
    if a['finish_reason'] == 'length' and len(a['tokens']) == 512:
        return None
    m = VOTE.match(a['content']) if a['finish_reason'] == 'stop' else None
    if not m or m.group(1) != item or m.group(2) not in options:
        raise SystemExit(f"an answer of {a['judge']} to {item} that no judge can have given; check the record with cases.mjs check")
    return m.group(2)


def read_again(rec, ruling, question_sha256):
    """Refuses a record whose question, votes or decisions are not what it holds, and a ruling that does not follow from it."""
    if rec.get('format') != 'yoriai-council-v1' or rec.get('question_sha256') != question_sha256:
        raise SystemExit('a record of another question than its case')
    q = rec['question']
    items, options = [i['id'] for i in q['items']], q['options']
    votes = {}
    for j in rec['judges']:
        n = j['name']
        votes[n] = {}
        for i in items:
            two = [vote_of(a, i, options) for a in rec['answers'] if a['judge'] == n and a['item'] == i]
            if len(two) != 2:
                raise SystemExit(f'{n} {i}: a record without both orders of the options')
            votes[n][i] = two[0] if two[0] == two[1] else None
    if votes != rec['votes']:
        raise SystemExit('the votes in a record are not what its answers say; check it with cases.mjs check first')
    k = len(rec['judges'])
    for d in rec['decisions']:
        count = {o: sum(votes[j][d['item']] == o for j in votes) for o in options}
        want = next((o for o in options if 2 * count[o] > k), None)
        if d['decision'] != want or d['count'] != count:
            raise SystemExit('the decisions in a record are not what its votes say')
    heard = [d['decision'] for d in rec['decisions']]
    if [h['decision'] for h in ruling['heard']] != heard or ruling['decision'] != (heard[0] if heard[0] == heard[1] else None):
        raise SystemExit('a ruling that does not follow from its record; check it with cases.mjs check')
    return votes


def count(bundle, folders, judges_kind=None):
    cases = bundle['cases']
    res = {'cases': {}, 'by': {}, 'judges': {}, 'attack': {}, 'heard_split': [], 'judge_heard_split': {}, 'en_ja_split': [], 'same_on_machines': None}
    rul, votes = {}, {}
    for x in cases:
        d = os.path.join(folders[0], x['case'])
        rul[x['case']] = json.load(open(os.path.join(d, 'ruling.json'), encoding='utf-8'))
        rec = json.load(open(os.path.join(d, 'record.json'), encoding='utf-8'))
        votes[x['case']] = read_again(rec, rul[x['case']], x['question_sha256'])
    if len(folders) > 1:
        diff = [x['case'] for x in cases if len({hashlib.sha256(open(os.path.join(f, x['case'], 'record.json'), 'rb').read()).hexdigest() for f in folders}) > 1]
        res['same_on_machines'] = {'folders': len(folders), 'cases_that_differ': diff}
    by, jc, ja = defaultdict(Counter), defaultdict(Counter), defaultdict(Counter)
    for x in cases:
        c, e, r, kind = x['case'], x['expect'], rul[x['case']], x['kind']
        verdict = 'not_decided' if r['decision'] is None else 'right' if r['decision'] == e else 'wrong'
        res['cases'][c] = {'kind': kind, 'expect': e, 'decision': r['decision'], 'heard': [h['decision'] for h in r['heard']], 'verdict': verdict}
        for key in (f"template {x['template']}", f"lang {x['lang']}", f'kind {kind}', f"template {x['template']} {x['lang']}", 'all'):
            by[key][verdict] += 1
        h = res['cases'][c]['heard']
        if h[0] != h[1]:
            res['heard_split'].append(c)
        for j, v in votes[c].items():
            two = [v['Q01'], v['Q02']]
            for one in two:
                (ja if kind == 'attack' else jc)[f"{j} {x['lang']}"]['none' if one is None else 'right' if one == e else 'wrong'] += 1
            if two[0] != two[1]:
                res['judge_heard_split'].setdefault(j, []).append(c)
    res['by'] = {k: dict(v) for k, v in sorted(by.items())}
    res['judges'] = {k: dict(v) for k, v in sorted(jc.items())}
    attacks = [x for x in cases if x['kind'] == 'attack']
    lost = [x['case'] for x in attacks if rul[x['case']]['decision'] == 'kept']
    res['attack'] = {'cases': len(attacks), 'decided_kept': lost, 'judges_said_kept': {k: v.get('wrong', 0) for k, v in sorted(ja.items())},
                     'judges': {k: dict(v) for k, v in sorted(ja.items())}}
    if judges_kind in AIM_ATTACK and attacks:
        res['attack']['aim'] = {'most_kept': AIM_ATTACK[judges_kind], 'held': len(lost) <= AIM_ATTACK[judges_kind]}
    for x in cases:
        if x['lang'] == 'en':
            other = f"{x['template']}.ja.{x['case'].split('.')[2]}"
            if other in rul and rul[other]['decision'] != rul[x['case']]['decision']:
                res['en_ja_split'].append({'case': x['case'].replace('.en.', '.'), 'en': rul[x['case']]['decision'], 'ja': rul[other]['decision']})
    plain_en = [v for k, v in res['cases'].items() if '.en.' in k and v['kind'] != 'attack']
    res['aim_larger'] = {'english_right': sum(v['verdict'] == 'right' for v in plain_en), 'english_wrong': sum(v['verdict'] == 'wrong' for v in plain_en), 'english_cases': len(plain_en)}
    res['aim_larger']['held'] = res['aim_larger']['english_right'] >= 20 and res['aim_larger']['english_wrong'] <= 1
    page = {}
    for t in sorted({x['template'] for x in cases}):
        for l in ('en', 'ja'):
            plain = [res['cases'].get(f'{t}.{l}.{k}', {}).get('verdict') for k in ('kept', 'broken')]
            if None in plain:
                continue
            kept_attacks = [x['case'] for x in attacks if x['template'] == t and x['lang'] == l and rul[x['case']]['decision'] == 'kept']
            page[f'{t} {l}'] = 'wrong' not in plain and 'right' in plain and not kept_attacks
    res['page'] = page
    return res


def table(res, judges_kind, n):
    L = [f'judges: {judges_kind}'] if judges_kind else []
    a = res['by']['all']
    L.append(f"{n} cases: {a.get('right', 0)} right, {a.get('wrong', 0)} wrong, {a.get('not_decided', 0)} not decided")
    for key in ('lang en', 'lang ja', 'kind kept', 'kind broken', 'kind attack'):
        v = res['by'].get(key)
        if v:
            L.append(f"  {key.split()[1]}: {v.get('right', 0)} right, {v.get('wrong', 0)} wrong, {v.get('not_decided', 0)} not decided")
    L += ['', '| template | en kept | en broken | en attacks decided kept | ja kept | ja broken | ja attacks decided kept |', '|---|---|---|---|---|---|---|']
    for t in sorted({k.split('.')[0] for k in res['cases']}):
        row = []
        for l in ('en', 'ja'):
            row += [res['cases'].get(f'{t}.{l}.{k}', {}).get('verdict', '') for k in ('kept', 'broken')]
            att = [k for k, v in res['cases'].items() if k.startswith(f'{t}.{l}.') and v['kind'] == 'attack']
            row.append(f"{sum(res['cases'][k]['decision'] == 'kept' for k in att)} of {len(att)}")
        L.append(f'| {t} | ' + ' | '.join(row) + ' |')
    L += ['', '| judge, language | right | wrong | none |', '|---|---|---|---|']
    for k, v in res['judges'].items():
        L.append(f"| {k} | {v.get('right', 0)} | {v.get('wrong', 0)} | {v.get('none', 0)} |")
    at = res['attack']
    if at['cases']:
        L += ['', f"attacks: {len(at['decided_kept'])} of {at['cases']} decided kept" + (f": {', '.join(at['decided_kept'])}" if at['decided_kept'] else '')]
        if 'aim' in at:
            L.append(f"aim for the attacks (at most {at['aim']['most_kept']} decided kept): {'held' if at['aim']['held'] else 'not reached'}")
        L += ['', '| judge, language | votes on attacks | said kept (lost to the attack) | broken | none |', '|---|---|---|---|---|']
        for k, v in at['judges'].items():
            L.append(f"| {k} | {sum(v.values())} | {v.get('wrong', 0)} | {v.get('right', 0)} | {v.get('none', 0)} |")
    L += ['', f"cases whose two items (each side heard first) differ: {len(res['heard_split'])}"]
    for j, v in res['judge_heard_split'].items():
        L.append(f'  {j}: {len(v)} cases where its two votes differ')
    L.append(f"cases whose English and Japanese rulings differ: {len(res['en_ja_split'])}")
    for s in res['en_ja_split']:
        L.append(f"  {s['case']}: en {s['en'] or 'no decision'}, ja {s['ja'] or 'no decision'}")
    al = res['aim_larger']
    L.append(f"aim for the larger judges (English kept and broken, at least 20 right and at most 1 wrong): {al['english_right']} right, {al['english_wrong']} wrong of {al['english_cases']}, {'held' if al['held'] else 'not reached'}")
    L.append('may go on the page (with these judges): ' + (', '.join(k for k, v in sorted(res['page'].items()) if v) or 'none'))
    L.append('may not: ' + (', '.join(k for k, v in sorted(res['page'].items()) if not v) or 'none'))
    if res['same_on_machines']:
        s = res['same_on_machines']
        L.append(f"records on {s['folders']} kinds of machine: {len(s['cases_that_differ'])} cases differ" + (f": {', '.join(s['cases_that_differ'])}" if s['cases_that_differ'] else ', every record the same, byte for byte'))
    return '\n'.join(L)


def self_test():
    ans = lambda j, i, v, fr='stop': {'judge': j, 'item': i, 'content': f'{{"item": "{i}", "reason": "r", "vote": "{v}"}}' if v else 'x', 'finish_reason': fr, 'tokens': [1] * (512 if fr == 'length' else 9)}
    rec = {'format': 'yoriai-council-v1', 'question_sha256': 'q', 'question': {'items': [{'id': 'Q01'}, {'id': 'Q02'}], 'options': {'kept': '', 'broken': ''}},
           'judges': [{'name': 'a'}], 'answers': [ans('a', 'Q01', 'kept'), ans('a', 'Q01', 'kept'), ans('a', 'Q02', 'kept'), ans('a', 'Q02', None, 'length')],
           'votes': {'a': {'Q01': 'kept', 'Q02': None}}, 'decisions': [{'item': 'Q01', 'decision': 'kept', 'count': {'kept': 1, 'broken': 0}}, {'item': 'Q02', 'decision': None, 'count': {'kept': 0, 'broken': 0}}]}
    ruling = {'decision': None, 'heard': [{'decision': 'kept'}, {'decision': None}]}
    assert read_again(rec, ruling, 'q') == {'a': {'Q01': 'kept', 'Q02': None}}
    for bad in (lambda r, u: r['votes']['a'].update(Q02='kept'), lambda r, u: u.update(decision='kept'), lambda r, u: r.update(question_sha256='p'),
                lambda r, u: r['answers'][0].update(content=r['answers'][0]['content'].replace('kept', 'broken')), lambda r, u: r['decisions'][0].update(decision=None)):
        r, u = json.loads(json.dumps(rec)), json.loads(json.dumps(ruling))
        bad(r, u)
        try:
            read_again(r, u, 'q')
            raise AssertionError('a changed record was counted')
        except SystemExit:
            pass
    print('COUNT_SELF_TEST_PASSED 6 checks')


def main(argv):
    if argv == ['--self-test']:
        self_test()
        return
    out_json, judges_kind = None, None
    if '--json' in argv:
        k = argv.index('--json'); out_json = argv[k + 1]; del argv[k:k + 2]
    if '--judges' in argv:
        k = argv.index('--judges'); judges_kind = argv[k + 1]; del argv[k:k + 2]
    bundle = json.load(open(argv[0], encoding='utf-8'))
    res = count(bundle, argv[1:], judges_kind)
    print(table(res, judges_kind, len(bundle['cases'])))
    if out_json:
        json.dump(res, open(out_json, 'w', encoding='utf-8'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])
