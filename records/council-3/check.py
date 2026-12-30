#!/usr/bin/env python3
# Computes the answer of every item in sealed.json from its data alone (never from its text or its stored answer),
# then compares with the stored answer. Standard library only.
# Usage: python3 check.py [sealed.json]
import json, sys, os, datetime as dt
from decimal import Decimal, ROUND_HALF_UP, ROUND_CEILING, ROUND_FLOOR

D = lambda s: dt.date.fromisoformat(s)
DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
OPS = {'<': lambda a, b: a < b, '<=': lambda a, b: a <= b, '>': lambda a, b: a > b, '>=': lambda a, b: a >= b, '==': lambda a, b: a == b}

def cond(c, d=None):
    if isinstance(c, bool): return c
    if c == 'season': return D(d['season'][0]) <= D(d['date']) <= D(d['season'][1])
    a, op, b = c; return OPS[op](a, b)

def ok(b): return 'kept' if b else 'broken'

def verify_weekdays(d):
    for day, name in d.get('weekdays', {}).items():
        assert DAYS[D(day).weekday()] == name, (day, name)

def window(d):
    w = d['window_alt'] if d.get('alt_applies') else d['window']
    eligible = (D(d['end']) - D(d['start'])).days <= w and all(cond(v) for v in d['conds'].values())
    a, lg = d['action'], d['logic']
    if lg == 'deadline': return ok(eligible)
    if lg == 'only_if': return ok(not a or eligible)
    if lg == 'if': return ok(a or not eligible)
    if lg == 'iff': return ok(a == eligible)
    raise ValueError(lg)

def quote(d):
    ex = set(d.get('excluded', []))
    q = sum(v for k, v in d['quote'].items() if k not in ex)
    b = sum(v for k, v in d['bill'].items() if k not in ex) - d.get('deduct', 0)
    b -= sum(e['amount'] for e in d.get('extras', []) if e['written'] and e['agreed_day'] < e['done_day'])
    good = True
    if 'max_pct' in d: good &= b * 100 <= q * (100 + d['max_pct'])
    if 'max_abs' in d: good &= b - q <= d['max_abs']
    if 'line_max_pct' in d:
        for k, v in d['quote'].items(): good &= d['bill'][k] * 100 <= v * (100 + d['line_max_pct'])
    return ok(good)

def working_days_after(start, n, holidays):
    day, c = start, 0
    while c < n:
        day += dt.timedelta(days=1)
        if day.weekday() < 5 and day.isoformat() not in holidays: c += 1
    return day

def date(d):
    m, act = d['mode'], D(d['act'])
    if m == 'by': return ok(act <= D(d['limit']))
    if m == 'before': return ok(act < D(d['limit']))
    if m == 'days_after': return ok(act <= D(d['start']) + dt.timedelta(days=d['n']))
    if m == 'working_days_after': return ok(act <= working_days_after(D(d['start']), d['n'], set(d['holidays'])))
    if m == 'at_least_before':
        if d.get('sunday_shift') and act.weekday() == 6: act += dt.timedelta(days=1)
        return ok((D(d['start']) - act).days >= d['n'])
    raise ValueError(m)

def sim(d):
    s = dict(d['start'])
    for k, parts in d.get('parts', {}).items(): s[k] = sum(parts)
    states = [dict(s)]
    for e in d['events']:
        for k, v in e.items(): s[k] = s.get(k, 0) + v
        states.append(dict(s))
    if d.get('check') == 'end': states = states[-1:]
    return ok(all(OPS[op](st[k], v) for st in states for k, op, v in d['limits']))

def order(d):
    t = d['events']
    return ok(all(t[b] - t[a] >= g for a, b, g in d['gaps']))

def steps(d):
    done = set()
    for _, s in sorted(d['seq']):
        if any(k not in done for k in range(1, s)): return 'broken'
        done.add(s)
    return 'kept'

def only_if(d):
    return ok(not d['action'] or all(cond(c) for c in d['conds'].values()))

def only_if_derived(d):
    day = DAYS[(DAYS.index(d['day_before']) - 1) % 7]
    good = day != d['forbidden_day'] and d['wind'] < d['wind_below'] and all(d['window'][0] <= x <= d['window'][1] for x in d['times'])
    return ok(not d['action'] or good)

def loan(d):
    j = D(d['joined']); anniversary = j.replace(year=j.year + d['months'] // 12)
    applies = d['amount'] > d['over']
    good = D(d['granted']) >= anniversary and not d['open_loan']
    return ok(not (d['action'] and applies) or good)

def unless(d):
    return ok(not cond(d['applies']) or d['did'] or cond(d['exception']))

def unless_interval(d):
    u0, u1 = d['unlocked']; p0, p1 = d['present']
    uncovered = u0 < p0 or u1 > p1
    return ok(not uncovered)

def unless_hours(d):
    exc = (d['entered'] - d['cleared']) >= d['hours'] * 60 and d['note']
    return ok(not d['applies'] or d['did'] or exc)

def unless_move(d):
    exc = d['cancelled'] or (D(d['to']) - D(d['from'])).days > d['more_than']
    return ok(not d['refunded'] or exc)

def layers(d):
    allowed = d['base']
    for c, sets in d['layers']:
        if cond(c, d): allowed = sets
    return ok(not d['action'] or allowed)

def layer_limit(d):
    lim = d['base']
    for c, v in d['layers']:
        if cond(c, d): lim = v
    return ok(d['actual'] <= lim)

def calc(d):
    x = None
    for op, v in d['expr']:
        v = Decimal(v)
        if op == 'start': x = v
        elif op == 'pct': x = x * v / 100
        elif op == 'off': x = x * (100 - v) / 100
        elif op == 'add': x = x * (100 + v) / 100
    if d['round']:
        how, unit = d['round']; unit = Decimal(unit)
        mode = {'nearest': ROUND_HALF_UP, 'up': ROUND_CEILING, 'down': ROUND_FLOOR}[how]
        x = (x / unit).quantize(Decimal(1), rounding=mode) * unit
    return ok(x == Decimal(d['actual']))

def rent(d):
    r = [Decimal(x) for x in d['rents']]; m = Decimal(d['max_pct'])
    return ok(all(b * 100 <= a * (100 + m) for a, b in zip(r, r[1:])))

def must(d): return ok(not cond(d['applies']) or d['did'])
def forbid(d): return ok(not (cond(d['applies']) and d['did']))
def companion(d):
    return ok(not d['entered'] or d['age'] >= d['adult'] or any(c >= d['adult'] for c in d['companions']))

KINDS = {f.__name__: f for f in [window, quote, date, sim, order, steps, only_if, only_if_derived, loan, unless, unless_interval,
                                 unless_hours, unless_move, layers, layer_limit, calc, rent, must, forbid, companion]}

def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sealed.json')
    items = json.load(open(path, encoding='utf-8'))['items']
    agree, bad = 0, []
    for it in items:
        verify_weekdays(it['data'])
        got = KINDS[it['data']['kind']](it['data'])
        if got == it['answer']: agree += 1
        else: bad.append(it['id'])
    print(f'agree {agree}/{len(items)}')
    if bad: print('disagree:', ' '.join(bad))
    return 0 if not bad else 1

if __name__ == '__main__':
    sys.exit(main())
