"""Revision journeys exercise the real API, orchestration, and disk snapshots."""
import asyncio
import copy
import json
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from backend import main, storage, council, decision_lab
from backend.decision_revision import revision_snapshot, validate_update
from test_decision_lab import BRIEF, ratings


class DecisionRevisionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        p = patch.object(storage, 'DATA_DIR', folder.name)
        p.start(); self.addCleanup(p.stop)
        p = patch.object(main, 'validate_experts', AsyncMock(return_value=[]))
        p.start(); self.addCleanup(p.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']
        self.path = f'/api/conversations/{self.id}/message'
        self.brief = copy.deepcopy(BRIEF)
        self.brief['criteria'][0]['minimum'] = 4
        self.calls = []
        self.mode = 'original'
        self.experts = ['analyst', 'skeptic']
        async def query(model, messages, **kwargs):
            self.calls.append(copy.deepcopy((model, messages, kwargs)))
            if 'tradeoffs' in (kwargs.get('response_format') or {}).get('properties', {}):
                if self.mode == 'moderator':
                    return None
                return {'content': json.dumps({k: 'Inspect current supplied facts.' for k in decision_lab.COMMENTARY_FIELDS})}
            if kwargs.get('response_format'):
                if self.mode == 'invalid' or self.mode == 'partial' and model == 'skeptic':
                    return {'content': '{}'}
                data = ratings(self.brief)
                for key, score in zip(data, [5, 1, 1, 5] if self.mode == 'original' else [1, 1, 5, 5]):
                    data[key] = {'score': score, 'reason': 'OLD REASON NEVER INJECT' if self.mode == 'original' else 'New estimate supports this judgment.'}
                return {'content': json.dumps(data), 'expert': {'model': 'local', 'temperature': 0.5}}
            return {'content': 'Review current facts. FINAL RANKING:\n1. Response A\n2. Response B'}
        for module in [decision_lab, council]:
            p = patch.object(module, 'query_model', side_effect=query)
            p.start(); self.addCleanup(p.stop)
        self.client.post(f'/api/conversations/{self.id}/sources', json={'title': 'Old quote', 'text': 'OLD SOURCE NEVER INJECT'})
        self.assertEqual(self.post_run({'decision': self.brief}, 'Original user facts').status_code, 200)
        self.original = copy.deepcopy(storage.get_conversation(self.id)['messages'])
        self.calls.clear()
        self.mode = 'revised'
        self.client.delete(f'/api/conversations/{self.id}/sources/S1')
        self.client.post(f'/api/conversations/{self.id}/sources', json={'title': 'New quote', 'text': 'New source estimate'})

    def post_run(self, result, content=None):
        return self.client.post(self.path, json={'content': content or 'New reported cost estimate', 'models': self.experts, **result})

    def test_blind_reassessment_preserves_requirements_and_all_stage_context(self):
        self.assertEqual(self.post_run({'revise_of': 1}).status_code, 200)
        conversation = storage.get_conversation(self.id)
        saved = conversation['messages'][-1]
        self.assertEqual(conversation['messages'][:2], self.original)
        self.assertEqual(saved['metadata']['decision'], self.brief)
        revision = saved['metadata']['revision']
        self.assertEqual(revision['baseline']['stage1'], self.original[-1]['stage1'])
        self.assertEqual(revision['baseline']['sources'][0]['text'], 'OLD SOURCE NEVER INJECT')
        self.assertEqual(saved['metadata']['sources'][0]['text'], 'New source estimate')
        changes = saved['metadata']['revision_changes']
        self.assertEqual(changes['before']['clear_leader'], ['Keep current tool'])
        self.assertEqual(changes['after']['clear_leader'], ['Build in-house'])
        self.assertEqual(changes['before']['weighted_fit_bounds_out_of_5'][1]['status'], 'blocked')
        self.assertEqual(changes['after']['weighted_fit_bounds_out_of_5'][1]['status'], 'meets')
        self.assertEqual(len(self.calls), 5)
        for _, messages, _ in self.calls:
            text = json.dumps(messages)
            self.assertIn('Original user facts', text)
            self.assertIn('New reported cost estimate', text)
            self.assertIn('New source estimate', text)
            self.assertNotIn('OLD REASON NEVER INJECT', text)
            self.assertNotIn('OLD SOURCE NEVER INJECT', text)
            self.assertNotIn('Keep current tool leads', text)
        self.assertNotIn('required minimum 4/5', self.calls[0][1][-1]['content'])
        self.assertIn('required minimum 4/5', self.calls[-1][1][-1]['content'])
        self.assertNotIn(self.id, main.active_runs)

    def test_chained_updates_exclude_unrelated_turns_and_do_not_nest_baselines(self):
        self.post_run({'revise_of': 1}, 'First new report')
        self.post_run({}, 'UNRELATED LATER TURN')
        self.calls.clear()
        self.post_run({'revise_of': 3}, 'Second new report')
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(saved['metadata']['revision']['context'], ['Original user facts', 'First new report', 'Second new report'])
        self.assertNotIn('revision', saved['metadata']['revision']['baseline'])
        for _, messages, _ in self.calls:
            text = json.dumps(messages)
            self.assertIn('First new report', text)
            self.assertIn('Second new report', text)
            self.assertNotIn('UNRELATED LATER TURN', text)
        self.assertIn('Second new report', json.dumps(main.build_history(storage.get_conversation(self.id))))

    def test_missing_expert_and_failed_moderator_are_explicit_and_retryable(self):
        self.mode = 'partial'
        self.post_run({'revise_of': 1})
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(saved['metadata']['failed_models'], ['skeptic'])
        changes = saved['metadata']['revision_changes']
        self.assertIsNone(changes['after']['clear_leader'])
        self.assertTrue(any(c['model'] == 'skeptic' and c['after'] is None for c in changes['cells']))
        self.mode = 'moderator'
        self.assertEqual(self.post_run({'revise_of': 1}).status_code, 502)
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertTrue(saved['metadata']['error'])
        self.assertIn('revision_changes', saved['metadata'])
        self.assertEqual(self.post_run({'revise_of': 5}).status_code, 422)
        self.mode = 'revised'
        self.assertEqual(self.post_run({'revise_of': 1}).status_code, 200)

    def test_invalid_sources_modes_and_bounds_do_not_write(self):
        for extra in [{'revise_of': v} for v in [0, 999, -1, True, '1']] + [
            {'revise_of': 1, **mode} for mode in [
                {'decision': self.brief}, {'challenge_of': 1}, {'experiment_id': 'missing'},
                {'interview_id': 'missing'}, {'path_ids': [self.id, 'missing']}]]:
            with self.subTest(extra=extra):
                self.assertEqual(self.post_run(extra).status_code, 422)
        for content in [' ', 'x' * 12001]:
            self.assertEqual(self.post_run({'revise_of': 1}, content).status_code, 422)
        self.assertEqual(storage.get_conversation(self.id)['messages'], self.original)
        self.mode = 'invalid'
        self.assertEqual(self.post_run({'revise_of': 1}).status_code, 502)
        self.assertEqual(self.post_run({'revise_of': 3}).status_code, 422)
        self.assertNotIn(self.id, main.active_runs)
        snapshot = revision_snapshot(storage.get_conversation(self.id), 1)
        snapshot['context'] = ['x' * 60000]
        with self.assertRaises(main.HTTPException):
            validate_update(snapshot, 'new')

    def test_inventory_race_active_lock_and_interview_mode(self):
        async def remove_during_inventory(*args):
            conversation = storage.get_conversation(self.id)
            conversation['messages'] = []
            storage.save_conversation(conversation)
        self.assertEqual(self.client.post(f'/api/conversations/{self.id}/interview', json={'content': 'New report', 'revise_of': 1}).status_code, 422)
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.post_run({'revise_of': 1}).status_code, 409)
        finally:
            main.active_runs.discard(self.id)
        with patch.object(main, 'validate_experts', side_effect=remove_during_inventory):
            self.assertEqual(self.post_run({'revise_of': 1}).status_code, 422)
        self.assertEqual(storage.get_conversation(self.id)['messages'], [])

    def test_original_interview_lessons_settings_and_unknowns_remain_inspectable(self):
        conversation = storage.get_conversation(self.id)
        baseline = conversation['messages'][1]['metadata']
        lesson = {'id': 'lesson-id', 'title': 'Original lesson', 'applies_when': 'Choosing a tool',
                  'lesson': 'ORIGINAL CURATED CONTEXT', 'created_at': '2026-12-09'}
        baseline['memories'] = [lesson]
        baseline['interview'] = {'questions': [{'question': 'Original capacity?', 'answer': 'INTERVIEW USER REPORT'}]}
        conversation['memories'] = [{**lesson, 'lesson': 'CHANGED WORKING LESSON NEVER INJECT'}]
        storage.save_conversation(conversation)
        # Give the new generation a changed model identity, plus a real unknown.
        original_query = decision_lab.query_model.side_effect
        async def changed_query(model, messages, **kwargs):
            result = await original_query(model, messages, **kwargs)
            if 'o1_c1' in (kwargs.get('response_format') or {}).get('properties', {}):
                data = json.loads(result['content'])
                data['o1_c1']['score'] = None
                result['content'] = json.dumps(data)
                result['expert']['model'] = 'another-local-model'
            return result
        with patch.object(decision_lab, 'query_model', side_effect=changed_query):
            self.assertEqual(self.post_run({'revise_of': 1}).status_code, 200)
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(saved['metadata']['memories'], [lesson])
        changes = saved['metadata']['revision_changes']
        self.assertEqual(changes['settings_changed'], ['analyst', 'skeptic'])
        self.assertEqual(changes['after']['weighted_fit_bounds_out_of_5'][0]['status'], 'unresolved')
        self.assertTrue(any(c['after'] and c['after']['score'] is None for c in changes['cells']))
        for _, messages, _ in self.calls:
            text = json.dumps(messages)
            self.assertIn('ORIGINAL CURATED CONTEXT', text)
            self.assertIn('INTERVIEW USER REPORT', text)
            self.assertNotIn('CHANGED WORKING LESSON NEVER INJECT', text)

    def test_cancel_keeps_revision_provenance_and_releases_lock(self):
        async def scenario():
            request = main.SendMessageRequest(content='New report', revise_of=1, models=['analyst'])
            conversation, models, chairman = await main.prepare_run(self.id, request)
            main.active_runs.add(self.id)
            gen = main.deliberate(self.id, request, conversation, models, chairman)
            await anext(gen)
            with self.assertRaises(asyncio.CancelledError):
                await gen.athrow(asyncio.CancelledError())
        asyncio.run(scenario())
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertTrue(saved['metadata']['interrupted'])
        self.assertEqual(saved['metadata']['revision']['context'][-1], 'New report')
        self.assertNotIn(self.id, main.active_runs)
