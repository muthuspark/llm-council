"""One prospectively frozen signal, evaluated against original forecast priors."""
import copy
import math
from typing import Literal
from pydantic import Field, model_validator
from .commitments import PlainRecord


class Payoff(PlainRecord):
    name: str = Field(min_length=1, max_length=80)
    yes: float = Field(ge=-1e12, le=1e12, strict=True, allow_inf_nan=False)
    no: float = Field(ge=-1e12, le=1e12, strict=True, allow_inf_nan=False)


class PlanRequest(PlainRecord):
    name: str = Field(min_length=1, max_length=300)
    positive: str = Field(min_length=1, max_length=300)
    sensitivity: float = Field(ge=0, le=100, strict=True, allow_inf_nan=False)
    false_positive: float = Field(ge=0, le=100, strict=True, allow_inf_nan=False)
    cost: float = Field(ge=0, le=1e12, strict=True, allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=60)
    options: list[Payoff] = Field(min_length=2, max_length=6)
    accuracy_basis: str = Field(min_length=1, max_length=2000)
    prospective: bool = Field(strict=True)

    @model_validator(mode='after')
    def distinct(self):
        if not self.prospective:
            raise ValueError('Confirm that this evidence is not yet observed or included in the priors.')
        if len({o.name.casefold() for o in self.options}) != len(self.options):
            raise ValueError('Use distinct option names.')
        return self


class ObservationRequest(PlainRecord):
    outcome: Literal['positive', 'negative', 'inconclusive']
    observations: str = Field(min_length=1, max_length=12000)


def freeze(record, plan, timestamp):
    # A bounded snapshot excludes other evidence-update records and later estimates.
    estimates = copy.deepcopy((record.get('round') or {}).get('estimates', []))
    available = [e for e in estimates if type(e.get('probability')) in (int, float)
                 and math.isfinite(e['probability']) and 0 <= e['probability'] <= 100]
    priors = [{'id': 'personal', 'name': 'Your locked prediction', 'probability': record['probability']}]
    if available:
        priors.append({'id': 'pool', 'name': 'Expert pool', 'probability': math.fsum(e['probability'] for e in available) / len(available)})
    priors.extend({'id': f'expert-{i}', 'name': (e.get('expert') or {}).get('name') or e['model'],
                   'probability': e['probability'], 'model': e['model']} for i, e in enumerate(available))
    return {'version': 1, 'plan': plan, 'created_at': timestamp, 'observation': None, 'analysis': None,
            'baseline': {'event': record['event'], 'criterion': record['criterion'], 'deadline': record['deadline'],
                         'forecast_created_at': record['created_at'], 'priors': priors,
                         'round': copy.deepcopy(record.get('round')), 'estimates': estimates,
                         'coverage': len(available), 'total': len((record.get('round') or {}).get('models', []))}}


def evaluate(update, observation):
    plan = update['plan']
    options = plan['options']

    def action(p):
        values = [p * o['yes'] + (1 - p) * o['no'] for o in options]
        def compare(a, b):
            # Common payoff offsets must not turn a meaningful advantage into a tie.
            terms = (p * (a['yes'] - b['yes']), (1 - p) * (a['no'] - b['no']))
            delta = math.fsum(terms)
            tolerance = 16 * math.ulp(max(1, *(abs(t) for t in terms)))
            return 0 if abs(delta) <= tolerance else 1 if delta > 0 else -1

        best = 0
        for i in range(1, len(options)):
            if compare(options[i], options[best]) > 0:
                best = i
        return {'values': values, 'best': values[best],
                'winners': [i for i, option in enumerate(options) if compare(option, options[best]) == 0]}

    rows = []
    for prior in update['baseline']['priors']:
        p = prior['probability'] / 100
        before = action(p)
        row = {**prior, 'before': before, 'posterior': None, 'after': None, 'signal_chance': None}
        if observation['outcome'] != 'inconclusive':
            positive = observation['outcome'] == 'positive'
            yes_rate, no_rate = plan['sensitivity'] / 100, plan['false_positive'] / 100
            yes = p * (yes_rate if positive else 1 - yes_rate)
            no = (1 - p) * (no_rate if positive else 1 - no_rate)
            chance = yes + no
            row['signal_chance'] = chance
            if chance > 0:
                row.update(posterior=yes / chance * 100, after=action(yes / chance))
        rows.append(row)
    return {'method': 'single-frozen-signal-bayes-v1', 'rows': rows}
