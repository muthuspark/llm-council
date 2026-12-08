import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch

from backend import main, storage, stress_test
import test_api


class StressTestAPI(unittest.TestCase):
    setUp = test_api.CouncilAPITests.setUp

    def seed(self):
        storage.add_user_message(self.id, 'Should we migrate the database?')
        storage.add_assistant_message(self.id, [], [], {'model': 'moderator', 'response': 'Migrate all records this weekend.'})

    def run_stress(self, **kwargs):
        return self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'No downtime is allowed.', 'models': ['analyst', 'skeptic'], 'challenge_of': 1, **kwargs})

    def test_invalid_sources_rejected_without_writing_or_inference(self):
        self.seed()
        before = storage.get_conversation(self.id)
        for target in [-1, 0, 999, True, '1', 1.2]:
            response = self.run_stress(challenge_of=target)
            self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(storage.get_conversation(self.id), before)
        for metadata in [{'error': True}, {'interrupted': True}]:
            conversation = storage.get_conversation(self.id)
            conversation['messages'][1]['metadata'] = metadata
            storage.save_conversation(conversation)
            self.assertEqual(self.run_stress().status_code, 422)

    def test_real_pipeline_uses_other_expert_objections_and_keeps_original(self):
        self.seed()
        # An unrelated later answer must not contaminate the targeted context.
        storage.add_user_message(self.id, 'Tell me about gardening')
        storage.add_assistant_message(self.id, [], [], {'model': 'moderator', 'response': 'Plant roses.'})
        calls = []
        async def generate(model, messages, **kwargs):
            prompt = messages[-1]['content']
            calls.append((model, messages))
            if 'single strongest reason' in prompt:
                content = f'{model}: weekend migration causes downtime'
            elif 'YOUR INITIAL OBJECTION' in prompt:
                self.assertIn('analyst: weekend migration causes downtime', prompt)
                self.assertIn('skeptic: weekend migration causes downtime', prompt)
                content = f'{model}: use dual writes and gradual cutover'
            else:
                self.assertIn('skeptic: use dual writes', prompt)
                content = '## Revised recommendation\nUse a gradual cutover.\n## What changed and why\nAvoid downtime.\n## Unresolved disagreements\nRollback risk.\n## Next test\nRehearse with zero dropped writes.'
            return {'content': content, 'expert': {'model': 'local', 'seed': 42}}
        with patch('backend.council.query_model', side_effect=generate), patch.object(stress_test, 'query_model', side_effect=generate):
            response = self.run_stress()
        self.assertEqual(response.status_code, 200)
        events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
        self.assertEqual(events[-1]['type'], 'complete')
        self.assertEqual(len(calls), 5)
        self.assertNotIn('gardening', str(calls))
        self.assertNotIn('Plant roses', str(calls))
        saved = storage.get_conversation(self.id)
        self.assertEqual(saved['messages'][1]['stage3']['response'], 'Migrate all records this weekend.')
        result = saved['messages'][-1]
        self.assertEqual(result['metadata']['challenge_of'], 1)
        self.assertEqual(result['metadata']['mode'], 'stress_test')
        self.assertEqual(len(result['stage2']), 2)
        self.assertNotIn('aggregate_rankings', result['metadata'])
        self.assertNotIn(self.id, main.active_runs)

    def test_partial_failure_and_no_replies_remain_inspectable(self):
        self.seed()
        async def generate(model, messages, **kwargs):
            if model == 'skeptic' or 'YOUR INITIAL OBJECTION' in messages[-1]['content']:
                return None
            return {'content': 'An objection or a revision'}
        with patch('backend.council.query_model', side_effect=generate), patch.object(stress_test, 'query_model', side_effect=generate):
            response = self.run_stress()
        self.assertIn('"type": "complete"', response.text)
        result = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(result['metadata']['failed_models'], ['skeptic'])
        self.assertEqual(result['metadata']['failed_reviewers'], ['analyst', 'skeptic'])
        self.assertEqual(result['stage2'], [])

    def test_moderator_failure_saves_exchange_and_unlocks_retry(self):
        self.seed()
        async def generate(model, messages, **kwargs):
            return None if model == 'moderator' else {'content': 'An objection or reply'}
        with patch('backend.council.query_model', side_effect=generate), patch.object(stress_test, 'query_model', side_effect=generate):
            response = self.run_stress(chairman='moderator')
        self.assertIn('could not revise', response.text)
        result = storage.get_conversation(self.id)['messages'][-1]
        self.assertTrue(result['metadata']['error'])
        self.assertEqual(len(result['stage2']), 2)
        self.assertNotIn(self.id, main.active_runs)


class StressTestPrompts(unittest.IsolatedAsyncioTestCase):
    async def test_single_expert_and_settings(self):
        settings = {'analyst': {'temperature': 0.7}}
        with patch.object(stress_test, 'query_model', new=AsyncMock(return_value={'content': 'reply'})) as query:
            result = await stress_test.collect_replies('constraint', 'source', [{'model': 'analyst', 'response': 'objection'}], ['analyst'], settings)
        self.assertEqual(result[0]['response'], 'reply')
        self.assertEqual(query.call_args.kwargs['overrides'], settings)
        self.assertIn('only expert', query.call_args.args[1][0]['content'])

class StressCancellation(unittest.IsolatedAsyncioTestCase):
    async def test_cancellation_preserves_completed_objection_and_reply(self):
        import tempfile
        import uuid
        for stop_round in ['objections', 'replies']:
            with self.subTest(round=stop_round), tempfile.TemporaryDirectory() as folder, patch.object(storage, 'DATA_DIR', folder):
                conversation = storage.create_conversation(str(uuid.uuid4()))
                storage.add_user_message(conversation['id'], 'Question')
                storage.add_assistant_message(conversation['id'], [], [], {'model': 'moderator', 'response': 'Original'})
                conversation = storage.get_conversation(conversation['id'])
                objection = {'model': 'analyst', 'response': 'Completed objection'}
                reply = {'model': 'analyst', 'response': 'Completed reply'}
                async def objections(*args, on_result, **kwargs):
                    on_result('analyst', {'content': objection['response']})
                    if stop_round == 'objections':
                        await asyncio.sleep(100)
                    return [objection]
                async def replies(*args, on_result, **kwargs):
                    on_result(reply)
                    await asyncio.sleep(100)
                with patch.object(main, 'collect_objections', side_effect=objections), patch.object(main, 'collect_replies', side_effect=replies):
                    request = main.SendMessageRequest(content='Challenge', challenge_of=1)
                    main.active_runs.add(conversation['id'])
                    generator = main.deliberate(conversation['id'], request, conversation, ['analyst', 'skeptic'], 'moderator')
                    # Drive the stream until the selected round is waiting on the second expert.
                    await anext(generator)
                    if stop_round == 'objections':
                        await anext(generator)  # completed first expert event
                        with self.assertRaises(asyncio.CancelledError):
                            await generator.athrow(asyncio.CancelledError())
                    else:
                        async def consume():
                            async for _ in generator:
                                pass
                        task = asyncio.create_task(consume())
                        await asyncio.sleep(0.25)
                        task.cancel()
                        with self.assertRaises(asyncio.CancelledError):
                            await task
                saved = storage.get_conversation(conversation['id'])['messages'][-1]
                self.assertTrue(saved['metadata']['interrupted'])
                self.assertEqual(saved['stage1'][0]['response'], 'Completed objection')
                if stop_round == 'replies':
                    self.assertEqual(saved['stage2'][0]['response'], 'Completed reply')
                self.assertNotIn(conversation['id'], main.active_runs)
