"""Exercise real API/storage/orchestration; replace only local inference."""
import asyncio
import json
import tempfile
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from backend import main, storage, council, reality_check


class RealityCheckAPI(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for target, attr, value in [(storage, 'DATA_DIR', folder.name),
                                     (main, 'validate_experts', AsyncMock(return_value=['qwen3.6:35b-a3b']))]:
            p = patch.object(target, attr, value)
            p.start()
            self.addCleanup(p.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']
        storage.add_user_message(self.id, 'Should we roll out onboarding?')
        storage.add_assistant_message(self.id, [], [], {'model': 'moderator', 'response': 'Roll out if the pilot succeeds.'})
        self.base = f'/api/conversations/{self.id}'
        self.plan = {'source_index': 1, 'plan': 'Pilot with 20 customers for a week', 'criterion': 'At least 12 of 20 complete without help; no critical errors.'}

    def create(self):
        response = self.client.post(self.base + '/experiments', json=self.plan)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def run_review(self, experiment, fail=None, partial=False):
        calls = []
        async def query(model, messages, **kwargs):
            prompt = messages[-1]['content']
            calls.append((model, prompt, kwargs))
            if fail == 'all' or (partial and model == 'skeptic'):
                return None
            if 'moderate an evidence-driven' in prompt:
                if fail == 'moderator':
                    return None
                return {'content': json.dumps({'verdict': 'not_met', 'result': '5 of 20 is below the saved threshold of 12.', 'recommendation': 'Pause rollout.', 'changes': 'Observed failure changes the recommendation.', 'uncertainty': 'Small, nonrandom sample.', 'next_action': 'Repair onboarding and test with 20 new customers.', 'pass_condition': 'At least 12 of 20 complete without help; no critical errors.'})}
            if 'FINAL RANKING:' in prompt:
                return {'content': 'Response A follows the saved criterion. FINAL RANKING:\n1. Response A'}
            return {'content': f'{model}: 5 of 20 is below 12. Stop and investigate. Causation remains uncertain.'}
        async def parallel(models, messages, **kwargs):
            return await self.parallel(query, models, messages, **kwargs)
        with patch.object(council, 'query_model', side_effect=query), patch.object(council, 'query_models_parallel', side_effect=parallel), patch.object(reality_check, 'query_model', side_effect=query):
            response = self.client.post(self.base + '/message/stream', json={
                'content': 'Deliberate', 'experiment_id': experiment['id'], 'models': ['analyst', 'skeptic'], 'chairman': 'moderator',
                'expert_settings': {'analyst': {'temperature': 0.7}}})
        return response, calls

    @staticmethod
    async def parallel(query, models, messages, **kwargs):
        return {model: await query(model, messages, **kwargs) for model in models}

    def test_full_protocol_and_immutable_snapshot_and_context(self):
        experiment = self.create()
        self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': '5 of 20 completed; no critical errors.'})
        storage.add_user_message(self.id, 'UNRELATED FUTURE QUESTION')
        storage.add_assistant_message(self.id, [], [], {'model': 'moderator', 'response': 'UNRELATED FUTURE ANSWER'})
        response, calls = self.run_review(experiment)
        self.assertIn('"type": "complete"', response.text)
        self.assertEqual(len(calls), 5)
        for _, prompt, _ in calls:
            self.assertIn(self.plan['criterion'], prompt)
            self.assertIn('5 of 20', prompt)
            self.assertNotIn('UNRELATED FUTURE', prompt)
        for _, prompt, _ in calls[:2]:
            self.assertNotIn('Roll out if', prompt)
            self.assertIn('withheld', prompt)
        self.assertIn('Roll out if', calls[-1][1])
        self.assertEqual(calls[0][2]['overrides']['analyst']['temperature'], 0.7)
        saved = self.client.get(self.base).json()
        review = saved['messages'][-1]
        self.assertEqual(review['metadata']['mode'], 'reality_check')
        self.assertEqual(review['metadata']['source_index'], 1)
        self.assertEqual(len(review['stage2']), 2)
        self.assertEqual(review['stage3']['decision']['verdict'], 'not_met')
        self.assertEqual(calls[-1][2]['response_format'], reality_check.DECISION_SCHEMA)
        self.assertEqual(saved['messages'][1]['stage3']['response'], 'Roll out if the pilot succeeds.')
        # New reports cannot rewrite what an earlier council actually saw.
        self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': '14 of 20 completed after a correction.'})
        current = self.client.get(self.base).json()
        self.assertIn('5 of 20', current['messages'][-1]['metadata']['experiment']['outcome'])
        self.assertIn('14 of 20', current['experiments'][0]['outcome'])
        self.assertIn('Pause rollout', str(main.build_history(current)))
        self.assertNotIn(self.id, main.active_runs)

    def test_save_offline_and_strict_validation(self):
        with patch.object(main, 'validate_experts', side_effect=ValueError('Ollama offline')):
            experiment = self.create()
            response = self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': 'Not enough measurements yet.'})
            self.assertEqual(response.status_code, 200)
            response, _ = self.run_review(experiment)
            self.assertEqual(response.status_code, 503)
        self.assertEqual(len(self.client.get(self.base).json()['messages']), 2)
        for bad in [{'source_index': 0}, {'source_index': 99}, {'source_index': True}, {'plan': ' '}, {'criterion': ' '}, {'plan': 'x' * 4001}]:
            self.assertEqual(self.client.post(self.base + '/experiments', json={**self.plan, **bad}).status_code, 422)
        self.assertEqual(self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': '  '}).status_code, 422)
        self.assertEqual(self.client.patch(self.base + '/experiments/missing', json={'outcome': 'Data'}).status_code, 404)
        # Plan and criterion cannot be rewritten through the outcome endpoint.
        self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': 'Data', 'criterion': 'Always success'})
        self.assertEqual(self.client.get(self.base).json()['experiments'][0]['criterion'], self.plan['criterion'])

    def test_no_outcome_wrong_conversation_conflicting_modes_and_busy(self):
        experiment = self.create()
        payload = {'content': 'Review', 'experiment_id': experiment['id']}
        self.assertEqual(self.client.post(self.base + '/message', json=payload).status_code, 422)
        self.assertEqual(self.client.post(self.base + '/message', json={**payload, 'challenge_of': 1}).status_code, 422)
        other = self.client.post('/api/conversations', json={}).json()['id']
        self.assertEqual(self.client.post(f'/api/conversations/{other}/message', json=payload).status_code, 404)
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.client.post(self.base + '/experiments', json=self.plan).status_code, 409)
            self.assertEqual(self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': 'Data'}).status_code, 409)
        finally:
            main.active_runs.discard(self.id)

    def test_failures_preserve_evidence_and_allow_retry(self):
        experiment = self.create()
        self.client.patch(self.base + '/experiments/' + experiment['id'], json={'outcome': '5 of 20 completed.'})
        for failure in ['moderator', 'all']:
            response, _ = self.run_review(experiment, fail=failure)
            self.assertIn('"type": "error"', response.text)
            saved = self.client.get(self.base).json()
            self.assertTrue(saved['messages'][-1]['metadata']['error'])
            self.assertEqual(saved['experiments'][0]['outcome'], '5 of 20 completed.')
            self.assertNotIn(self.id, main.active_runs)
        response, _ = self.run_review(experiment, partial=True)
        self.assertIn('"type": "complete"', response.text)
        saved = self.client.get(self.base).json()['messages'][-1]
        self.assertEqual(saved['metadata']['failed_models'], ['skeptic'])
        self.assertEqual(saved['metadata']['failed_reviewers'], ['skeptic'])


class RealityCancellation(unittest.IsolatedAsyncioTestCase):
    async def test_cancellation_keeps_test_snapshot_and_completed_assessment(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(storage, 'DATA_DIR', folder):
            conversation = storage.create_conversation(str(uuid.uuid4()))
            storage.add_user_message(conversation['id'], 'Question')
            storage.add_assistant_message(conversation['id'], [], [], {'model': 'moderator', 'response': 'Original'})
            conversation = storage.get_conversation(conversation['id'])
            experiment = {'id': 'test', 'source_index': 1, 'plan': 'Test', 'criterion': '10 successes', 'outcome': '2 successes', 'created_at': 'now', 'updated_at': 'now'}
            conversation['experiments'] = [experiment]
            storage.save_conversation(conversation)
            async def assess(*args, on_result, **kwargs):
                on_result('analyst', {'content': 'Criterion failed'})
                await asyncio.sleep(100)
            with patch.object(main, 'stage1_collect_responses', side_effect=assess):
                request = main.SendMessageRequest(content='Review', experiment_id='test')
                main.active_runs.add(conversation['id'])
                generator = main.deliberate(conversation['id'], request, conversation, ['analyst'], 'moderator')
                await anext(generator)
                await anext(generator)
                with self.assertRaises(asyncio.CancelledError):
                    await generator.athrow(asyncio.CancelledError())
            saved = storage.get_conversation(conversation['id'])
            self.assertTrue(saved['messages'][-1]['metadata']['interrupted'])
            self.assertEqual(saved['messages'][-1]['stage1'][0]['response'], 'Criterion failed')
            self.assertEqual(saved['messages'][-1]['metadata']['experiment'], experiment)
            self.assertNotIn(conversation['id'], main.active_runs)

class PeerReviewCancellation(unittest.IsolatedAsyncioTestCase):
    async def test_completed_peer_review_survives_second_review_cancellation(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(storage, 'DATA_DIR', folder):
            conversation = storage.create_conversation(str(uuid.uuid4()))
            storage.add_user_message(conversation['id'], 'Question')
            storage.add_assistant_message(conversation['id'], [], [], {'model': 'moderator', 'response': 'Original'})
            conversation = storage.get_conversation(conversation['id'])
            conversation['experiments'] = [{'id': 'test', 'source_index': 1, 'plan': 'Test', 'criterion': '10 successes', 'outcome': '2 successes', 'created_at': 'now', 'updated_at': 'now'}]
            storage.save_conversation(conversation)
            completed = asyncio.Event()
            async def query(model, messages, **kwargs):
                if 'FINAL RANKING:' not in messages[-1]['content']:
                    return {'content': 'Assessment'}
                if model == 'analyst':
                    completed.set()
                    return {'content': 'FINAL RANKING:\n1. Response A'}
                await asyncio.sleep(100)
            with patch.object(council, 'query_model', side_effect=query):
                request = main.SendMessageRequest(content='Review', experiment_id='test')
                main.active_runs.add(conversation['id'])
                async def consume():
                    async for _ in main.deliberate(conversation['id'], request, conversation, ['analyst', 'skeptic'], 'moderator'):
                        pass
                task = asyncio.create_task(consume())
                await asyncio.wait_for(completed.wait(), timeout=2)
                await asyncio.sleep(0)
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await task
            saved = storage.get_conversation(conversation['id'])['messages'][-1]
            self.assertEqual(len(saved['stage1']), 2)
            self.assertEqual(len(saved['stage2']), 1)
            self.assertEqual(saved['stage2'][0]['model'], 'analyst')
            self.assertTrue(saved['metadata']['interrupted'])
            self.assertNotIn(conversation['id'], main.active_runs)

class StructuredDecisionTests(unittest.IsolatedAsyncioTestCase):
    async def test_malformed_or_incomplete_model_output_is_not_a_completed_review(self):
        for content in ['not JSON', 'null', '{}', '{"verdict": "guaranteed"}', json.dumps({field: '' for field in reality_check.DECISION_SCHEMA['required']})]:
            with self.subTest(content=content), patch.object(reality_check, 'query_model', new=AsyncMock(return_value={'content': content})):
                with self.assertRaisesRegex(RuntimeError, 'incomplete decision update'):
                    await reality_check.synthesize_evidence('Question', [], [], 'moderator', {})

    async def test_model_serialized_checklist_renders_as_readable_conditions(self):
        decision = {
            'verdict': 'not_met', 'result': json.dumps({'12 of 20 complete': 'Not met: 5 of 20', 'Zero errors': 'Met'}),
            'recommendation': 'Repair onboarding.', 'changes': 'Observed failure.',
            'uncertainty': 'Small sample.', 'next_action': 'Pilot the repair with 20 customers.',
            'pass_condition': '12 complete with no critical errors.',
        }
        with patch.object(reality_check, 'query_model', new=AsyncMock(return_value={'content': json.dumps(decision)})):
            result = await reality_check.synthesize_evidence('Question', [], [], 'moderator', {})
        self.assertIn('- 12 of 20 complete: Not met: 5 of 20', result['response'])
        self.assertNotIn('{"12 of 20', result['response'])
        self.assertEqual(result['decision'], decision)
