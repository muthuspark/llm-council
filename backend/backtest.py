"""Read-only historical replay. All comparisons use explicit, matched cohorts."""
import hashlib
import json
import math
from .commitments import PlainRecord


class BacktestRequest(PlainRecord):
    configurations: list[str] | None = None


def mean(values):
    return math.fsum(values) / len(values) if values else None


def error(probability, outcome):
    return (probability / 100 - (outcome == 'yes')) ** 2


def replay(items, selected=None):
    catalog, events, excluded = {}, [], []
    for record in items:
        estimates = []
        for estimate in (record.get('round') or {}).get('estimates', []):
            p, expert = estimate.get('probability'), estimate.get('expert')
            if type(p) is not int or not 0 <= p <= 100:
                continue
            # Never reconstruct old identities from today's mutable configuration.
            if not isinstance(expert, dict) or not expert.get('model'):
                continue
            settings = {k: v for k, v in expert.items() if k not in
                        ('seed', 'id', 'name', 'subtitle', 'description')}
            identity = {'role': estimate['model'], 'settings': settings}
            key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
            catalog[key] = {'id': key, 'role': estimate['model'],
                            'name': expert.get('name') or estimate['model'], 'settings': settings}
            estimates.append({'configuration': key, 'probability': p})
        outcome = (record.get('resolution') or {}).get('outcome')
        reason = ('Unresolved' if not outcome else 'Unresolvable' if outcome == 'void'
                  else 'No identifiable expert estimates' if not estimates else None)
        # A duplicate identity within one event cannot count as two independent votes.
        if len({e['configuration'] for e in estimates}) != len(estimates):
            reason = 'Duplicate expert configuration'
        base = {k: record[k] for k in ('id', 'conversation_id', 'title', 'event', 'criterion', 'deadline')}
        if reason:
            excluded.append({**base, 'reason': reason})
        else:
            events.append({**base, 'outcome': outcome, 'observations': record['resolution']['observations'],
                           'personal': record['probability'], 'estimates': estimates,
                           'unidentified_estimates': sum(type(e.get('probability')) is int and not (e.get('expert') or {}).get('model')
                               for e in (record.get('round') or {}).get('estimates', []))})
    selected = sorted(catalog) if selected is None else selected
    if len(selected) != len(set(selected)) or any(key not in catalog for key in selected):
        raise ValueError('Choose distinct saved configurations. Reload the backtest to refresh available experts.')
    chosen = set(selected)
    matched = []
    for event in events:
        estimates = event['estimates']
        by_id = {e['configuration']: e['probability'] for e in estimates}
        if not chosen or not chosen.issubset(by_id):
            excluded.append({**{k: event[k] for k in ('id', 'conversation_id', 'title', 'event', 'criterion', 'deadline')},
                             'reason': 'No lineup selected' if not chosen else 'Selected lineup incomplete'})
            continue
        full = mean(list(by_id.values()))
        lineup = mean([by_id[k] for k in selected])
        matched.append({**event, 'full_pool': full, 'lineup': lineup,
                        'personal_brier': error(event['personal'], event['outcome']),
                        'full_brier': error(full, event['outcome']), 'lineup_brier': error(lineup, event['outcome'])})
    contributions = []
    for key, _config in sorted(catalog.items(), key=lambda pair: (pair[1]['name'], pair[0])):
        cohort = []
        for event in events:
            by_id = {e['configuration']: e['probability'] for e in event['estimates']}
            if key not in by_id or len(by_id) < 2:
                continue
            full = mean(list(by_id.values()))
            without = mean([p for k, p in by_id.items() if k != key])
            cohort.append({'forecast_id': event['id'], 'conversation_id': event['conversation_id'],
                           'with_brier': error(full, event['outcome']), 'without_brier': error(without, event['outcome'])})
        contributions.append({'configuration': key, 'count': len(cohort),
                              'with_brier': mean([e['with_brier'] for e in cohort]),
                              'without_brier': mean([e['without_brier'] for e in cohort]),
                              'improvement': mean([e['without_brier'] - e['with_brier'] for e in cohort]),
                              'events': cohort})
    return {'method': 'council-backtest-v1', 'configurations': list(catalog.values()),
            'selected': selected, 'total_count': len(items), 'eligible_count': len(events),
            'matched_count': len(matched), 'personal_brier': mean([e['personal_brier'] for e in matched]),
            'full_brier': mean([e['full_brier'] for e in matched]),
            'lineup_brier': mean([e['lineup_brier'] for e in matched]),
            'events': matched, 'eligible_events': events, 'excluded': excluded, 'contributions': contributions}
