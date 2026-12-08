"""Exact regret envelope over expert judgments and independent unknown cells.

Linear fit means its maximum over any convex mixture of experts occurs at an
individual expert. For a distinct rival, independent cell intervals attain the
pairwise maximum at rival highs and candidate lows. Self regret is always zero.
Required minima remain conservative gates, independent of priority weights.
"""
from copy import deepcopy

METHOD = 'expert-envelope-minimax-regret-v1'


def robustness_report(baseline):
    brief = baseline['decision']
    assessments = baseline['stage1']
    failed = list(dict.fromkeys(baseline.get('failed_models', [])))
    experts = [{**a, 'missing': False} for a in assessments]
    experts += [{'model': model, 'ratings': {}, 'missing': True} for model in failed
                if model not in {a['model'] for a in assessments}]
    if not experts:
        experts = [{'model': 'Unassessed council', 'ratings': {}, 'missing': True}]
    weights = [c['weight'] for c in brief['criteria']]
    total = sum(weights)

    def cell(expert, o, c):
        value = expert.get('ratings', {}).get(f'o{o + 1}_c{c + 1}', {}) or {}
        score = value.get('score')
        known = type(score) is int and 0 <= score <= 5
        return {'low': score if known else 0, 'high': score if known else 5,
                'unknown': not known, 'reason': value.get('reason', 'No assessment was returned.')}

    rows = []
    for o, option in enumerate(brief['options']):
        requirements = []
        for c, criterion in enumerate(brief['criteria']):
            if criterion.get('minimum') is None:
                continue
            cells = [cell(e, o, c) for e in experts]
            requirements.append({'criterion': criterion['name'], 'minimum': criterion['minimum'],
                                 'below': sum(not v['unknown'] and v['low'] < criterion['minimum'] for v in cells),
                                 'unknown': sum(v['unknown'] for v in cells)})
        status = ('blocked' if any(g['below'] for g in requirements) else
                  'unresolved' if any(g['unknown'] for g in requirements) else 'meets')
        rows.append({'option': option, 'status': status, 'requirements': requirements})
    possible = [i for i, r in enumerate(rows) if r['status'] != 'blocked']
    for o, row in enumerate(rows):
        row['expert_fits'] = [
            {'expert': e['model'], 'missing': e['missing'],
             'low': sum(cell(e, o, c)['low'] * w for c, w in enumerate(weights)) / total,
             'high': sum(cell(e, o, c)['high'] * w for c, w in enumerate(weights)) / total}
            for e in experts]
        row['worst_regret'] = None
        row['witnesses'] = []
        if row['status'] == 'blocked':
            continue
        # Include unresolved rivals: they could become eligible after observation.
        worst = 0
        witnesses = []
        for e in experts:
            for rival in possible:
                if rival == o:
                    continue
                terms = []
                for c, criterion in enumerate(brief['criteria']):
                    own, other = cell(e, o, c), cell(e, rival, c)
                    terms.append({'criterion': criterion['name'], 'weight': weights[c],
                                  'candidate': own, 'rival': other,
                                  'contribution': (other['high'] - own['low']) * weights[c] / total})
                gap = sum(t['contribution'] for t in terms)
                if gap > worst + 1e-9:
                    worst, witnesses = gap, []
                if gap > 1e-9 and abs(gap - worst) <= 1e-9:
                    witnesses.append({'expert': e['model'], 'missing': e['missing'],
                                      'rival': brief['options'][rival], 'gap': gap, 'terms': terms})
        row['worst_regret'] = worst
        row['witnesses'] = witnesses
    eligible = [r for r in rows if r['status'] == 'meets']
    # A max-regret tie can include a uniformly dominated choice. Prefer the
    # frontier, using interval dominance only when it holds for every expert.
    for o, row in enumerate(rows):
        row['dominated_by'] = []
        if row['status'] != 'meets':
            continue
        for other, rival in enumerate(rows):
            if other == o or rival['status'] != 'meets':
                continue
            gaps = [b['low'] - a['high'] for a, b in zip(row['expert_fits'], rival['expert_fits'])]
            if all(g >= -1e-9 for g in gaps) and any(g > 1e-9 for g in gaps):
                row['dominated_by'].append(rival['option'])
    frontier = [r for r in eligible if not r['dominated_by']]
    best = min((r['worst_regret'] for r in frontier), default=None)
    return {'method': METHOD, 'rows': rows, 'missing_experts': failed,
            'robust_best': [r['option'] for r in eligible if r['worst_regret'] <= 1e-9],
            'minimax': [r['option'] for r in frontier if abs(r['worst_regret'] - best) <= 1e-9],
            'minimum_worst_regret': best, 'inputs': deepcopy(baseline)}
