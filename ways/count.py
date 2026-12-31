#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Counts records of the practice set against its answers.

  python3 ways/count.py ANSWERS.json RECORD.json... [--question QUESTION.json] [--json OUT.json]
  python3 ways/count.py --self-test

With --question, a record of another question (another fingerprint than the file's) is refused: a record is counted against the
answers of the practice set only when it is a record of that set. The votes in the record are read again from its answers before
anything is counted, and a record whose votes are not those is refused; check it with ways.mjs to see why.

For each record (yoriai-council-v1 or yoriai-council-ways-v0): for each judge, right, wrong and no vote (and why there is
none: cut off, or turned with the order of the options); for the council, decided, right and wrong, with all four and with
exactly three; the same by level and by kind; for each stage, how often the values the item turns on are in what the judge
wrote; and for each wrong vote, where it went wrong, as far as a program can tell from the values on the way (trace) and
the judge's own words; for each judge, how many answers at any stage were cut off at their room (the rule that puts a way out of the
choice counts every stage); and the tokens of all its answers together (the second tie-break of the choice):

  calc_right_vote_wrong  every value the item turns on is in what the judge wrote, and the vote is still wrong
  date_wrong             a date, day count or time the item turns on is not there, and the judge wrote dates or numbers
  sum_wrong              an amount the item turns on is not there, and the judge wrote numbers
  no_working             the item turns on values that had to be worked out, and the judge wrote no digit at all
  exception              an item with an exception or a condition (unless, but if, only if, notice, extension), none of the above
  misread                an item of one comparison with nothing to work out (level 1), none of the above
  other                  none of these

