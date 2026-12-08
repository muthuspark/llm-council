"""Matched replay arithmetic, cohort selection, identity and read-only API contracts."""
import copy
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import backtest, main, storage


def record(id, outcome, analyst=80, skeptic=20, version=1, seed=42):
    def estimate(role, p):
        return {'model': role, 'probability': p, 'status': 'estimated' if p is not None else 'abstained',
                'reason': 'Frozen estimate', 'expert': {'name': role.title(), 'model': 'local:1',
                    'system_prompt': f'{role} v{version if role == "analyst" else 1}', 'temperature': .3, 'seed': seed}}
    return {'id': id, 'conversation_id': 'test', 'title': 'Pilot', 'event': f'Event {id}',
            'criterion': 'Four completions', 'deadline': '2026-01-01', 'created_at': '2025-01-01',
            'probability': 60 if outcome == 'yes' else 40,
            'round': {'estimates': [estimate('analyst', analyst), estimate('skeptic', skeptic)]},
            'resolution': {'outcome': outcome, 'observations': 'Completion log'} if outcome else None}


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.items = [record('one', 'yes'), record('two', 'no', 20, 80, seed=100),
                      record('changed', 'yes', 90, 20, version=2), record('open', None), record('void', 'void')]

    def test_matched_scores_seed_independence_configuration_separation_and_contributions(self):
        before = copy.deepcopy(self.items)
        all_report = backtest.replay(self.items)
        self.assertEqual(len(all_report['configurations']), 3)
        self.assertEqual(all_report['matched_count'], 0)  # No event has both analyst versions.
        key = next(c['id'] for c in all_report['configurations'] if c['settings']['system_prompt'] == 'analyst v1')
        report = backtest.replay(self.items, [key])
        self.assertEqual(report['matched_count'], 2)
        self.assertAlmostEqual(report['personal_brier'], .16)
        self.assertAlmostEqual(report['full_brier'], .25)
        self.assertAlmostEqual(report['lineup_brier'], .04)
        contribution = next(c for c in report['contributions'] if c['configuration'] == key)
        self.assertEqual(contribution['count'], 2)
        self.assertAlmostEqual(contribution['improvement'], .39)
        self.assertAlmostEqual(contribution['without_brier'], .64)
        skeptic_key = next(c['id'] for c in report['configurations'] if c['role'] == 'skeptic')
        skeptic = next(c for c in report['contributions'] if c['configuration'] == skeptic_key)
        self.assertEqual(skeptic['count'], 3)
        self.assertAlmostEqual(skeptic['improvement'], (.04 + .04 + .01 - .25 - .25 - .2025) / 3)
        self.assertEqual({e['id'] for e in report['events']}, {'one', 'two'})
        self.assertEqual({e['reason'] for e in report['excluded']}, {'Unresolved', 'Unresolvable', 'Selected lineup incomplete'})
        self.assertEqual(self.items, before)
        self.assertNotIn('seed', report['configurations'][0]['settings'])

    def test_missing_estimates_single_expert_unknown_identity_and_empty_lineup(self):
        partial = record('partial', 'yes', 80, None)
        unknown = record('unknown', 'no'); unknown['round']['estimates'][1]['expert'] = None
        none = record('none', 'yes', None, None)
        report = backtest.replay([partial, unknown, none])
        self.assertEqual(report['matched_count'], 2)
        self.assertEqual(report['events'][1]['unidentified_estimates'], 1)
        self.assertEqual(report['contributions'][0]['count'], 0)
        self.assertIsNone(report['contributions'][0]['improvement'])
        self.assertEqual(report['excluded'][0]['reason'], 'No identifiable expert estimates')
        empty = backtest.replay(self.items, [])
        self.assertEqual(empty['matched_count'], 0)
        self.assertIsNone(empty['lineup_brier'])
        self.assertEqual(backtest.replay([])['total_count'], 0)
        with self.assertRaises(ValueError): backtest.replay(self.items, ['unknown'])
        key = report['selected'][0]
        with self.assertRaises(ValueError): backtest.replay([partial], [key, key])

    def test_duplicates_and_boundary_errors(self):
        event = record('duplicate', 'yes'); event['round']['estimates'].append(copy.deepcopy(event['round']['estimates'][0]))
        self.assertEqual(backtest.replay([event])['excluded'][0]['reason'], 'Duplicate expert configuration')
        self.assertEqual(backtest.error(100, 'yes'), 0)
        self.assertEqual(backtest.error(0, 'no'), 0)
        self.assertEqual(backtest.error(100, 'no'), 1)

    def test_api_offline_validation_and_unchanged_disk(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(storage, 'DATA_DIR', directory):
            client = TestClient(main.app)
            conversation = client.post('/api/conversations', json={}).json()
            conversation['forecasts'] = copy.deepcopy(self.items)
            storage.save_conversation(conversation)
            before = storage.get_conversation(conversation['id'])
            with patch.object(main, 'list_local_models', side_effect=AssertionError('No inference')):
                response = client.post('/api/forecasts/backtest', json={})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()['total_count'], 5)
            self.assertEqual(storage.get_conversation(conversation['id']), before)
            for payload in ({'configurations': ['missing']}, {'configurations': [True]}, {'extra': True}):
                self.assertEqual(client.post('/api/forecasts/backtest', json=payload).status_code, 422)
