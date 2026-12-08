"""Evidence updates must be prospective, immutable, and independent of scoring."""
import copy
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main, storage, forecasts, evidence_update


class EvidenceUpdateTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        p = patch.object(storage, 'DATA_DIR', folder.name); p.start(); self.addCleanup(p.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']
        self.forecast = {'id': 'prediction', 'created_at': '2026-12-01T00:00:00Z', 'event': 'Demand grows',
                         'criterion': 'Annual orders grow twenty percent', 'deadline': '2099-01-01',
                         'probability': 60, 'resolution': None, 'round': {'models': ['a', 'b', 'c'], 'estimates': [
                             {'model': 'a', 'probability': 80, 'expert': {'name': 'Analyst'}},
                             {'model': 'b', 'probability': 20, 'expert': None},
                             {'model': 'c', 'probability': None, 'status': 'abstained'}]}}
        c = storage.get_conversation(self.id); c['forecasts'] = [self.forecast]
        c['messages'] = [{'role': 'user', 'content': 'Question'}]; storage.save_conversation(c)
        self.path = f'/api/conversations/{self.id}/forecasts/prediction'
        self.plan = dict(name='Demand survey', positive='At least 40% intend to buy', sensitivity=80,
                         false_positive=20, cost=5, unit='net dollars',
                         options=[dict(name='Reserve', yes=100, no=-100), dict(name='Wait', yes=0, no=0)],
                         accuracy_basis='Hypothetical scenario, not validated', prospective=True)
        self.observation = dict(outcome='negative', observations='Only 10% intend to buy; survey.csv')

    def lock(self, **changes):
        response = self.client.post(self.path+'/evidence-plan', json={**self.plan, **changes})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def observe(self, **changes):
        response = self.client.post(self.path+'/evidence-observation', json={**self.observation, **changes})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_full_lifecycle_frozen_priors_action_change_and_scoring_isolation(self):
        before = storage.get_conversation(self.id)
        locked = self.lock(); self.assertEqual(self.lock(), locked)
        self.assertEqual(locked['evidence_update']['baseline']['coverage'], 2)
        with patch.object(forecasts, 'query_model', side_effect=AssertionError('No inference')):
            result = self.observe()
        rows = result['evidence_update']['analysis']['rows']
        self.assertEqual(len(rows), 4)
        self.assertAlmostEqual(rows[0]['posterior'], 100 * .12 / .44)
        self.assertEqual(rows[0]['before']['winners'], [0]); self.assertEqual(rows[0]['after']['winners'], [1])
        self.assertAlmostEqual(rows[1]['posterior'], 20)
        self.assertAlmostEqual(rows[2]['posterior'], 50)
        self.assertEqual(rows[2]['after']['winners'], [0, 1])
        self.assertEqual(self.observe(), result)
        for key in self.forecast: self.assertEqual(result[key], self.forecast[key])
        after = storage.get_conversation(self.id)
        self.assertEqual(after['messages'], before['messages'])
        self.assertEqual(forecasts.scored(result), forecasts.scored(self.forecast))
        self.assertEqual(self.client.get(f'/api/conversations/{self.id}').json()['forecasts'][0], result)
        self.assertEqual(self.client.post(self.path+'/evidence-observation', json={**self.observation, 'outcome': 'positive'}).status_code, 409)
        self.assertEqual(self.client.post(self.path+'/evidence-plan', json={**self.plan, 'cost': 10}).status_code, 409)
        # Idempotent retries still work after the deadline, without reopening entry.
        with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
            self.assertEqual(self.observe(), result); self.assertEqual(self.lock(), result)

    def test_strict_validation_locks_deadlines_missing_records_and_atomic_failure(self):
        for changes in [dict(sensitivity=True), dict(false_positive=101), dict(cost=-1), dict(cost='5'),
                        dict(prospective=False), dict(prospective=1), dict(accuracy_basis=' '),
                        dict(extra='bad'), dict(options=[dict(name='A', yes=0, no=0), dict(name='a', yes=0, no=0)]),
                        dict(options=[dict(name='A', yes=True, no=0), dict(name='B', yes=0, no=0)])]:
            self.assertEqual(self.client.post(self.path+'/evidence-plan', json={**self.plan, **changes}).status_code, 422, changes)
        self.assertEqual(self.client.post(self.path+'/evidence-observation', json=self.observation).status_code, 409)
        with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
            self.assertEqual(self.client.post(self.path+'/evidence-plan', json=self.plan).status_code, 409)
        main.active_runs.add(self.id)
        try: self.assertEqual(self.client.post(self.path+'/evidence-plan', json=self.plan).status_code, 409)
        finally: main.active_runs.discard(self.id)
        self.lock()
        for change in [dict(outcome='yes'), dict(observations=' '), dict(extra='bad')]:
            self.assertEqual(self.client.post(self.path+'/evidence-observation', json={**self.observation, **change}).status_code, 422)
        with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
            self.assertEqual(self.client.post(self.path+'/evidence-observation', json=self.observation).status_code, 409)
        before = storage.get_conversation(self.id)
        with patch.object(storage, 'save_conversation', side_effect=OSError('Disk full')):
            client = TestClient(main.app, raise_server_exceptions=False)
            self.assertEqual(client.post(self.path+'/evidence-observation', json=self.observation).status_code, 500)
        self.assertEqual(storage.get_conversation(self.id), before)
        self.assertEqual(self.client.post(self.path.replace('prediction', 'missing')+'/evidence-plan', json=self.plan).status_code, 404)
        main.active_runs.add(self.id)
        try: self.assertEqual(self.client.post(self.path+'/evidence-observation', json=self.observation).status_code, 409)
        finally: main.active_runs.discard(self.id)
        c = storage.get_conversation(self.id); c['forecasts'][0]['resolution'] = {'outcome': 'void'}; storage.save_conversation(c)
        self.assertEqual(self.client.post(self.path+'/evidence-observation', json=self.observation).status_code, 409)

    def test_later_estimates_and_draft_edits_cannot_change_the_saved_record(self):
        self.lock()
        c = storage.get_conversation(self.id)
        c['forecasts'][0]['round']['estimates'][0]['probability'] = 99
        storage.save_conversation(c)
        record = self.observe()
        self.assertEqual(record['evidence_update']['baseline']['priors'][2]['probability'], 80)
        self.assertEqual(record['evidence_update']['baseline']['round']['estimates'][0]['probability'], 80)

    def test_inconclusive_impossible_endpoints_inversion_and_probability_grid(self):
        for p in [0, 20, 60, 100]:
            for sensitivity in [0, 20, 80, 100]:
                for fp in [0, 20, 80, 100]:
                    record = copy.deepcopy(self.forecast); record['probability'] = p
                    update = evidence_update.freeze(record, {**self.plan, 'sensitivity': sensitivity, 'false_positive': fp}, 'now')
                    for outcome in ['positive', 'negative', 'inconclusive']:
                        analysis = evidence_update.evaluate(update, {'outcome': outcome})
                        row = analysis['rows'][0]
                        if outcome == 'inconclusive' or row['signal_chance'] == 0:
                            self.assertIsNone(row['posterior']); self.assertIsNone(row['after'])
                        else:
                            self.assertTrue(0 <= row['posterior'] <= 100)
                            self.assertTrue(row['after']['winners'])
        self.lock(sensitivity=0, false_positive=0)
        result = self.observe(outcome='positive')
        self.assertTrue(all(r['posterior'] is None for r in result['evidence_update']['analysis']['rows']))

    def test_small_action_advantages_survive_large_common_payoff_offsets(self):
        record = copy.deepcopy(self.forecast)
        plan = copy.deepcopy(self.plan)
        # Adding the same trillion-dollar offset cannot erase a real difference.
        plan['options'] = [dict(name='A', yes=1e12, no=1e12),
                           dict(name='B', yes=1e12 - .001, no=1e12 - .001)]
        update = evidence_update.freeze(record, plan, 'now')
        row = evidence_update.evaluate(update, {'outcome': 'positive'})['rows'][0]
        self.assertEqual(row['before']['winners'], [0])
        self.assertEqual(row['after']['winners'], [0])
        plan['options'].reverse()
        update = evidence_update.freeze(record, plan, 'now')
        row = evidence_update.evaluate(update, {'outcome': 'positive'})['rows'][0]
        self.assertEqual(row['before']['winners'], [1])
        self.assertEqual(row['after']['winners'], [1])
