"""Interviews must elicit missing facts, preserve unknowns and never reuse stale context."""
import json
import unittest
from unittest.mock import AsyncMock, patch
import test_api
from backend import main, storage, interview


class InterviewTests(unittest.TestCase):
    setUp = test_api.CouncilAPITests.setUp

    def start(self, results=None, **changes):
        if results is None:
            results = [{'id': 'analyst', 'model': 'analyst', 'question': 'How many weeks of runway?', 'why': 'Short runway favors a pilot.'},
                       {'id': 'skeptic', 'model': 'skeptic', 'question': 'Is demand observed?', 'why': 'Unobserved demand needs a test.'}]
        with patch.object(main, 'validate_configuration'), patch.object(main, 'collect_questions', new=AsyncMock(return_value=results)):
            response = self.client.post(f'/api/conversations/{self.id}/interview', json={'content': 'Launch?', 'models': ['analyst', 'skeptic'], **changes})
        return response

    def save(self, record, answers):
        return self.client.patch(f"/api/conversations/{self.id}/interview/{record['id']}", json={'answers': answers})

    def deliberate(self, record, **changes):
        return self.client.post(f'/api/conversations/{self.id}/message/stream', json={'content': 'Launch?', 'interview_id': record['id'], **changes})

    def test_complete_lifecycle_all_stages_history_and_immutable_snapshot(self):
        record = self.start().json()
        self.assertEqual(len(storage.get_conversation(self.id)['messages']), 0)
        with patch.object(main, 'validate_configuration'):
            self.assertEqual(self.deliberate(record).status_code, 422)
        self.assertEqual(self.save(record, {'analyst': '  Six weeks  ', 'skeptic': None}).status_code, 200)
        record = storage.get_conversation(self.id)['interview']
        self.assertEqual(record['questions'][0]['answer'], 'Six weeks')
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[{'model': 'analyst', 'response': 'Pilot'}])) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))) as review, patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Conditional pilot'})) as synthesis:
            response = self.deliberate(record)
            self.assertIn('"type": "complete"', response.text)
            for call in (first, review, synthesis):
                self.assertIn('COUNCIL INTERVIEW RECORD', call.call_args.args[0])
                self.assertIn('Six weeks', call.call_args.args[0])
                self.assertIn('"user_answer": null', call.call_args.args[0])
        saved = storage.get_conversation(self.id)
        snap = saved['messages'][-1]['metadata']['interview']
        self.assertNotIn('basis', snap)
        self.assertEqual(snap['questions'], record['questions'])
        self.assertIn('Six weeks', main.build_history(saved)[0]['content'])
        self.assertEqual(self.save(record, {'analyst': 'Changed', 'skeptic': None}).status_code, 409)
        self.start()
        self.assertEqual(storage.get_conversation(self.id)['messages'][-1]['metadata']['interview'], snap)

    def test_stale_context_invalid_answers_modes_and_locks(self):
        record = self.start().json()
        for answers in ({}, {'analyst': 'ok'}, {'analyst': ' ', 'skeptic': None}, {'analyst': 'x'*4001, 'skeptic': None}, {'analyst': '\x00', 'skeptic': None}, {'analyst': 'ok', 'skeptic': None, 'unknown': 'x'}):
            self.assertEqual(self.save(record, answers).status_code, 422)
        self.assertEqual(self.save(record, {'analyst': 'six', 'skeptic': None}).status_code, 200)
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.save(record, {'analyst': 'six', 'skeptic': None}).status_code, 409)
            self.assertEqual(self.start().status_code, 409)
        finally:
            main.active_runs.discard(self.id)
        with patch.object(main, 'validate_configuration'):
            for changes in ({'content': 'Changed'}, {'challenge_of': 0}, {'path_ids': [self.id, self.id]}):
                self.assertEqual(self.deliberate(record, **changes).status_code, 422)
            # Inventory validation yields to concurrent evidence editing. Recheck afterwards.
            async def mutate(*args):
                saved = storage.get_conversation(self.id)
                saved['sources'] = [{'id': 'S1', 'title': 'New', 'text': 'Changed'}]
                storage.save_conversation(saved)
            with patch.object(main, 'validate_experts', new=AsyncMock(side_effect=mutate)):
                self.assertEqual(self.deliberate(record).status_code, 409)
        self.assertEqual(len(storage.get_conversation(self.id)['messages']), 0)
        self.assertEqual(self.save(record, {'analyst': None, 'skeptic': None}).status_code, 409)

    def test_partial_no_questions_failure_and_replacement(self):
        none = [{'id': 'analyst', 'model': 'analyst', 'question': None, 'why': 'Enough constraints provided.'}]
        record = self.start(none).json()
        self.assertEqual(record['questions'], [])
        self.assertEqual(record['failed_models'], ['skeptic'])
        self.assertEqual(self.save(record, {}).status_code, 200)
        failed = self.start([])
        self.assertEqual(failed.status_code, 502)
        self.assertEqual(storage.get_conversation(self.id)['interview']['id'], record['id'])
        self.assertNotIn(self.id, main.active_runs)
        self.start()
        self.assertEqual(self.save(record, {}).status_code, 409)

    def test_failed_deliberation_can_retry_without_losing_answers(self):
        record = self.start().json()
        self.save(record, {'analyst': 'six weeks', 'skeptic': None})
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[])):
            failed = self.deliberate(record)
        self.assertIn('All local experts failed', failed.text)
        self.assertEqual(self.save(record, {'analyst': 'six weeks', 'skeptic': None}).status_code, 200)
        with patch.object(main, 'validate_configuration'), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=[{'model': 'analyst', 'response': 'Pilot'}])) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))), patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Pilot'})):
            response = self.deliberate(record)
        self.assertIn('"type": "complete"', response.text)
        self.assertEqual(first.call_args.kwargs['history'], [])
        self.assertEqual(len(storage.get_conversation(self.id)['messages']), 4)
        self.assertEqual(self.save(record, {'analyst': None, 'skeptic': None}).status_code, 409)

    def test_decision_brief_and_evidence_are_sent_to_interview(self):
        decision = {'options': ['Pilot', 'Build'], 'criteria': [{'name': 'Cost', 'weight': 8}, {'name': 'Speed', 'weight': 4}]}
        saved = storage.get_conversation(self.id)
        saved['sources'] = [{'id': 'S1', 'title': 'Runway', 'text': 'Cash for six weeks'}]
        storage.save_conversation(saved)
        with patch.object(main, 'validate_configuration'), patch.object(main, 'collect_questions', new=AsyncMock(return_value=[{'id': 'analyst', 'model': 'analyst', 'question': None, 'why': 'Enough facts'}])) as collect:
            response = self.client.post(f'/api/conversations/{self.id}/interview', json={'content': 'Launch?', 'decision': decision})
        self.assertEqual(response.status_code, 201)
        self.assertIn('Cash for six weeks', collect.call_args.args[0])
        self.assertIn('Option o1: Pilot', collect.call_args.args[0])
        self.assertEqual(response.json()['decision'], decision)


class QuestionProtocolTests(unittest.IsolatedAsyncioTestCase):
    async def test_independent_selected_experts_schema_failure_and_abstention(self):
        async def query(model, messages, **kwargs):
            if model == 'analyst':
                return {'content': json.dumps({'question': 'What is the deadline?', 'why': 'It determines viable scope.'})}
            if model == 'skeptic':
                return {'content': json.dumps({'question': None, 'why': 'All material facts supplied.'})}
            return {'content': '{"question": "truncated"'}
        with patch.object(interview, 'query_model', new=AsyncMock(side_effect=query)) as calls:
            results = await interview.collect_questions('Launch?', ['analyst', 'skeptic', 'builder'], [], {})
        self.assertEqual(len(results), 2)
        self.assertIsNone(results[1]['question'])
        for call in calls.call_args_list:
            self.assertEqual(len(call.args[1]), 1)
            self.assertIn('Do not answer', call.args[1][0]['content'])
            self.assertEqual(call.kwargs['response_format'], interview.SCHEMA)
