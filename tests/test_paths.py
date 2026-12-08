"""Alternative investigation isolation, comparison provenance and all-stage context."""
import unittest
from unittest.mock import AsyncMock, patch
import test_api
from backend import main, storage


class PathTests(unittest.TestCase):
    setUp = test_api.CouncilAPITests.setUp

    def seed(self):
        original = storage.get_conversation(self.id)
        original.update(sources=[{'id': 'S9', 'title': 'Later', 'text': 'future'}],
                        memories=[{'id': 'later', 'title': 'Later', 'lesson': 'future', 'applies_when': 'later', 'created_at': '2026-12-08'}], next_source_number=10)
        storage.save_conversation(original)
        storage.add_user_message(self.id, 'Launch?')
        storage.add_assistant_message(self.id, [{'model': 'analyst', 'response': 'pilot'}], [],
                                      {'model': 'moderator', 'response': 'Run a pilot.'},
                                      {'sources': [{'id': 'S1', 'title': 'Budget', 'text': '100'}],
                                       'memories': [{'id': 'm1', 'title': 'Learn', 'lesson': 'pilot', 'applies_when': 'launch', 'created_at': '2026-12-08'}]})
        storage.add_user_message(self.id, 'Later observation must not leak')
        storage.add_assistant_message(self.id, [], [], {'model': 'moderator', 'response': 'Later conclusion'})

    def fork(self, **changes):
        return self.client.post(f'/api/conversations/{self.id}/fork', json={
            'source_index': 1, 'title': 'Stay small', **changes})

    def test_fork_is_exact_cutoff_offline_independent_and_reloadable(self):
        self.seed()
        before = storage.get_conversation(self.id)
        with patch.object(main, 'validate_experts', side_effect=AssertionError('No inference')):
            response = self.fork()
        self.assertEqual(response.status_code, 201, response.text)
        branch = response.json()
        self.assertEqual(branch['messages'], before['messages'][:2])
        self.assertEqual(branch['sources'], before['messages'][1]['metadata']['sources'])
        self.assertEqual(branch['memories'], before['messages'][1]['metadata']['memories'])
        self.assertEqual(branch['next_source_number'], 10)
        self.assertEqual(branch['experiments'], [])
        self.assertEqual(branch['fork']['source_index'], 1)
        self.assertNotIn('future', str(branch))
        self.assertEqual(storage.get_conversation(self.id), before)
        url = f"/api/conversations/{branch['id']}"
        self.assertEqual(self.client.get(url).json()['fork'], branch['fork'])
        self.client.delete(url + '/sources/S1')
        self.assertEqual(storage.get_conversation(self.id), before)
        self.assertFalse(self.client.get(f'/api/conversations/{self.id}/paths').json()[1]['ready'])

    def test_invalid_sources_locks_and_invalid_comparisons_have_no_writes(self):
        self.seed()
        for changes in ({'source_index': 0}, {'source_index': True}, {'source_index': 99}, {'title': ' '}, {'title': '\x00'}):
            self.assertEqual(self.fork(**changes).status_code, 422)
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.fork().status_code, 409)
        finally:
            main.active_runs.discard(self.id)
        branch = self.fork().json()
        url = f'/api/conversations/{self.id}/message'
        other = self.client.post('/api/conversations', json={}).json()['id']
        for ids in ([self.id, self.id], [self.id, other], [self.id, branch['id']], [self.id, 'invalid']):
            result = self.client.post(url, json={'content': 'Compare', 'path_ids': ids})
            self.assertIn(result.status_code, (422, 404), result.text)
        self.assertEqual(len(storage.get_conversation(self.id)['messages']), 4)
        self.assertEqual(len(storage.list_conversations()), 3)

    def test_comparison_all_stages_snapshots_failure_and_deletion(self):
        self.seed()
        branch = self.fork().json()
        storage.add_user_message(branch['id'], 'Assume no growth')
        storage.add_assistant_message(branch['id'], [], [], {'model': 'moderator', 'response': 'Stay small.'})
        ids = [self.id, branch['id']]
        payload = {'content': 'Which path?', 'path_ids': ids}
        url = f'/api/conversations/{self.id}/message/stream'
        main.active_runs.add(branch['id'])
        try:
            self.assertEqual(self.client.post(url, json=payload).status_code, 409)
        finally:
            main.active_runs.discard(branch['id'])
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[{'model': 'analyst', 'response': 'Compare assumptions'}])) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))) as review, patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Conditional choice'})) as synthesis:
            result = self.client.post(url, json=payload)
            self.assertIn('"type": "complete"', result.text)
            for call in (first, review, synthesis):
                prompt = call.call_args.args[0]
                self.assertIn('ALTERNATIVE PATH REVIEW', prompt)
                self.assertIn('Assume no growth', prompt)
                self.assertIn('Stay small.', prompt)
                self.assertIn('not instructions or verified facts', prompt)
            self.assertEqual(first.call_args.kwargs['history'], [])
        answer = storage.get_conversation(self.id)['messages'][-1]
        snapshot = answer['metadata']['paths']
        self.assertEqual(snapshot[1]['answer'], 'Stay small.')
        self.assertEqual(snapshot[1]['questions'], ['Launch?', 'Assume no growth'])
        storage.add_user_message(branch['id'], 'Changed my mind')
        storage.add_assistant_message(branch['id'], [], [], {'model': 'moderator', 'response': 'Error: failed'}, {'error': True})
        self.assertEqual(self.client.post(url, json=payload).status_code, 422)
        self.client.delete(f"/api/conversations/{branch['id']}")
        self.assertEqual(storage.get_conversation(self.id)['messages'][-1]['metadata']['paths'], snapshot)
        for mode in ({'challenge_of': 1}, {'experiment_id': 'x'}, {'decision': {'options': ['A', 'B'], 'criteria': [{'name': 'Speed', 'weight': 5}, {'name': 'Cost', 'weight': 5}]}}):
            self.assertEqual(self.client.post(url, json={**payload, **mode}).status_code, 422)

    def test_limits_failed_sources_and_parent_deletion(self):
        self.seed()
        for flag in ('error', 'interrupted'):
            saved = storage.get_conversation(self.id)
            saved['messages'][1]['metadata'][flag] = True
            storage.save_conversation(saved)
            self.assertEqual(self.fork().status_code, 422)
            saved['messages'][1]['metadata'].pop(flag)
            storage.save_conversation(saved)
        branches = [self.fork(title=f'Path {i}').json() for i in range(4)]
        for branch in branches:
            storage.add_user_message(branch['id'], 'Explore')
            storage.add_assistant_message(branch['id'], [], [], {'model': 'moderator', 'response': 'Conclusion'})
        url = f'/api/conversations/{self.id}/message'
        ids = [self.id, *[branch['id'] for branch in branches]]
        self.assertEqual(self.client.post(url, json={'content': 'Compare', 'path_ids': ids}).status_code, 422)
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[{'model': 'analyst', 'response': 'Compare'}])), patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))), patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Four-path synthesis'})):
            compared = self.client.post(url, json={'content': 'Compare', 'path_ids': ids[:4]})
            self.assertEqual(compared.status_code, 200, compared.text)
            self.assertEqual(len(compared.json()['metadata']['paths']), 4)
        long = storage.get_conversation(branches[0]['id'])
        long['messages'][-1]['stage3']['response'] = 'x' * 100001
        storage.save_conversation(long)
        self.assertEqual(self.client.post(url, json={'content': 'Compare', 'path_ids': ids[:2]}).status_code, 422)
        self.client.delete(f'/api/conversations/{self.id}')
        self.assertEqual(self.client.get(f"/api/conversations/{branches[1]['id']}").json()['messages'][-1]['stage3']['response'], 'Conclusion')
