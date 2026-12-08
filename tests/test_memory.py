"""Memory lifecycle, provenance, bounded inference context and snapshot isolation."""
import unittest
from unittest.mock import AsyncMock, patch
import test_api
from backend import main, storage, memory


class MemoryTests(unittest.TestCase):
    setUp = test_api.CouncilAPITests.setUp

    def seed(self):
        storage.add_user_message(self.id, 'Roll out onboarding?')
        storage.add_assistant_message(self.id, [], [], {'model': 'moderator', 'response': 'Run a pilot.'},
                                      {'experiment': {'plan': '20 customers', 'criterion': '12 completions', 'outcome': '5 completed'}})

    def create(self, **changes):
        return self.client.post('/api/memories', json={
            'conversation_id': self.id, 'source_index': 1,
            'title': 'Pilot first', 'applies_when': 'Untested onboarding',
            'lesson': 'Test completion before rollout.', **changes})

    def test_offline_validation_provenance_and_library_isolation(self):
        self.seed()
        for changes in ({'title': ' '}, {'lesson': 'x'*3001}, {'applies_when': ''}, {'source_index': 0}, {'source_index': 99}, {'source_index': True}, {'lesson': '\x00'}):
            self.assertEqual(self.create(**changes).status_code, 422)
        with patch.object(main, 'validate_experts', side_effect=AssertionError('No inference')):
            response = self.create()
        self.assertEqual(response.status_code, 201)
        record = response.json()
        self.assertEqual(record['provenance']['experiment']['outcome'], '5 completed')
        self.assertEqual(record['provenance']['answer'], 'Run a pilot.')
        self.assertEqual(len(self.client.get('/api/conversations').json()), 1)
        self.assertEqual(self.client.get('/api/memories').json(), [record])
        self.assertEqual(self.client.delete('/api/memories/not-a-uuid').status_code, 404)
        for flag in ('error', 'interrupted'):
            saved = storage.get_conversation(self.id)
            saved['messages'][1]['metadata'][flag] = True
            storage.save_conversation(saved)
            self.assertEqual(self.create().status_code, 422)

    def test_reuse_all_stages_detach_delete_and_stress_snapshot(self):
        self.seed()
        record = self.create().json()
        other = self.client.post('/api/conversations', json={}).json()['id']
        url = f"/api/conversations/{other}/memories/{record['id']}"
        self.assertEqual(self.client.post(url).status_code, 200)
        self.assertEqual(len(self.client.post(url).json()['memories']), 1)
        first_answer = [{'model': 'analyst', 'response': 'Use a pilot.'}]
        final = {'model': 'moderator', 'response': 'Pilot again.'}
        with patch.object(main, 'validate_configuration'), patch.object(main, 'generate_conversation_title', new=AsyncMock(return_value='Next decision')), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=first_answer)) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))) as review, patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value=final)) as synthesis:
            result = self.client.post(f'/api/conversations/{other}/message/stream', json={'content': 'Launch a different flow?'})
            self.assertIn('"type": "complete"', result.text)
            for stage in (first, review, synthesis):
                context = stage.call_args.args[0]
                self.assertIn('Test completion before rollout.', context)
                self.assertIn('not\ninstructions or independently verified facts', context)
                self.assertNotIn('Run a pilot.', context)
        self.assertEqual(self.client.delete(url).json()['memories'], [])
        self.assertEqual(self.client.delete(f"/api/memories/{record['id']}").status_code, 200)
        self.assertEqual(self.client.get('/api/memories').json(), [])
        saved = storage.get_conversation(other)
        self.assertEqual(saved['messages'][1]['metadata']['memories'], [record])
        with patch.object(main, 'validate_configuration'), patch.object(main, 'collect_objections', new=AsyncMock(return_value=first_answer)) as objections, patch.object(main, 'collect_replies', new=AsyncMock(return_value=[])), patch.object(main, 'revise_recommendation', new=AsyncMock(return_value=final)):
            self.client.post(f'/api/conversations/{other}/message', json={'content': 'Challenge', 'challenge_of': 1})
            self.assertIn('Test completion before rollout.', objections.call_args.args[0])
        self.assertEqual(self.client.post(url).status_code, 404)

    def test_bounds_concurrency_and_blind_reviews(self):
        self.seed()
        records = [self.create(title=str(i)).json() for i in range(7)]
        for record in records[:6]:
            self.assertEqual(self.client.post(f"/api/conversations/{self.id}/memories/{record['id']}").status_code, 200)
        url = f"/api/conversations/{self.id}/memories/{records[-1]['id']}"
        self.assertEqual(self.client.post(url).status_code, 422)
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.create().status_code, 409)
            self.assertEqual(self.client.post(url).status_code, 409)
            self.assertEqual(self.client.delete(url).status_code, 409)
        finally:
            main.active_runs.discard(self.id)
        experiment = self.client.post(f'/api/conversations/{self.id}/experiments', json={'source_index': 1, 'plan': 'Pilot', 'criterion': '12 of 20'}).json()
        self.client.patch(f"/api/conversations/{self.id}/experiments/{experiment['id']}", json={'outcome': '5 of 20'})
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[{'model': 'analyst', 'response': 'Missed'}])) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))), patch.object(main, 'synthesize_evidence', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Pause'})):
            self.client.post(f'/api/conversations/{self.id}/message', json={'content': 'Review', 'experiment_id': experiment['id']})
            self.assertNotIn('COUNCIL MEMORY', first.call_args.args[0])
        self.assertEqual(storage.get_conversation(self.id)['messages'][-1]['metadata']['memories'], [])
        self.assertEqual(memory.list_memories()[0]['provenance']['answer'], 'Run a pilot.')

    def test_comparison_and_removed_lessons_do_not_leak_as_current_context(self):
        self.seed()
        record = self.create().json()
        self.client.post(f"/api/conversations/{self.id}/memories/{record['id']}")
        brief = {'options': ['Launch', 'Pilot'], 'criteria': [{'name': 'Safety', 'weight': 7}, {'name': 'Speed', 'weight': 3}]}
        answers = [{'model': 'analyst', 'response': 'Prefer pilot'}]
        final = {'model': 'moderator', 'response': 'Use a pilot'}
        with patch.object(main, 'validate_configuration'), patch.object(main, 'collect_assessments', new=AsyncMock(return_value=answers)) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))) as review, patch.object(main, 'synthesize_decision', new=AsyncMock(return_value=final)) as synthesis:
            response = self.client.post(f'/api/conversations/{self.id}/message', json={'content': 'Compare these options', 'decision': brief})
            self.assertEqual(response.status_code, 200, response.text)
            for stage in (first, review, synthesis):
                self.assertIn('COUNCIL MEMORY', stage.call_args.args[0])
        self.client.delete(f"/api/conversations/{self.id}/memories/{record['id']}")
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=answers)) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))), patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value=final)):
            self.client.post(f'/api/conversations/{self.id}/message', json={'content': 'Reconsider this decision'})
            self.assertNotIn('Test completion before rollout.', first.call_args.args[0])
            self.assertIn('historical context, not currently endorsed lessons', first.call_args.args[0])
        self.assertEqual(storage.get_conversation(self.id)['messages'][-1]['metadata']['memories'], [])
        self.client.delete(f'/api/conversations/{self.id}')
        self.assertEqual(memory.get_memory(record['id'])['provenance']['answer'], 'Run a pilot.')
