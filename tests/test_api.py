import json
import tempfile
import unittest
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient
from backend import main, storage, council


class CouncilAPITests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        data_patch = patch.object(storage, 'DATA_DIR', folder.name)
        data_patch.start()
        self.addCleanup(data_patch.stop)
        for name in ('validate_experts', 'list_local_models'):
            target = patch.object(main, name, new=AsyncMock(return_value=['qwen3.6:35b-a3b']))
            target.start()
            self.addCleanup(target.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']

    def test_missing_configuration_prevents_storage_and_calls(self):
        with patch.object(main, 'validate_configuration', side_effect=ValueError('Start local Ollama')):
            for suffix in ['message', 'message/stream']:
                response = self.client.post(f'/api/conversations/{self.id}/{suffix}', json={'content': 'hello'})
                self.assertEqual(response.status_code, 503)
        self.assertEqual(storage.get_conversation(self.id)['messages'], [])

    def test_stream_and_reload_preserve_rankings(self):
        stage1 = [{'model': 'analyst', 'response': 'answer'}]
        stage2 = [{'model': 'skeptic', 'ranking': 'FINAL RANKING:\n1. Response A'}]
        labels = {'Response A': 'analyst'}
        with patch.object(main, 'validate_configuration'), patch.object(main, 'generate_conversation_title', new=AsyncMock(return_value='Test title')), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=stage1)), patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=(stage2, labels))), patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'analyst', 'response': 'final'})):
            response = self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'question'})
        events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
        self.assertEqual(events[-1]['type'], 'complete')
        saved = self.client.get(f'/api/conversations/{self.id}').json()
        self.assertEqual(saved['title'], 'Test title')
        self.assertEqual(saved['messages'][-1]['metadata']['label_to_model'], labels)
        self.assertEqual(saved['messages'][-1]['stage3']['response'], 'final')

    def test_failed_stage1_does_not_call_review_or_chairman(self):
        with patch.object(main, 'validate_configuration'), patch.object(main, 'generate_conversation_title', new=AsyncMock(return_value='Test')), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[])), patch.object(main, 'stage2_collect_rankings', new=AsyncMock()) as review:
            response = self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'question'})
        self.assertIn('All local experts failed', response.text)
        review.assert_not_awaited()

    def test_blank_prompt_rejected(self):
        response = self.client.post(f'/api/conversations/{self.id}/message', json={'content': '   '})
        self.assertEqual(response.status_code, 422)


class CouncilTests(unittest.IsolatedAsyncioTestCase):
    async def test_failed_member_does_not_hide_successful_answers(self):
        with patch.object(council, 'query_models_parallel', new=AsyncMock(return_value={'analyst': None, 'skeptic': {'content': 'answer'}})):
            self.assertEqual(await council.stage1_collect_responses('question'), [{'model': 'skeptic', 'response': 'answer', 'expert': None, 'usage': None}])


class ResearchWorkflowTests(unittest.TestCase):
    setUp = CouncilAPITests.setUp

    def test_config_never_returns_secrets(self):
        response = self.client.get('/api/config')
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertNotIn('api_key', response.text)
        self.assertIn('models', payload)
        self.assertTrue(payload['ollama']['local_only'])
        self.assertEqual(payload['local_models'], ['qwen3.6:35b-a3b'])

    def test_followup_sends_history_and_selected_models(self):
        storage.add_user_message(self.id, 'Original question')
        storage.add_assistant_message(self.id, [], [], {'model': 'analyst', 'response': 'Prior synthesis'})
        answers = [{'model': 'analyst', 'response': 'Follow-up answer'}]
        reviews = [{'model': 'analyst', 'ranking': 'FINAL RANKING:\n1. Response A'}]
        async def collect(_question, **kwargs):
            kwargs['on_result']('analyst', {'content': 'Follow-up answer'})
            return answers
        with patch.object(main, 'validate_configuration'), patch.object(main, 'resolve_model'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(side_effect=collect)) as stage1, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=(reviews, {'Response A': 'analyst'}))) as stage2, patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Final'})) as stage3:
            response = self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'Expand on that', 'models': ['analyst'], 'chairman': 'moderator'})
        self.assertIn('model_complete', response.text)
        self.assertEqual(stage1.call_args.kwargs['models'], ['analyst'])
        self.assertEqual(stage1.call_args.kwargs['history'], [{'role': 'user', 'content': 'Original question'}, {'role': 'assistant', 'content': 'Prior synthesis'}])
        self.assertIn('Prior synthesis', stage2.call_args.args[0])
        self.assertEqual(stage3.call_args.kwargs['chairman'], 'moderator')
        self.assertNotIn(self.id, main.active_runs)

    def test_rename_delete_and_path_validation(self):
        response = self.client.patch(f'/api/conversations/{self.id}', json={'title': 'A new title'})
        self.assertEqual(response.json()['title'], 'A new title')
        self.assertEqual(self.client.get('/api/conversations/not-a-uuid').status_code, 404)
        self.assertEqual(self.client.delete(f'/api/conversations/{self.id}').status_code, 200)
        self.assertEqual(self.client.get(f'/api/conversations/{self.id}').status_code, 404)

    def test_concurrent_run_is_rejected_and_cannot_be_deleted(self):
        main.active_runs.add(self.id)
        try:
            with patch.object(main, 'validate_configuration'), patch.object(main, 'resolve_model'):
                response = self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'Another question'})
            self.assertEqual(response.status_code, 409)
            self.assertEqual(self.client.delete(f'/api/conversations/{self.id}').status_code, 409)
        finally:
            main.active_runs.discard(self.id)

    def test_cloud_model_settings_are_rejected_before_storage(self):
        response = self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'Question', 'expert_settings': {'analyst': {'model': 'glm:cloud'}}})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(storage.get_conversation(self.id)['messages'], [])

    def test_duplicate_members_rejected(self):
        with patch.object(main, 'validate_configuration'):
            response = self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'Question', 'models': ['analyst', 'analyst']})
        self.assertEqual(response.status_code, 503)


class CancellationTests(unittest.IsolatedAsyncioTestCase):
    async def test_cancel_saves_interrupted_run_and_releases_lock(self):
        import asyncio
        with tempfile.TemporaryDirectory() as folder, patch.object(storage, 'DATA_DIR', folder):
            import uuid
            conversation = storage.create_conversation(str(uuid.uuid4()))
            main.active_runs.add(conversation['id'])
            with patch.object(main, 'generate_conversation_title', new=AsyncMock(return_value='Title')):
                generator = main.deliberate(conversation['id'], main.SendMessageRequest(content='Question'), conversation, ['analyst'], 'analyst')
                self.assertEqual((await anext(generator))['type'], 'stage1_start')
                with self.assertRaises(asyncio.CancelledError):
                    await generator.athrow(asyncio.CancelledError())
            self.assertNotIn(conversation['id'], main.active_runs)
            self.assertTrue(storage.get_conversation(conversation['id'])['messages'][-1]['metadata']['interrupted'])

    def test_rankings_ignore_prose_and_duplicate_votes(self):
        self.assertEqual(council.parse_ranking_from_text('Response A is good. Response B is better.'), [])
        rankings = council.calculate_aggregate_rankings([{'ranking': 'FINAL RANKING:\n1. Response A\n2. Response A\n3. Response B'}], {'Response A': 'analyst', 'Response B': 'moderator'})
        self.assertEqual(rankings[0]['rankings_count'], 1)
        self.assertEqual(rankings[1]['average_rank'], 2)
