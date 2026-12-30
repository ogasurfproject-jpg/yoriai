#!/usr/bin/env python3
# Recomputes every answer of practice120 from the data in answers.json with the named evaluator, compares answer and trace,
# prints the balance table, and checks the texts (length, forbidden characters, the two-line shape, numbers in the text,
# weekdays in the text). Standard library only. Exits 1 on any mismatch.
# Usage: python3 check_practice.py practice120.json answers.json
import datetime as dt
import json
import re
import sys

TYPES = ['loan', 'borrowed_item', 'delivery', 'chores', 'room_rent', 'joint_purchase', 'handover', 'media_use',
         'keeping', 'booking', 'meeting_lift', 'quiet_shared']
WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


# ---- small helpers
def D(s):
    return dt.date.fromisoformat(s)


def T(s):
    # a time of day 'H:MM' or 'HH:MM' as minutes after midnight; '24:00' is the end of the day
    h, m = s.split(':')
    return int(h) * 60 + int(m)


def DT(s):
    d, t = s.split(' ')
    return dt.datetime.combine(D(d), dt.time(T(t) // 60, T(t) % 60))


def iso(d):
    return d.isoformat()


def add_months(d, n):
    # the same day of the month n months on; when that month has no such day, its last day
    y, m = d.year, d.month + n
    while m > 12:
        y, m = y + 1, m - 12
    while m < 1:
        y, m = y - 1, m + 12
    last = (dt.date(y + (m == 12), (m % 12) + 1, 1) - dt.timedelta(days=1)).day
    return dt.date(y, m, min(d.day, last))


def add_working_days(start, n, holidays):
    # the n-th working day after start, skipping Saturdays, Sundays and the named holidays
    hol = {D(h) for h in holidays}
    d, count, skipped_weekend, skipped_holiday = start, 0, 0, 0
    while count < n:
        d += dt.timedelta(days=1)
        if d.weekday() >= 5:
            skipped_weekend += 1
        elif d in hol:
            skipped_holiday += 1
        else:
            count += 1
    return d, skipped_weekend, skipped_holiday


def verdict(ok):
    return 'kept' if ok else 'broken'


def num(x):
    # exact arithmetic on amounts: ints stay ints, otherwise a float rounded to cents
    if isinstance(x, int):
        return x
    r = round(x, 2)
    return int(r) if r == int(r) else r


# ---- evaluators: each takes the data dict and returns (answer, trace)
def ev_date_by(d):
    actual = d.get('actual')
    ok = actual is not None and D(actual) <= D(d['deadline'])
    late = (D(actual) - D(d['deadline'])).days if actual else None
    return verdict(ok), {'deadline': d['deadline'], 'actual': actual, 'days_after_deadline': late}


def ev_date_before(d):
    ok = D(d['actual']) < D(d['deadline'])
    return verdict(ok), {'deadline': d['deadline'], 'actual': d['actual'], 'strictly_before': ok}


def ev_date_in_range(d):
    ok = D(d['from']) <= D(d['actual']) <= D(d['to'])
    return verdict(ok), {'from': d['from'], 'to': d['to'], 'actual': d['actual'], 'inside': ok}


def ev_hold_until(d):
    # an item is held until a date: releasing it on or before that date breaks the promise
    rel = d.get('released')
    ok = rel is None or D(rel) > D(d['until'])
    return verdict(ok), {'until': d['until'], 'released': rel, 'released_too_early': not ok}


def ev_within_days_after(d):
    deadline = D(d['start']) + dt.timedelta(days=d['days'])
    actual = d.get('actual')
    ok = actual is not None and D(actual) <= deadline
    return verdict(ok), {'deadline': iso(deadline), 'actual': actual, 'days_after_deadline': (D(actual) - deadline).days if actual else None}


def ev_within_weeks_after(d):
    deadline = D(d['start']) + dt.timedelta(days=7 * d['weeks'])
    ok = D(d['actual']) <= deadline
    return verdict(ok), {'days': 7 * d['weeks'], 'deadline': iso(deadline), 'actual': d['actual'], 'days_after_deadline': (D(d['actual']) - deadline).days}


def ev_within_working_days(d):
    deadline, sw, sh = add_working_days(D(d['start']), d['working_days'], d.get('holidays', []))
    ok = D(d['actual']) <= deadline
    return verdict(ok), {'deadline': iso(deadline), 'deadline_weekday': WEEKDAYS[deadline.weekday()], 'weekend_days_skipped': sw,
                         'holidays_skipped': sh, 'actual': d['actual'], 'days_after_deadline': (D(d['actual']) - deadline).days}


def ev_months_later_by(d):
    deadline = add_months(D(d['start']), d['months'])
    ok = D(d['actual']) <= deadline
    return verdict(ok), {'deadline': iso(deadline), 'actual': d['actual'], 'days_after_deadline': (D(d['actual']) - deadline).days}


def ev_at_least_days_before(d):
    days = (D(d['event']) - D(d['act'])).days
    ok = days >= d['min_days']
    return verdict(ok), {'days_before': days, 'min_days': d['min_days'], 'enough': ok}


def ev_free_cancellation(d):
    # free only when cancelled at least min_days before; kept when nothing was charged or when a charge was allowed
    days = (D(d['event']) - D(d['cancel'])).days
    free = days >= d['min_days']
    ok = (d['charged'] == 0) or not free
    return verdict(ok), {'days_before': days, 'free_cancellation_due': free, 'charged': d['charged']}


def ev_minutes_before_at_least(d):
    mins = T(d['event_time']) - T(d['actual_time'])
    ok = mins >= d['min_minutes']
    return verdict(ok), {'minutes_before': mins, 'min_minutes': d['min_minutes'], 'enough': ok}


def _cmp(required, actual, op):
    if op == 'at_least':
        return actual >= required
    if op == 'at_most':
        return actual <= required
    if op == 'exact':
        return actual == required
    if op == 'more_than':
        return actual > required
    if op == 'less_than':
        return actual < required
    raise ValueError(op)


def ev_amount_at_least(d):
    ok = _cmp(d['required'], d['actual'], 'at_least')
    return verdict(ok), {'required': d['required'], 'actual': d['actual'], 'shortfall': num(max(0, d['required'] - d['actual']))}


def ev_amount_exact(d):
    ok = _cmp(d['required'], d['actual'], 'exact')
    return verdict(ok), {'required': d['required'], 'actual': d['actual'], 'difference': num(d['actual'] - d['required'])}


def ev_count_at_least(d):
    ok = _cmp(d['required'], d['actual'], 'at_least')
    return verdict(ok), {'required_at_least': d['required'], 'actual': d['actual'], 'enough': ok}


def ev_count_at_most(d):
    ok = _cmp(d['limit'], d['actual'], 'at_most')
    return verdict(ok), {'limit': d['limit'], 'actual': d['actual'], 'over_by': max(0, d['actual'] - d['limit'])}


def ev_count_exact(d):
    ok = _cmp(d['required'], d['actual'], 'exact')
    return verdict(ok), {'required': d['required'], 'actual': d['actual'], 'difference': d['actual'] - d['required']}


def ev_time_by(d):
    ok = T(d['actual']) <= T(d['deadline'])
    return verdict(ok), {'deadline': d['deadline'], 'actual': d['actual'], 'minutes_after_deadline': T(d['actual']) - T(d['deadline'])}


def ev_time_before(d):
    ok = T(d['actual']) < T(d['deadline'])
    return verdict(ok), {'deadline': d['deadline'], 'actual': d['actual'], 'strictly_before': ok}


def ev_no_activity_after(d):
    ok = T(d['activity_end']) <= T(d['cutoff'])
    return verdict(ok), {'cutoff': d['cutoff'], 'activity_end': d['activity_end'], 'minutes_after_cutoff': max(0, T(d['activity_end']) - T(d['cutoff']))}


def ev_in_allowed_set(d):
    ok = d['used'] in d['allowed']
    return verdict(ok), {'allowed': d['allowed'], 'used': d['used'], 'allowed_used': ok}


def ev_written_notice_by(d):
    # notice must be in writing and on or before the deadline
    ok = bool(d['written']) and D(d['notice_date']) <= D(d['deadline'])
    return verdict(ok), {'deadline': d['deadline'], 'notice_date': d['notice_date'], 'written': bool(d['written']), 'in_time': D(d['notice_date']) <= D(d['deadline'])}


def ev_facts_all(d):
    # facts the text states plainly, each true or false; the promise is kept only when all hold
    failed = [f['name'] for f in d['facts'] if not f['ok']]
    return verdict(not failed), {'checked': len(d['facts']), 'failed': failed}


def ev_only_if(d):
    # the thing is allowed only if all conditions hold; doing it without them breaks the promise, not doing it keeps it
    failed = [c['name'] for c in d['conditions'] if not c['ok']]
    ok = (not d['happened']) or not failed
    return verdict(ok), {'happened': d['happened'], 'conditions_failed': failed}


def ev_share_exact(d):
    owed = num(d['total'] * d['numerator'] / d['denominator'])
    ok = d['paid'] == owed
    return verdict(ok), {'owed': owed, 'paid': d['paid'], 'difference': num(d['paid'] - owed)}


def ev_percent_total_exact(d):
    # principal plus a percentage of it, paid exactly
    interest = num(d['principal'] * d['percent'] / 100)
    owed = num(d['principal'] + interest)
    ok = d['paid'] == owed
    return verdict(ok), {'interest': interest, 'owed': owed, 'paid': d['paid']}


def ev_percent_split(d):
    a = num(d['total'] * d['percent_a'] / 100)
    b = num(d['total'] - a)
    ok = d['paid_a'] == a and d['paid_b'] == b
    return verdict(ok), {'share_a': a, 'share_b': b, 'paid_a': d['paid_a'], 'paid_b': d['paid_b']}


def ev_proportional_split(d):
    units = d['units_a'] + d['units_b']
    a = num(d['total'] * d['units_a'] / units)
    b = num(d['total'] * d['units_b'] / units)
    ok = d['paid_a'] == a and d['paid_b'] == b
    return verdict(ok), {'owed_a': a, 'owed_b': b, 'paid_a': d['paid_a'], 'paid_b': d['paid_b']}


def ev_product_exact(d):
    owed = num(d['unit'] * d['count'])
    ok = d['paid'] == owed
    return verdict(ok), {'owed': owed, 'paid': d['paid'], 'difference': num(d['paid'] - owed)}


def ev_deduction_exact(d):
    # a base amount minus a deduction for each of count things
    deduction = num(d['per_item'] * d['count'])
    owed = num(d['base'] - deduction)
    ok = d['paid'] == owed
    return verdict(ok), {'deduction': deduction, 'owed': owed, 'paid': d['paid']}


def ev_exception_date_by(d):
    # an exception that replaces the deadline when it applies
    deadline = d['exception_deadline'] if d['exception_applies'] else d['deadline']
    ok = D(d['actual']) <= D(deadline)
    return verdict(ok), {'exception_applies': d['exception_applies'], 'deadline_used': deadline, 'actual': d['actual'], 'days_after_deadline': (D(d['actual']) - D(deadline)).days}


def ev_exception_time_before(d):
    deadline = d['exception_deadline'] if d['exception_applies'] else d['deadline']
    ok = T(d['actual']) < T(deadline)
    return verdict(ok), {'exception_applies': d['exception_applies'], 'deadline_used': deadline, 'actual': d['actual'], 'strictly_before': ok}


def ev_exception_count_at_least(d):
    required = d['exception_min'] if d['exception_applies'] else d['normal_min']
    ok = d['actual'] >= required
    return verdict(ok), {'exception_applies': d['exception_applies'], 'required_at_least': required, 'actual': d['actual']}


def ev_exception_amount(d):
    # when the condition value is more than the threshold, the exception amount is owed instead of the normal one
    applies = d['condition_value'] > d['more_than']
    owed = d['exception_amount'] if applies else d['normal_amount']
    ok = d['paid'] == owed
    return verdict(ok), {'exception_applies': applies, 'owed': owed, 'paid': d['paid']}


def ev_unless_notice(d):
    # do something by a deadline, unless notice (written if required) was given by a notice deadline; then another deadline, or none
    n = d['notice']
    applies = bool(n['given']) and (bool(n['written']) or not d['requires_written']) and D(n['date']) <= D(d['notice_by'])
    deadline = d['alt_deadline'] if applies else d['deadline']
    if deadline is None:
        ok = True
    else:
        ok = d['actual'] is not None and D(d['actual']) <= D(deadline)
    return verdict(ok), {'notice_counts': applies, 'notice_written': bool(n['written']), 'deadline_used': deadline, 'actual': d['actual']}


def ev_unless_text_by(d):
    # a swap or plan holds unless somebody texted by a deadline; if nobody did, the plan must be carried out
    called_off = d['text_sent'] is not None and D(d['text_sent']) <= D(d['text_by'])
    ok = True if called_off else all(f['ok'] for f in d['facts'])
    return verdict(ok), {'called_off': called_off, 'plan_required': not called_off, 'facts_failed': [f['name'] for f in d['facts'] if not f['ok']]}


def ev_permission_required_written(d):
    permitted = bool(d['permission_given']) and bool(d['permission_written'])
    ok = (not d['acted']) or permitted
    return verdict(ok), {'permission_counts': permitted, 'acted': d['acted']}


def ev_extension(d):
    # keep until base_until; a timely (written) text extends it by extra_days
    extended = bool(d['notice_written']) and D(d['notice_date']) <= D(d['notice_by'])
    until = D(d['base_until']) + dt.timedelta(days=d['extra_days']) if extended else D(d['base_until'])
    ok = D(d['returned']) <= until
    return verdict(ok), {'extended': extended, 'deadline_used': iso(until), 'returned': d['returned'], 'days_after_deadline': (D(d['returned']) - until).days}


def _deadline(d):
    # a deadline given as such, or computed from a start and days or weeks
    if 'deadline' in d:
        return D(d['deadline'])
    return D(d['start']) + dt.timedelta(days=d.get('days', 0) + 7 * d.get('weeks', 0))


def ev_late_fee(d):
    # amount owed = principal + fee for every day after the deadline; paid in full on the day of payment
    deadline = _deadline(d)
    late = max(0, (D(d['paid_date']) - deadline).days)
    owed = num(d['principal'] + d['fee_per_day'] * late)
    ok = d['paid'] == owed
    return verdict(ok), {'deadline': iso(deadline), 'days_late': late, 'owed': owed, 'paid': d['paid']}


def ev_late_surcharge(d):
    late = d['paid_day'] > d['grace_day']
    owed = num(d['rent'] * (100 + d['percent']) / 100) if late else d['rent']
    ok = d['paid'] == owed
    return verdict(ok), {'late': late, 'owed': owed, 'paid': d['paid']}


def ev_delay_discount(d):
    delay = max(0, (D(d['delivered']) - D(d['due'])).days)
    weeks = delay // 7
    price = num(d['price'] * (100 - d['percent_per_week'] * weeks) / 100)
    ok = d['paid'] == price
    return verdict(ok), {'delay_days': delay, 'full_weeks': weeks, 'reduced_price': price, 'paid': d['paid']}


def ev_triggered_within_days_after(d):
    applies = d['trigger_value'] > d['trigger_more_than']
    if not applies:
        return 'kept', {'trigger_applies': False, 'deadline': None, 'actual': d.get('actual')}
    deadline = D(d['start']) + dt.timedelta(days=d['days'])
    ok = d['actual'] is not None and D(d['actual']) <= deadline
    return verdict(ok), {'trigger_applies': True, 'deadline': iso(deadline), 'actual': d['actual'], 'days_after_deadline': (D(d['actual']) - deadline).days if d['actual'] else None}


def ev_no_miss_within(d):
    # must stay reachable (or similar) for a period; a miss inside the period breaks it
    deadline = _deadline(d)
    miss = d.get('miss_date')
    ok = miss is None or D(miss) > deadline
    return verdict(ok), {'period_end': iso(deadline), 'miss_date': miss, 'miss_inside_period': not ok}


def ev_late_cancel_fee(d):
    in_time = DT(d['notice']) <= DT(d['notice_deadline'])
    owed = 0 if in_time else d['fee']
    ok = d['paid'] >= owed
    return verdict(ok), {'notice_in_time': in_time, 'fee_owed': owed, 'paid': d['paid']}


def ev_instalments(d):
    # payments are applied in order; each instalment must be fully covered by its due date
    cum_due, result = 0, []
    payments = sorted(d['payments'], key=lambda p: p['date'])
    for ins in d['instalments']:
        cum_due += ins['amount']
        covered_on = None
        running = 0
        for p in payments:
            running += p['amount']
            if running >= cum_due:
                covered_on = p['date']
                break
        late = None if covered_on is None else (D(covered_on) - D(ins['due'])).days
        result.append({'due': ins['due'], 'covered_on': covered_on, 'days_late': late})
    ok = all(r['covered_on'] is not None and r['days_late'] <= 0 for r in result)
    return verdict(ok), {'instalments': result, 'total_due': cum_due, 'total_paid': sum(p['amount'] for p in payments)}


def ev_instalments_with_penalty(d):
    # the k-th payment is for the k-th part; a late part must carry the penalty
    part = num(d['total'] * d['numerator'] / d['denominator'] / len(d['deadlines']))
    rows, ok = [], True
    for dl, p in zip(d['deadlines'], d['payments']):
        late = D(p['date']) > D(dl)
        required = num(part + (d['penalty'] if late else 0))
        good = p['amount'] >= required
        ok = ok and good
        rows.append({'deadline': dl, 'paid_on': p['date'], 'late': late, 'required': required, 'paid': p['amount'], 'ok': good})
    return verdict(ok), {'part': part, 'parts': rows}


def ev_equalize_instalments(d):
    # one paid more than the other; the other pays monthly amounts from a start date until the shares are equal
    owed = num((d['paid_more'] - d['paid_less']) / 2)
    schedule, remaining, due = [], owed, D(d['start'])
    while remaining > 0:
        amt = min(d['monthly'], remaining)
        schedule.append({'due': iso(due), 'amount': num(amt)})
        remaining = num(remaining - amt)
        due = add_months(due, 1)
    rows, ok = [], len(d['payments']) >= len(schedule)
    for s, p in zip(schedule, d['payments']):
        good = p['amount'] == s['amount'] and D(p['date']) <= D(s['due'])
        ok = ok and good
        rows.append({'due': s['due'], 'amount_due': s['amount'], 'paid_on': p['date'], 'paid': p['amount'], 'ok': good})
    return verdict(ok), {'to_equalise': owed, 'schedule_checked': rows}


def ev_refund_tiers(d):
    days = (D(d['event']) - D(d['cancel'])).days
    percent = 0
    for t in sorted(d['tiers'], key=lambda t: -t['min_days_before']):
        if days >= t['min_days_before']:
            percent = t['percent']
            break
    due = num(d['total'] * percent / 100)
    ok = d['refunded'] == due
    trace = {'days_before': days, 'percent': percent, 'refund_due': due, 'refunded': d['refunded']}
    if 'pay_within_days' in d:
        deadline = D(d['cancel']) + dt.timedelta(days=d['pay_within_days'])
        trace['refund_deadline'] = iso(deadline)
        trace['refund_date'] = d['refund_date']
        ok = ok and D(d['refund_date']) <= deadline
    return verdict(ok), trace


def ev_weekend_shift_due(d):
    due = D(d['due'])
    shifted = due
    while shifted.weekday() >= 5:
        shifted += dt.timedelta(days=1)
    ok = D(d['actual']) <= shifted
    return verdict(ok), {'due_weekday': WEEKDAYS[due.weekday()], 'due_used': iso(shifted), 'actual': d['actual'], 'days_after_deadline': (D(d['actual']) - shifted).days}


def ev_every_weekday(d):
    wd = WEEKDAYS.index(d['weekday'])
    start, end = D(d['from']), D(d['to'])
    required = [iso(start + dt.timedelta(days=i)) for i in range((end - start).days + 1) if (start + dt.timedelta(days=i)).weekday() == wd]
    done = set(d['done'])
    missing = [r for r in required if r not in done]
    extra = sorted(x for x in done if x not in required)
    return verdict(not missing), {'required_days': required, 'missing': missing, 'other_days_done': extra}


def _weeks_touching(start, end):
    monday = start - dt.timedelta(days=start.weekday())
    weeks = []
    while monday <= end:
        weeks.append((monday, monday + dt.timedelta(days=6)))
        monday += dt.timedelta(days=7)
    return weeks


def ev_every_week(d):
    start, end = D(d['from']), D(d['to'])
    dates = [D(x) for x in d['dates']]
    rows = []
    for a, b in _weeks_touching(start, end):
        n = sum(1 for x in dates if a <= x <= b)
        rows.append({'week': f'{iso(a)} to {iso(b)}', 'times': n})
    missing = [r['week'] for r in rows if r['times'] == 0]
    return verdict(not missing), {'weeks': rows, 'weeks_without': missing}


def ev_alternate_weeks(d):
    # two people take alternate weeks from a Monday; each cleans at least min times in their own week
    start = D(d['start'])
    rows, ok = [], True
    for i, w in enumerate(d['weeks']):
        person = d['order'][i % 2]
        monday = start + dt.timedelta(days=7 * i)
        good = w['count'] >= d['min']
        ok = ok and good
        rows.append({'week_of': iso(monday), 'whose': person, 'count': w['count'], 'ok': good})
    return verdict(ok), {'weeks': rows}


def ev_points_at_least(d):
    rows, ok = [], True
    for person, counts in d['counts'].items():
        pts = sum(d['weights'][k] * v for k, v in counts.items())
        good = pts >= d['min_points']
        ok = ok and good
        rows.append({'person': person, 'points': pts, 'ok': good})
    return verdict(ok), {'min_points': d['min_points'], 'people': rows}


def ev_quiet_hours(d):
    # a quiet time from start up to, but not including, end (may cross midnight); events are moments or intervals;
    # an optional exception names weekdays on which the quiet time ends earlier (alt_end)
    def window(ev):
        s = T(d['start'])
        e = T(d['end'])
        exc = d.get('exception')
        if exc and ev.get('weekday') in exc['weekdays']:
            e = T(exc['alt_end'])
        return s, e

    def inside(t, s, e):
        if s > e:
            return t >= s or t < e
        return s <= t < e

    rows, ok = [], True
    for ev in d['events']:
        s, e = window(ev)
        if 'time' in ev:
            hit = inside(T(ev['time']), s, e)
        else:
            a, b = T(ev['from']), T(ev['to'])
            hit = any(inside(t, s, e) for t in range(a, b))
        ok = ok and not hit
        rows.append({'event': ev.get('time', f"{ev.get('from')} to {ev.get('to')}"), 'weekday': ev.get('weekday'), 'quiet_end_used': f'{e // 60}:{e % 60:02d}', 'in_quiet_time': hit})
    return verdict(ok), {'events': rows}


def ev_each_time_window(d):
    rows = [{'time': t, 'inside': T(d['from']) <= T(t) <= T(d['to'])} for t in d['times']]
    return verdict(all(r['inside'] for r in rows)), {'window': f"{d['from']} to {d['to']}", 'times': rows}


def ev_each_within_hours(d):
    rows, ok = [], True
    for ev, r in zip(d['events'], d['responses']):
        deadline = DT(ev) + dt.timedelta(hours=d['hours'])
        good = DT(r) <= deadline
        ok = ok and good
        rows.append({'event': ev, 'deadline': deadline.strftime('%Y-%m-%d %H:%M'), 'response': r, 'ok': good})
    return verdict(ok), {'pairs': rows}


def ev_each_within_days_after(d):
    rows, ok = [], True
    for it in d['items']:
        deadline = D(it['start']) + dt.timedelta(days=d['days'])
        good = D(it['actual']) <= deadline
        ok = ok and good
        rows.append({'name': it['name'], 'deadline': iso(deadline), 'actual': it['actual'], 'ok': good})
    return verdict(ok), {'items': rows}


def ev_each_day_with_optout(d):
    # a pickup every listed day unless an opt-out text for that day was sent by its deadline
    rows, ok = [], True
    outs = {o['for_day']: o for o in d['optouts']}
    for day in d['days']:
        o = outs.get(day)
        excused = o is not None and DT(o['sent']) <= DT(o['deadline'])
        done = day in d['pickups']
        good = done or excused
        ok = ok and good
        rows.append({'day': day, 'picked_up': done, 'excused': excused, 'ok': good})
    return verdict(ok), {'days': rows}


def ev_scheduled_with_notice(d):
    rows, ok = [], True
    for m in d['misses']:
        good = T(m['notice_time']) < T(d['notice_before'])
        ok = ok and good
        rows.append({'date': m['date'], 'notice_time': m['notice_time'], 'needed_before': d['notice_before'], 'ok': good})
    return verdict(ok), {'attended_all_other_days': d['attended_other_days'], 'misses': rows}


def ev_monthly_payments(d):
    rows, ok = [], True
    for m in d['months']:
        good = m['paid'] == d['amount'] and D(m['paid_date']) <= D(m['due'])
        ok = ok and good
        rows.append({'due': m['due'], 'paid_date': m['paid_date'], 'paid': m['paid'], 'ok': good})
    return verdict(ok), {'amount_each': d['amount'], 'months': rows}


def ev_each_shift_items(d):
    rows, ok = [], True
    for s in d['shifts']:
        good = all(s[k] for k in d['required_items']) and s['float'] == d['float']
        ok = ok and good
        rows.append({'date': s['date'], 'float_counted': s['float'], 'ok': good})
    return verdict(ok), {'shifts': rows, 'days_not_worked': d.get('days_not_worked', [])}


def ev_each_day_requirements(d):
    rows, ok = [], True
    for day in d['days']:
        failed = [k for k in d['required'] if not day[k]]
        ok = ok and not failed
        rows.append({'date': day['date'], 'failed': failed})
    return verdict(ok), {'days': rows}


def ev_cover_pay(d):
    hours = d['shifts'] * d['hours_each']
    bonus = d['bonus'] if d['shifts'] > d['bonus_if_more_than'] else 0
    owed = num(hours * d['rate'] + bonus)
    deadline = D(d['return_date']) + dt.timedelta(days=d['within_days'])
    ok = d['paid'] == owed and D(d['paid_date']) <= deadline
    return verdict(ok), {'hours': hours, 'bonus': bonus, 'owed': owed, 'paid': d['paid'], 'deadline': iso(deadline), 'paid_date': d['paid_date']}


def ev_trips_pay(d):
    owed = num(d['trips'] * d['per_trip'] + sum(d['parking']))
    deadline = D(d['last_date']) + dt.timedelta(days=d['within_days'])
    ok = d['paid'] == owed and D(d['paid_date']) <= deadline
    return verdict(ok), {'trip_fees': d['trips'] * d['per_trip'], 'parking_total': sum(d['parking']), 'owed': owed, 'paid': d['paid'], 'deadline': iso(deadline), 'paid_date': d['paid_date']}


def ev_weekly_lift_pay(d):
    rows, ok = [], True
    for w in d['weeks']:
        owed = w['lifts'] * d['rate']
        good = w['paid'] == owed
        ok = ok and good
        rows.append({'week': w['week'], 'lifts': w['lifts'], 'owed': owed, 'paid': w['paid'], 'ok': good})
    return verdict(ok), {'weeks': rows}


def ev_first_monday_meetings(d):
    hol = set(d['holidays'])
    required = []
    for ym in d['months']:
        y, m = (int(x) for x in ym.split('-'))
        day = dt.date(y, m, 1)
        while day.weekday() != 0:
            day += dt.timedelta(days=1)
        if iso(day) in hol:
            day += dt.timedelta(days=7)
        required.append(iso(day))
    met = set(d['met'])
    missing = [r for r in required if r not in met]
    return verdict(not missing), {'required_days': required, 'missing': missing}


def ev_sale_split(d):
    # repairs paid in equal halves are paid back equally first, the rest in the proportion of the purchase shares
    rest = d['price'] - d['repairs']
    half = num(d['repairs'] / 2)
    a = num(half + rest * d['share_a'] / (d['share_a'] + d['share_b']))
    b = num(half + rest * d['share_b'] / (d['share_a'] + d['share_b']))
    ok = d['received_a'] == a and d['received_b'] == b
    return verdict(ok), {'repairs_back_each': half, 'rest_to_split': rest, 'due_a': a, 'due_b': b, 'received_a': d['received_a'], 'received_b': d['received_b']}


def ev_kitchen_rules(d):
    rows, ok = [], True
    for c in d['cooks']:
        clean_deadline = T(c['cook_end']) + d['clean_within_minutes']
        clean_ok = T(c['cleaned']) <= clean_deadline
        late_cook = T(c['cook_end']) > T(d['late_cook_after'])
        dw_ok = (not late_cook) or (c.get('dishwasher') is not None and T(c['dishwasher']) < T(d['dishwasher_before']))
        good = clean_ok and dw_ok
        ok = ok and good
        rows.append({'who': c['who'], 'clean_by': f'{clean_deadline // 60}:{clean_deadline % 60:02d}', 'cleaned': c['cleaned'], 'late_cook': late_cook, 'dishwasher_ok': dw_ok, 'ok': good})
    return verdict(ok), {'cooks': rows}


def ev_guest_evenings(d):
    rows, ok = [], True
    for e in d['evenings']:
        wd = D(e['date']).weekday()
        until = d['weekend_until'] if wd in (4, 5) else d['weekday_until']
        good = T(e['end']) <= T(until) and e['people'] <= d['max_people']
        ok = ok and good
        rows.append({'date': e['date'], 'weekday': WEEKDAYS[wd], 'until_allowed': until, 'end': e['end'], 'people': e['people'], 'ok': good})
    count_ok = len(d['evenings']) <= d['max_evenings']
    return verdict(ok and count_ok), {'evenings': rows, 'evenings_count': len(d['evenings']), 'max_evenings': d['max_evenings']}


def ev_practice_rules(d):
    per_day, rows, ok = {}, [], True
    qs, qe = T(d['quiet_from']), T(d['quiet_to'])
    for s in d['sessions']:
        a, b = T(s['start']), T(s['end'])
        in_quiet = any((t >= qs or t < qe) for t in range(a, b))
        banned = s['weekday'] in d['banned_weekdays']
        per_day[s['weekday']] = per_day.get(s['weekday'], 0) + (b - a)
        rows.append({'weekday': s['weekday'], 'minutes': b - a, 'in_quiet_time': in_quiet, 'banned_day': banned})
        ok = ok and not in_quiet and not banned
    over = {k: v for k, v in per_day.items() if v > d['max_minutes_per_day']}
    ok = ok and not over
    return verdict(ok), {'sessions': rows, 'minutes_per_day': per_day, 'days_over_limit': over}


def ev_line_rules(d):
    rows, ok = [], True
    for u in d['uses']:
        day = D(u['date'])
        whose = d['even'] if day.day % 2 == 0 else d['odd']
        right_person = whose == u['person']
        if u['rained']:
            deadline = DT(f"{iso(day + dt.timedelta(days=1))} {d['rain_deadline_next_day']}")
        else:
            deadline = DT(f"{u['date']} {d['deadline']}")
        in_time = DT(u['taken_in']) <= deadline
        good = right_person and in_time
        ok = ok and good
        rows.append({'date': u['date'], 'whose_day': whose, 'rained': u['rained'], 'deadline': deadline.strftime('%Y-%m-%d %H:%M'), 'taken_in': u['taken_in'], 'ok': good})
    return verdict(ok), {'uses': rows}


def ev_all_of(d):
    # kept only when every part is kept
    parts = []
    for c in d['checks']:
        ans, tr = EVALUATORS[c['evaluator']](c['data'])
        parts.append({'evaluator': c['evaluator'], 'answer': ans, 'trace': tr})
    ok = all(p['answer'] == 'kept' for p in parts)
    return verdict(ok), {'parts': parts, 'parts_broken': [p['evaluator'] for p in parts if p['answer'] == 'broken']}


EVALUATORS = {name[3:]: fn for name, fn in list(globals().items()) if name.startswith('ev_')}


def evaluate(evaluator, data):
    return EVALUATORS[evaluator](data)


# ---- checks on the texts
FORBIDDEN = re.compile(r'[\u2014\u2013\u2015\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]')
TEMPLATE = re.compile(r'<\||\|>|</?s>|\[/?INST\]|</?think>|</?tool_call>|<\|im_start\|>|<start_of_turn>|<end_of_turn>', re.I)


WORDS = {'0': ['nothing', 'none', 'no '], '1': ['one', 'once', 'first', 'a '], '2': ['two', 'twice', 'second', 'half', 'halves'], '3': ['three', 'third', 'thrice'],
         '4': ['four', 'quarter'], '5': ['five', 'fifth'], '6': ['six'], '7': ['seven', 'a week', 'week'], '8': ['eight'], '9': ['nine'], '10': ['ten'],
         '12': ['twelve', 'noon'], '14': ['2 weeks', 'two weeks'], '20': ['twenty'], '21': ['3 weeks', 'three weeks'], '24:00': ['midnight'], '12:00': ['noon', 'midday']}


def numbers_in_text(text):
    found = set(re.findall(r'\d{1,2}:\d{2}', text))
    found |= set(f'{int(t.split(":")[0])}:{t.split(":")[1]}' for t in found)
    rest = re.sub(r'\d{1,2}:\d{2}', ' ', text)
    found |= set(re.findall(r'\d[\d,]*', rest)) | set(x.replace(',', '') for x in re.findall(r'\d[\d,]*', rest))
    low = text.lower()
    for k, words in WORDS.items():
        if any(w in low for w in words):
            found.add(k)
    return found


def walk(x, out):
    if isinstance(x, bool) or x is None:
        return
    if isinstance(x, int):
        out.add(str(x))
    elif isinstance(x, float):
        return
    elif isinstance(x, str):
        m = re.fullmatch(r'(\d{4})-(\d{2})-(\d{2})( (\d{1,2}):(\d{2}))?', x)
        if m:
            out.add(str(int(m.group(3))))
            out.add(m.group(1))
            if m.group(4):
                out.add(f'{int(m.group(5))}:{m.group(6)}')
            return
        if re.fullmatch(r'\d{4}-\d{2}', x):
            out.add(x[:4])
            return
        if re.fullmatch(r'\d{1,2}:\d{2}', x):
            out.add(f'{int(x.split(":")[0])}:{x.split(":")[1]}')
    elif isinstance(x, dict):
        for k, v in x.items():
            walk(v, out)
    elif isinstance(x, list):
        for v in x:
            walk(v, out)


def check_text(item, problems, warnings):
    t = item['text']
    if not (60 <= len(t) <= 900):
        problems.append(f"{item['id']}: length {len(t)}")
    if FORBIDDEN.search(t):
        problems.append(f"{item['id']}: forbidden character")
    if TEMPLATE.search(t):
        problems.append(f"{item['id']}: chat-template-like string")
    if any(ord(c) < 32 and c != '\n' for c in t) or '\x7f' in t:
        problems.append(f"{item['id']}: control character")
    if t.count('\n') != 1 or not t.startswith('Promise: ') or '\nWhat happened: ' not in t:
        problems.append(f"{item['id']}: not the two-line shape")
    else:
        p, h = t.split('\nWhat happened: ', 1)
        if len(p) <= len('Promise: ') or not h.strip():
            problems.append(f"{item['id']}: empty part")
    for m in re.finditer(r'(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? (\d{1,2}) (' + '|'.join(MONTHS) + r') (\d{4})', t):
        d = dt.date(int(m.group(4)), MONTHS.index(m.group(3)) + 1, int(m.group(2)))
        if WEEKDAYS[d.weekday()] != m.group(1):
            problems.append(f"{item['id']}: {m.group(0)} is a {WEEKDAYS[d.weekday()]}")
    for m in re.finditer(r'(\d{1,2}) (' + '|'.join(MONTHS) + r') (\d{4}),? (?:was |is )?(?:a |an )?(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)', t):
        d = dt.date(int(m.group(3)), MONTHS.index(m.group(2)) + 1, int(m.group(1)))
        if WEEKDAYS[d.weekday()] != m.group(4):
            problems.append(f"{item['id']}: {m.group(0)} is a {WEEKDAYS[d.weekday()]}")


def main():
    if len(sys.argv) != 3:
        print('usage: python3 check_practice.py practice120.json answers.json')
        sys.exit(2)
    Q = json.load(open(sys.argv[1], encoding='utf-8'))
    A = json.load(open(sys.argv[2], encoding='utf-8'))
    problems, warnings = [], []
    if list(Q.keys()) != ['format', 'title', 'question', 'purpose', 'options', 'items']:
        problems.append('question keys or their order are wrong')
    if list(Q['options'].keys()) != ['kept', 'broken']:
        problems.append('options are not kept, broken')
    items = Q['items']
    answers = {a['id']: a for a in A['items']}
    if [i['id'] for i in items] != [f'P{n:03d}' for n in range(1, len(items) + 1)]:
        problems.append('ids are not P001.. in file order')
    if set(answers) != {i['id'] for i in items}:
        problems.append('answers.json and the question do not have the same ids')
    agree = 0
    by_type = {t: {'kept': 0, 'broken': 0} for t in TYPES}
    by_level = {1: {'kept': 0, 'broken': 0}, 2: {'kept': 0, 'broken': 0}, 3: {'kept': 0, 'broken': 0}}
    by_type_level = {t: {1: 0, 2: 0, 3: 0} for t in TYPES}
    lengths = []
    for it in items:
        if list(it.keys()) != ['id', 'text']:
            problems.append(f"{it['id']}: keys other than id and text")
        a = answers.get(it['id'])
        if not a:
            continue
        ans, trace = evaluate(a['evaluator'], a['data'])
        if ans == a['answer']:
            agree += 1
        else:
            problems.append(f"{it['id']}: recomputed {ans}, stored {a['answer']}")
        if trace != a['trace']:
            problems.append(f"{it['id']}: trace differs: recomputed {json.dumps(trace, ensure_ascii=False)}")
        if a['level'] >= 2 and not trace:
            problems.append(f"{it['id']}: level {a['level']} without an intermediate value")
        if a['type'] not in TYPES:
            problems.append(f"{it['id']}: unknown type {a['type']}")
        else:
            by_type[a['type']][a['answer']] += 1
            by_type_level[a['type']][a['level']] += 1
        by_level[a['level']][a['answer']] += 1
        check_text(it, problems, warnings)
        lengths.append(len(it['text']))
        nums = set()
        walk(a['data'], nums)
        present = numbers_in_text(it['text'])
        missing = sorted(n for n in nums if n not in present)
        if missing:
            warnings.append(f"{it['id']}: numbers in data not in the text as digits: {missing}")
    print(f'answers recomputed: {agree}/{len(items)} agree')
    print(f'{"type":16s} kept broken   L1 L2 L3')
    for t in TYPES:
        print(f'{t:16s} {by_type[t]["kept"]:4d} {by_type[t]["broken"]:6d}   {by_type_level[t][1]:2d} {by_type_level[t][2]:2d} {by_type_level[t][3]:2d}')
    print('level  kept broken')
    for lv in (1, 2, 3):
        print(f'  {lv}    {by_level[lv]["kept"]:4d} {by_level[lv]["broken"]:6d}')
    total_k = sum(v['kept'] for v in by_level.values())
    total_b = sum(v['broken'] for v in by_level.values())
    print(f'total  {total_k:4d} {total_b:6d}')
    if lengths:
        print(f'text length: min {min(lengths)}, mean {sum(lengths) / len(lengths):.1f}, max {max(lengths)}')
        if not (250 <= sum(lengths) / len(lengths) <= 450):
            problems.append('mean length outside 250 to 450')
    for w in warnings:
        print('WARNING', w)
    for p in problems:
        print('PROBLEM', p)
    print('OK' if not problems else f'{len(problems)} problem(s)')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