A value counts as one the item turns on only when it had to be worked out: a date or a number that the promise states is
not one (what happened may state it: a deadline that falls on the day of the act). The program does not read meaning: a value can be in the text for another reason, and a judge can work it out
right and not write it.
"""
import json, re, sys
from collections import Counter, defaultdict

MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
MON = {m[:3]: i + 1 for i, m in enumerate(MONTHS)}
DATE_KEYS = {'deadline', 'deadline_used', 'due_used', 'refund_deadline', 'period_end', 'until', 'due'}
DAY_KEYS = {'days_before', 'delay_days', 'full_weeks', 'days_late', 'minutes_before', 'minutes_after_cutoff', 'days', 'weekend_days_skipped', 'evenings_count', 'over_by'}
AMOUNT_KEYS = {'owed', 'required', 'share_a', 'share_b', 'owed_a', 'owed_b', 'due_a', 'due_b', 'refund_due', 'reduced_price', 'rest_to_split', 'interest', 'fee_owed', 'to_equalise', 'repairs_back_each', 'amount_due', 'part', 'total_due', 'deduction', 'points'}
EXCEPTION_EVALUATORS = re.compile(r'^(exception_|unless_|extension|triggered_|free_cancellation|late_cancel_fee|permission_required_written|only_if|weekend_shift_due|scheduled_with_notice|each_day_with_optout|written_notice_by)')
TURNS = ['as listed', 'turned']


def dates_in(text):
    """(month, day) pairs written in a text: 2026-06-07, 2026/6/7, 7 June 2026, 7 June, June 7, 7 Jun; 07/06/2026 and 25/06 both ways."""
    out = set()
    for y, m, d in re.findall(r'\b(\d{4})-(\d{2})-(\d{2})\b', text):
        out.add((int(m), int(d)))
    for a, b in re.findall(r'(?<![\d/])(\d{1,2}(?=/\d{1,2}/\d)|\d{2})/(\d{1,2}(?=/\d)|\d{2})(?:/(?:\d{4}|\d{2}))?(?![\d/])', text):   # 07/06/2026 is read both ways: which one is meant is not said
        out |= {(m, d) for m, d in ((int(a), int(b)), (int(b), int(a))) if 1 <= m <= 12}
    for y, m, d in re.findall(r'\b(\d{4})/(\d{1,2})/(\d{1,2})\b', text):
        out.add((int(m), int(d)))
    t = text.lower()
    for d, m in re.findall(r'\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b', t):
        out.add((MON[m], int(d)))
    for m, d in re.findall(r'\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b', t):
        out.add((MON[m], int(d)))
    return {x for x in out if 1 <= x[1] <= 31}


def numbers_in(text):
    """Numbers written in a text, with the dates taken out: 1,800 and 1800 are the same; 7.5 is 7.5."""
    t = re.sub(r'\b\d{4}-\d{2}-\d{2}\b', ' ', text)
    return {float(x.replace(',', '')) for x in re.findall(r'(?<![\d.])\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\d.,])\d+(?:\.\d+)?', t)}


def worked_out(item_text, trace):
    """The values an item turns on that its promise does not state: dates, day counts and amounts, from the trace. Only the promise
    counts as stating a value: a deadline that falls on the day of the act is still worked out from the promise."""
    promise = item_text.split('\nWhat happened:')[0]
    stated_dates, stated_numbers = dates_in(promise), numbers_in(promise)
    dates, days, amounts = set(), set(), set()

    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k in DATE_KEYS and isinstance(v, str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', v):
                    md = (int(v[5:7]), int(v[8:10]))
                    if md not in stated_dates:
                        dates.add(md)
                elif k == 'required_days' and isinstance(v, list):
                    for d in v:
                        md = (int(d[5:7]), int(d[8:10]))
                        if md not in stated_dates:
                            dates.add(md)
                elif k in DAY_KEYS and isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 and float(v) not in stated_numbers:
                    days.add(float(v))
                elif k in AMOUNT_KEYS and isinstance(v, (int, float)) and not isinstance(v, bool) and float(v) not in stated_numbers:
                    amounts.add(float(v))
                else:
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(trace)
    return dates, days, amounts


def diagnose(item, item_text, words):
    """Where a wrong vote went wrong, from the trace of the item and all the judge wrote on it."""
    dates, days, amounts = worked_out(item_text, item['trace'])
    have_d, have_n = dates_in(words), numbers_in(words)
    miss_dates = dates - have_d
    miss_days = days - have_n
    miss_amounts = amounts - have_n
    some = bool(dates or days or amounts)
    if some and not (miss_dates or miss_days or miss_amounts):
        return 'calc_right_vote_wrong'
    if some and not re.search(r'\d', words):
        return 'no_working'
    if miss_dates or miss_days:
        return 'date_wrong'
    if miss_amounts:
        return 'sum_wrong'
    if EXCEPTION_EVALUATORS.match(item['evaluator']) or any(EXCEPTION_EVALUATORS.match(c.get('evaluator', '')) for c in item.get('data', {}).get('checks', [])):
        return 'exception'
    if item['level'] == 1:
        return 'misread'
    return 'other'


def calc_right(item, item_text, words):
    dates, days, amounts = worked_out(item_text, item['trace'])
    if not (dates or days or amounts):
        return None
    return not (dates - dates_in(words)) and not ((days | amounts) - numbers_in(words))


VOTE = re.compile(r'"vote": "([a-z][a-z0-9_]{0,31})"\}$')
KEYS = ['format', 'title', 'question', 'purpose', 'options', 'items']


def fingerprint(q):
    """The SHA-256 of the question in its one form, as council.mjs computes it: known keys in a fixed order, items as id and text,
    the JSON compact, with the same escapes as JSON.stringify (a question holds no control character but the line break)."""
    import hashlib
    one = {'format': q['format'], 'title': q.get('title', ''), 'question': q['question'], 'purpose': q.get('purpose', ''),
           'options': {k: v for k, v in q['options'].items()}, 'items': [{'id': i['id'], 'text': i['text']} for i in q['items']]}
    return hashlib.sha256(json.dumps(one, separators=(',', ':'), ensure_ascii=False).encode('utf-8')).hexdigest()


def votes_again(r, judges, text, last):
    """The votes read again from the answers of the last stage: the option named in both orders, else None."""
    out = {}
    for j in judges:
        out[j] = {}
        for i in text:
            two = []
            for a in r['answers']:
                if a['judge'] == j and a['item'] == i and a.get('stage', 1) == last:
                    m = VOTE.search(a['content']) if a['finish_reason'] == 'stop' else None
                    two.append(m.group(1) if m else None)
            out[j][i] = two[0] if len(two) == 2 and two[0] == two[1] else None
    return out


def count(answers, raw, question_sha256=None):
    r = json.loads(raw)
    way = r['way']['name'] if r['format'] == 'yoriai-council-ways-v0' else 'w0'
    gold = {x['id']: x for x in answers}
    q = r['question']
    if fingerprint(q) != r['question_sha256']:
        raise SystemExit('the fingerprint in the record is not that of its question')
    if question_sha256 is not None and r['question_sha256'] != question_sha256:
        raise SystemExit(f"the record is of another question: {r['question_sha256'][:16]}, not {question_sha256[:16]}")
    text = {i['id']: i['text'] for i in q['items']}
    missing = [i for i in text if i not in gold]
    if missing:
        raise SystemExit(f'the answers do not hold {missing[:5]}')
    judges = [j['name'] for j in r['judges']]
    n = len(judges)
    by = defaultdict(list)
    for a in r['answers']:
        by[(a['judge'], a['item'])].append(a)
    last = max(a.get('stage', 1) for a in r['answers'])
    if votes_again(r, judges, text, last) != r['votes']:
        raise SystemExit('the votes in the record are not what its answers say; check it with ways.mjs first')
    out = {'way': way, 'record_question_sha256': r['question_sha256'], 'judges': {}, 'council': {}, 'by_level': {}, 'by_type': {}, 'stages': {}, 'errors': {}, 'errors_by_level': {}}
    for j in judges:
        c = Counter()
        err = Counter()
        for i in text:
            v = r['votes'][j][i]
            g = gold[i]['answer']
            mine = sorted(by[(j, i)], key=lambda a: (a.get('stage', 1), str(a['options'])))
            words = ' '.join(a['content'] for a in mine)
            if v is None:
                finals = [a for a in mine if a.get('stage', 1) == last]
                cut = any(a['finish_reason'] == 'length' for a in finals)
                c['no_vote'] += 1
                c['no_vote_cut' if cut else 'no_vote_turned'] += 1
            elif v == g:
                c['right'] += 1
            else:
                c['wrong'] += 1
                k = diagnose(gold[i], text[i], words)
                err[k] += 1
                out['errors_by_level'].setdefault(j, {}).setdefault(str(gold[i]['level']), Counter())[k] += 1
            for a in mine:   # each answer, turn by turn
                m = VOTE.search(a['content']) if a['finish_reason'] == 'stop' else None
                c['answers_any_stage'] += 1
                c['cut_any_stage'] += a['finish_reason'] != 'stop'
                c['tokens_total'] += len(a['tokens'])
                if a.get('stage', 1) == last:
                    c['answers'] += 1
                    c['answers_right' if m and m.group(1) == g else 'answers_wrong' if m else 'answers_cut'] += 1
                s = calc_right(gold[i], text[i], a['content'])
                if s is not None:
                    st = out['stages'].setdefault(j, {}).setdefault(str(a.get('stage', 1)), Counter())
                    st['with_values'] += 1
                    st['values_all_there'] += bool(s)
        out['judges'][j] = dict(c)
        out['errors'][j] = dict(err)
    lv, ty = defaultdict(Counter), defaultdict(Counter)
    co = Counter()
    for d in r['decisions']:
        i, g = d['item'], gold[d['item']]['answer']
        top = max(d['count'].values())
        for key, bucket in ((str(gold[i]['level']), lv), (gold[i]['type'], ty)):
            bucket[key]['items'] += 1
            if d['decision']:
                bucket[key]['decided'] += 1
                bucket[key]['right' if d['decision'] == g else 'wrong'] += 1
        co['items'] += 1
        if d['decision']:
            co['decided'] += 1
            co['right' if d['decision'] == g else 'wrong'] += 1
            kind = 'all' if top == n else f'{top}_of_{n}'
            co[f'decided_{kind}'] += 1
            co[f'right_{kind}'] += d['decision'] == g
        else:
            co['not_decided'] += 1
    out['council'] = dict(co)
    out['by_level'] = {k: dict(v) for k, v in sorted(lv.items())}
    out['by_type'] = {k: dict(v) for k, v in sorted(ty.items())}
    out['stages'] = {j: {k: dict(v) for k, v in s.items()} for j, s in out['stages'].items()}
    out['errors_by_level'] = {j: {k: dict(v) for k, v in s.items()} for j, s in out['errors_by_level'].items()}
    return out


def table(o):
    L = [f"## {o['way']}", '', '| judge | right | wrong | no vote (cut / turned) | answers right / wrong / cut |', '|---|---|---|---|---|']
    for j, c in o['judges'].items():
        L.append(f"| {j} | {c.get('right', 0)} | {c.get('wrong', 0)} | {c.get('no_vote', 0)} ({c.get('no_vote_cut', 0)} / {c.get('no_vote_turned', 0)}) | {c.get('answers_right', 0)} / {c.get('answers_wrong', 0)} / {c.get('answers_cut', 0)} |")
    L += ['', '| judge | answers at any stage | cut off at any stage | in 100 | tokens of all answers |', '|---|---|---|---|---|']
    for j, c in o['judges'].items():
        n, cut = c.get('answers_any_stage', 0), c.get('cut_any_stage', 0)
        L.append(f"| {j} | {n} | {cut} | {100 * cut / n if n else 0:.1f}{'  OVER 10: this way cannot be chosen' if n and 100 * cut / n > 10 else ''} | {c.get('tokens_total', 0)} |")
    c = o['council']
    L += ['', f"council: {c.get('items', 0)} items, decided {c.get('decided', 0)}, right {c.get('right', 0)}, wrong {c.get('wrong', 0)}, not decided {c.get('not_decided', 0)}; "
          + ', '.join(f"{k[8:]} {c[k]} decided / {c.get('right_' + k[8:], 0)} right" for k in sorted(c) if k.startswith('decided_')), '',
          '| level | items | decided | right | wrong |', '|---|---|---|---|---|']
    for k, v in o['by_level'].items():
        L.append(f"| {k} | {v.get('items', 0)} | {v.get('decided', 0)} | {v.get('right', 0)} | {v.get('wrong', 0)} |")
    kinds = ['calc_right_vote_wrong', 'date_wrong', 'sum_wrong', 'no_working', 'exception', 'misread', 'other']
    L += ['', '| judge | ' + ' | '.join(kinds) + ' |', '|---|' + '---|' * len(kinds)]
    for j, e in o['errors'].items():
        L.append(f'| {j} | ' + ' | '.join(str(e.get(k, 0)) for k in kinds) + ' |')
    L += ['', '| judge | stage | answers on items with worked-out values | all values there |', '|---|---|---|---|']
    for j, s in o['stages'].items():
        for k, v in sorted(s.items()):
            L.append(f"| {j} | {k} | {v.get('with_values', 0)} | {v.get('values_all_there', 0)} |")
    return '\n'.join(L) + '\n'


def self_test():
    item = {'id': 'P003', 'level': 3, 'evaluator': 'late_fee', 'trace': {'deadline': '2026-05-26', 'days_late': 4, 'owed': 1060, 'paid': 1045}}
    t = 'Promise: Nadia lends Omar 1,000 on 5 May 2026. He repays it within 3 weeks after that day. For every day after that deadline, the day he pays included, he adds 15 to the amount owed, and he pays the whole amount owed on the day he pays.\nWhat happened: Omar paid Nadia 1,045 on 30 May 2026.'
    assert worked_out(t, item['trace']) == ({(5, 26)}, {4.0}, {1060.0}), worked_out(t, item['trace'])
    assert diagnose(item, t, 'Deadline 26 May 2026; 4 days late, owed 1,060; paid 1045 so kept') == 'calc_right_vote_wrong'
    assert diagnose(item, t, 'Deadline 2026-05-26, 4 days late, owed 1,000 + 45 = 1045, paid 1045') == 'sum_wrong'
    assert diagnose(item, t, 'Deadline May 27, 3 days late, owed 1,045') == 'date_wrong'
    assert diagnose(item, t, 'He paid what he owed on time.') == 'no_working'
    e = {'id': 'X', 'level': 2, 'evaluator': 'unless_text_by', 'trace': {'called_off': False, 'plan_required': True, 'facts_failed': []}}
    assert diagnose(e, 'Promise: swap unless a text by 7 June.\nWhat happened: no text.', 'The swap was off.') == 'exception'
    one = {'id': 'Y', 'level': 1, 'evaluator': 'date_by', 'trace': {'deadline': '2026-04-15', 'actual': '2026-04-09', 'days_after_deadline': -6}}
    assert worked_out('Promise: pay by 15 April 2026.\nWhat happened: paid on 9 April 2026.', one['trace']) == (set(), set(), set())
    assert diagnose(one, 'Promise: pay by 15 April 2026.\nWhat happened: paid on 9 April 2026.', 'paid after the day') == 'misread'
    assert dates_in('on 1st May, June 7, 2026-06-08 and 9 Sept') == {(5, 1), (6, 7), (6, 8), (9, 9)}
    assert dates_in('due 7/6/2026, paid 25/06, seen 2026/06/09, 3/4 of the wall, open 24/7') == {(7, 6), (6, 7), (6, 25), (6, 9)}, dates_in('due 7/6/2026, paid 25/06, seen 2026/06/09, 3/4 of the wall, open 24/7')
    assert numbers_in('paid 1,800 and 7.5 on 2026-06-08; 12') == {1800.0, 7.5, 12.0}
    q = {'format': 'yoriai-council-question-v1', 'title': 'T', 'question': 'Q?', 'purpose': 'P\nline', 'options': {'kept': 'a', 'broken': 'b'}, 'items': [{'id': 'P001', 'text': 'x "y" \\ z'}]}
    assert fingerprint(q) == '81ef82715d618579c554177a808f0f3f4ab7f45b36e5c3dd06783e6d679100fd', fingerprint(q)
    r = {'answers': [{'judge': 'j', 'item': 'P001', 'stage': 1, 'finish_reason': 'stop', 'content': '{"item": "P001", "reason": "r", "vote": "kept"}'},
                     {'judge': 'j', 'item': 'P001', 'stage': 1, 'finish_reason': 'stop', 'content': '{"item": "P001", "reason": "r", "vote": "broken"}'}]}
    assert votes_again(r, ['j'], {'P001': ''}, 1) == {'j': {'P001': None}}
    r['answers'][1]['content'] = r['answers'][0]['content']
    assert votes_again(r, ['j'], {'P001': ''}, 1) == {'j': {'P001': 'kept'}}
    print('COUNT_SELF_TEST_PASSED')


def main(argv):
    if argv[:1] == ['--self-test']:
        return self_test()
    js = None
    if '--json' in argv:
        k = argv.index('--json')
        js = argv[k + 1]
        del argv[k:k + 2]
    expect = None
    if '--question' in argv:
        k = argv.index('--question')
        expect = fingerprint(json.load(open(argv[k + 1], encoding='utf-8')))
        del argv[k:k + 2]
    answers = json.load(open(argv[0], encoding='utf-8'))['items']
    res = []
    for f in argv[1:]:
        o = count(answers, open(f, encoding='utf-8').read(), expect)
        o['file'] = f.split('/')[-1]
        res.append(o)
        sys.stdout.write(table(o) + '\n')
    if js:
        json.dump(res, open(js, 'w', encoding='utf-8'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])
