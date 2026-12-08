"""Prospective locking, blind elicitation, idempotency and matched scoring."""
import asyncio
import copy
import json
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from backend import main, storage, forecasts


class ForecastTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(); self.addCleanup(directory.cleanup)
        p = patch.object(storage, 'DATA_DIR', directory.name); p.start(); self.addCleanup(p.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']
        self.path = f'/api/conversations/{self.id}/forecasts'
        self.answer = {'role': 'assistant', 'stage3': {'response': 'SECRET SYNTHESIS'},
                       'stage1': [{'model': 'analyst', 'response': 'SECRET EXPERT'}],
                       'stage2': [{'ranking': 'SECRET REVIEW'}],
                       'metadata': {'sources': [{'id': 'S1', 'text': 'Reported pilot data'}]}}
        c = storage.get_conversation(self.id)
        c['messages'] = [{'role': 'user', 'content': 'Pilot with five users'}, self.answer]
        storage.save_conversation(c)
        self.payload = dict(source_index=1, client_id='forecast-request-0001', event='Pilot finishes',
                            criterion='4 of 5 finish without help', deadline='2099-01-01', probability=73)

    def create(self, **changes):
        r = self.client.post(self.path, json={**self.payload, **changes})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def collect(self, record, mode='normal'):
        async def query(model, messages, **kwargs):
            text = messages[0]['content']
            for secret in ('SECRET SYNTHESIS', 'SECRET EXPERT', 'SECRET REVIEW', '"probability": 73'):
                self.assertNotIn(secret, text)
            self.assertIn('Reported pilot data', text)
            self.assertIn('Pilot with five users', text)
            if mode == 'partial' and model == 'skeptic': return {'content': '{}'}
            if mode == 'abstain': return {'content': json.dumps({'probability': None, 'reason': 'Too little information'})}
            return {'content': json.dumps({'probability': 80 if model == 'analyst' else 20, 'reason': 'Base rate and uncertainty'}), 'expert': {'name': model, 'model': 'local:1'}}
        with patch.object(main, 'validate_experts', new=AsyncMock()), patch.object(forecasts, 'query_model', new=query):
            r = self.client.post(f"{self.path}/{record['id']}/council", json={'models': ['analyst', 'skeptic']})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def resolve(self, record, outcome='yes'):
        with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
            r = self.client.post(f"{self.path}/{record['id']}/resolve", json={'outcome': outcome, 'observations': 'Completion log: four finished.'})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_full_lifecycle_blind_pool_scores_provenance_exports_and_fork(self):
        record = self.create()
        self.assertEqual(record, self.create())
        self.assertEqual(self.client.post(self.path, json={**self.payload, 'probability': 74}).status_code, 409)
        sampled = self.collect(record)
        self.assertEqual(sampled['baseline']['answer'], self.answer)
        self.assertEqual(forecasts.scored(sampled)['pooled'], 50)
        # No rerolls, even with changed configuration.
        with patch.object(forecasts, 'query_model', side_effect=AssertionError('No reroll')):
            r = self.client.post(f"{self.path}/{record['id']}/council", json={'models': ['inventor']})
        self.assertEqual(r.json(), sampled)
        resolved = self.resolve(sampled)
        self.assertEqual(resolved['round'], sampled['round'])
        ledger = self.client.get('/api/forecasts').json()
        self.assertNotIn('baseline', ledger['items'][0])
        self.assertEqual(ledger['summary']['paired_count'], 1)
        self.assertAlmostEqual(ledger['summary']['personal_brier'], .27**2)
        self.assertEqual(ledger['summary']['pooled_brier'], .25)
        self.assertEqual(self.resolve(sampled), resolved)
        with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
            self.assertEqual(self.client.post(f"{self.path}/{record['id']}/resolve", json={'outcome': 'no', 'observations': 'Changed report'}).status_code, 409)
        saved = self.client.get(f'/api/conversations/{self.id}').json()
        self.assertEqual(saved['forecasts'], [resolved])
        self.assertEqual(saved['messages'][1], self.answer)
        fork = self.client.post(f'/api/conversations/{self.id}/fork', json={'source_index': 1, 'title': 'Path'}).json()
        self.assertEqual(fork.get('forecasts', []), [])

    def test_no_hindsight_and_input_guards(self):
        for change in ({'deadline': '2000-01-01'}, {'deadline': forecasts.today_utc()}, {'deadline': '2099-02-30'},
                       {'deadline': '20990101'}, {'deadline': '2099-01-01T00:00:00'}, {'probability': True},
                       {'probability': 101}, {'probability': -1}, {'probability': 50.5}, {'event': ' '},
                       {'criterion': '\x00'}, {'source_index': 0}, {'source_index': True}, {'source_index': 99}, {'extra': 'no'}):
            self.assertEqual(self.client.post(self.path, json={**self.payload, **change}).status_code, 422, change)
        self.assertNotIn('forecasts', storage.get_conversation(self.id))
        record = self.create(); route = f"{self.path}/{record['id']}"
        self.assertEqual(self.client.post(route+'/resolve', json={'outcome': 'yes', 'observations': 'Early'}).status_code, 409)
        for payload in ({'models': ['analyst', 'analyst']}, {'models': ['unknown']}, {'models': []}):
            self.assertEqual(self.client.post(route+'/council', json=payload).status_code, 422)
        with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
            self.assertEqual(self.client.post(route+'/council', json={'models': ['analyst']}).status_code, 409)
        self.assertEqual(self.client.post(route+'/resolve', json={'outcome': 'yes', 'observations': ' '}).status_code, 422)
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.client.post(self.path, json=self.payload).status_code, 409)
            self.assertEqual(self.client.post(route+'/council', json={'models': ['analyst']}).status_code, 409)
            self.assertEqual(self.client.post(route+'/resolve', json={'outcome': 'yes', 'observations': 'Facts'}).status_code, 409)
        finally: main.active_runs.discard(self.id)
        self.assertEqual(self.client.post('/api/conversations/missing/forecasts', json=self.payload).status_code, 404)
        self.assertEqual(self.client.post(self.path+'/missing/resolve', json={'outcome': 'yes', 'observations': 'Facts'}).status_code, 404)

    def test_partial_abstention_void_and_matched_denominators(self):
        partial = self.collect(self.create(), 'partial')
        self.assertEqual(forecasts.scored(partial)['pooled'], 80)
        self.assertEqual(partial['round']['estimates'][1]['status'], 'unavailable')
        self.resolve(partial, 'no')
        personal = self.create(client_id='forecast-request-0002'); self.resolve(personal)
        abstained = self.collect(self.create(client_id='forecast-request-0003'), 'abstain'); self.resolve(abstained)
        void = self.collect(self.create(client_id='forecast-request-0004')); self.resolve(void, 'void')
        summary = self.client.get('/api/forecasts').json()['summary']
        self.assertEqual(summary['paired_count'], 1)
        self.assertEqual(summary['resolved_count'], 3)
        self.assertEqual(summary['void_count'], 1)
        self.assertAlmostEqual(summary['personal_brier'], .73**2)
        self.assertAlmostEqual(summary['pooled_brier'], .8**2)

    def test_offline_failures_release_locks_and_preserve_records(self):
        record = self.create(); before = copy.deepcopy(storage.get_conversation(self.id))
        with patch.object(main, 'validate_experts', side_effect=ValueError('Ollama offline')):
            response = self.client.post(f"{self.path}/{record['id']}/council", json={'models': ['analyst']})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(storage.get_conversation(self.id), before)
        self.assertNotIn(self.id, main.active_runs)
        with patch.object(storage, 'save_conversation', side_effect=OSError('Disk full')):
            client = TestClient(main.app, raise_server_exceptions=False)
            with patch.object(forecasts, 'today_utc', return_value='2099-01-01'):
                self.assertEqual(client.post(f"{self.path}/{record['id']}/resolve", json={'outcome': 'yes', 'observations': 'Facts'}).status_code, 500)
        self.assertEqual(storage.get_conversation(self.id), before)

    def test_model_output_validation_and_timeout(self):
        record = self.create()
        for value in ({'probability': True, 'reason': 'Bad'}, {'probability': 101, 'reason': 'Bad'},
                      {'probability': 50.5, 'reason': 'Bad'}, {'probability': 50, 'reason': ' '}, {'probability': 50, 'reason': 'x'*2001}, ['bad']):
            with patch.object(forecasts, 'query_model', new=AsyncMock(return_value={'content': json.dumps(value)})):
                result = asyncio.run(forecasts.collect_forecasts(record, ['analyst'], {}))
            self.assertEqual(result[0]['status'], 'unavailable')
        with patch.object(forecasts, 'query_model', side_effect=asyncio.TimeoutError):
            self.assertEqual(asyncio.run(forecasts.collect_forecasts(record, ['analyst'], {}))[0]['status'], 'unavailable')

    def test_frozen_context_failed_sources_bounds_and_late_round(self):
        for metadata in ({'error': 'failed'}, {'interrupted': True}):
            c = storage.get_conversation(self.id); c['messages'][1]['metadata'] = metadata; storage.save_conversation(c)
            self.assertEqual(self.client.post(self.path, json=self.payload).status_code, 422)
        c['messages'][1] = copy.deepcopy(self.answer); storage.save_conversation(c)
        record = self.create()
        c = storage.get_conversation(self.id)
        c['messages'][0]['content'] = 'LATER REPORT SHOULD NOT LEAK'
        c['messages'][1]['metadata']['sources'][0]['text'] = 'LATER SOURCE'
        storage.save_conversation(c)
        sampled = self.collect(record)
        self.assertEqual(sampled['baseline'], record['baseline'])
        self.assertNotIn('LATER', forecasts.forecast_prompt(sampled))
        late = self.create(client_id='forecast-request-late')
        async def query(*args, **kwargs):
            self.assertIn(self.id, main.active_runs)
            return {'content': json.dumps({'probability': 60, 'reason': 'Estimate'})}
        with patch.object(main, 'validate_experts', new=AsyncMock()), patch.object(forecasts, 'query_model', new=query), patch.object(forecasts, 'today_utc', side_effect=['2098-12-31', '2099-01-01']):
            response = self.client.post(f"{self.path}/{late['id']}/council", json={'models': ['analyst']})
        self.assertEqual(response.status_code, 409)
        self.assertIsNone(storage.get_conversation(self.id)['forecasts'][1]['round'])
        self.assertNotIn(self.id, main.active_runs)
        c = storage.get_conversation(self.id)
        c['forecasts'][1]['baseline']['user_reports'] = [{'role': 'user', 'content': 'x' * 49000}]
        storage.save_conversation(c)
        self.assertEqual(self.client.post(f"{self.path}/{late['id']}/council", json={'models': ['analyst']}).status_code, 422)

    def test_fences_accepted_but_duplicate_probabilities_never_repaired(self):
        record = self.create()
        with patch.object(forecasts, 'query_model', new=AsyncMock(return_value={'content': '```json\n{"probability": 50, "reason": "Unknown base rate"}\n```'})):
            result = asyncio.run(forecasts.collect_forecasts(record, ['analyst'], {}))
        self.assertEqual(result[0]['probability'], 50)
        for text in ('{"probability": 50, "probability": 80, "reason": "Contradiction"}',
                     '{"probability": 0.5, "reason": "Wrong scale"}'):
            with patch.object(forecasts, 'query_model', new=AsyncMock(return_value={'content': text})):
                result = asyncio.run(forecasts.collect_forecasts(record, ['analyst'], {}))
            self.assertEqual(result[0]['status'], 'unavailable')
