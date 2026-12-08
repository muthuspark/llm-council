"""Commitment provenance, append-only reviews, queue state, and concurrency guards."""
import copy
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main, storage


class CommitmentTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        p = patch.object(storage, 'DATA_DIR', directory.name)
        p.start(); self.addCleanup(p.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']
        self.path = f'/api/conversations/{self.id}/commitments'
        self.answer = {'role': 'assistant', 'stage3': {'response': 'Keep A, but test the cost.'},
                       'stage1': [{'model': 'skeptic', 'response': 'Cost is uncertain'}],
                       'metadata': {'sources': [{'id': 'S1', 'text': 'Reported fact'}]}}
        c = storage.get_conversation(self.id)
        c['messages'] = [{'role': 'user', 'content': 'Which approach?'}, self.answer]
        storage.save_conversation(c)
        self.payload = dict(source_index=1, choice=' A ', rationale='A reversible pilot', owner='Me',
                            action='Trial for one week', tripwire='More than two critical errors', review_on='2000-01-01')

    def create(self):
        response = self.client.post(self.path, json=self.payload)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_provenance_journal_queue_close_and_recommit(self):
        record = self.create()
        self.assertEqual(record['choice'], 'A')
        self.assertEqual(record['baseline']['answer'], self.answer)
        self.assertEqual(self.client.post(self.path, json=self.payload).status_code, 409)
        queue = self.client.get('/api/commitments').json()['items']
        self.assertEqual(queue[0]['state'], 'due')
        self.assertNotIn('baseline', queue[0])
        review_path = f"{self.path}/{record['id']}/reviews"
        review = dict(expected_revision=1, observations='Three critical errors', disposition='reconsider', review_on='2099-01-01')
        updated = self.client.post(review_path, json=review).json()
        self.assertEqual(updated['revision'], 2)
        self.assertEqual(self.client.get('/api/commitments').json()['items'][0]['state'], 'reconsider')
        self.assertEqual(self.client.post(review_path, json=review).status_code, 409)
        review.update(expected_revision=2, disposition='continue')
        response = self.client.post(review_path, json=review)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get('/api/commitments').json()['items'][0]['state'], 'upcoming')
        review.update(expected_revision=3, disposition='close', review_on=None)
        closed = self.client.post(review_path, json=review).json()
        self.assertEqual(closed['reviews'][:1], updated['reviews'])
        self.assertEqual(closed['baseline'], record['baseline'])
        self.assertEqual(self.client.get('/api/commitments').json()['items'][0]['state'], 'closed')
        self.assertEqual(self.client.post(review_path, json={**review, 'expected_revision': 4}).status_code, 409)
        self.create()
        saved = self.client.get(f'/api/conversations/{self.id}').json()
        self.assertEqual(saved['messages'][1], self.answer)
        self.assertEqual(len(saved['commitments']), 2)
        self.assertEqual(saved['commitments'][0], closed)
        # Mutable later evidence and judgments cannot rewrite the committed snapshot.
        c = storage.get_conversation(self.id); c['messages'][1]['stage3']['response'] = 'Later edit'
        storage.save_conversation(c)
        self.assertEqual(storage.get_conversation(self.id)['commitments'][0]['baseline']['answer'], self.answer)
        fork = self.client.post(f'/api/conversations/{self.id}/fork', json={'source_index': 1, 'title': 'Alternative'}).json()
        self.assertEqual(fork.get('commitments', []), [])

    def test_invalid_sources_text_dates_and_review_inputs_no_writes(self):
        for key, value in [('source_index', -1), ('source_index', True), ('source_index', 0), ('source_index', 99),
                           ('choice', ' '), ('owner', '\x00'), ('action', 'x'*2001), ('review_on', '2026-02-30'), ('review_on', 0), ('review_on', '0000000000'), ('review_on', '2026-01-01T00:00:00'), ('extra', 'ignored?')]:
            payload = {**self.payload, key: value}
            self.assertEqual(self.client.post(self.path, json=payload).status_code, 422, payload)
        self.assertNotIn('commitments', storage.get_conversation(self.id))
        for metadata in [{'error': 'failed'}, {'interrupted': True}]:
            c = storage.get_conversation(self.id); c['messages'][1]['metadata'] = metadata; storage.save_conversation(c)
            self.assertEqual(self.client.post(self.path, json=self.payload).status_code, 422)
        c['messages'][1] = copy.deepcopy(self.answer); storage.save_conversation(c)
        record = self.create()
        path = f"{self.path}/{record['id']}/reviews"
        for payload in [dict(expected_revision=1, observations=' ', disposition='close'),
                        dict(expected_revision=True, observations='Facts', disposition='close'),
                        dict(expected_revision=1, observations='Facts', disposition='continue'),
                        dict(expected_revision=1, observations='Facts', disposition='approve', review_on='2030-01-01'),
                        dict(expected_revision=1, observations='Facts', disposition='close', review_on='2030-01-01')]:
            self.assertEqual(self.client.post(path, json=payload).status_code, 422, payload)
        self.assertEqual(storage.get_conversation(self.id)['commitments'][0], record)
        self.assertEqual(self.client.post(f'{self.path}/missing/reviews', json=dict(expected_revision=1, observations='Facts', disposition='close')).status_code, 404)

    def test_active_runs_missing_conversations_and_queue_order(self):
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.client.post(self.path, json=self.payload).status_code, 409)
        finally: main.active_runs.discard(self.id)
        self.assertEqual(self.client.post('/api/conversations/not-valid/commitments', json=self.payload).status_code, 404)
        first = self.create()
        c = storage.get_conversation(self.id)
        second = copy.deepcopy(first); second.update(id='another', review_on='2099-01-01')
        c['commitments'].append(second); storage.save_conversation(c)
        queue = self.client.get('/api/commitments').json()['items']
        self.assertEqual([r['state'] for r in queue], ['due', 'upcoming'])
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.client.post(f"{self.path}/{first['id']}/reviews", json=dict(expected_revision=1, observations='Facts', disposition='close')).status_code, 409)
        finally: main.active_runs.discard(self.id)

    def test_outcome_lesson_snapshot_retry_conflict_and_reuse(self):
        from unittest.mock import AsyncMock
        from backend import memory
        record = self.create()
        path = f"{self.path}/{record['id']}/reviews"
        self.client.post(path, json=dict(expected_revision=1, observations='Three users needed help', disposition='reconsider', review_on='2099-01-01'))
        lesson_path = f"{self.path}/{record['id']}/lessons"
        payload = dict(expected_revision=2, review_index=0, title='Pilot before scaling', expected='No support needed',
                       interpretation='Training may be missing', applies_when='New workflows', exceptions='Experienced users may differ',
                       lesson='Measure support burden before scaling')
        with patch.object(main, 'validate_experts', side_effect=AssertionError('No inference')):
            response = self.client.post(lesson_path, json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        lesson = response.json()
        self.assertEqual(lesson['provenance']['outcome_learning']['commitment']['baseline'], record['baseline'])
        self.assertEqual(self.client.post(lesson_path, json=payload).json(), lesson)
        self.assertEqual(self.client.post(lesson_path, json={**payload, 'lesson': 'Different'}).status_code, 409)
        self.client.post(path, json=dict(expected_revision=2, observations='Later report', disposition='close'))
        self.assertEqual(self.client.get(lesson_path).json(), [lesson])
        self.assertEqual(self.client.post(lesson_path, json=payload).json(), lesson)
        # A different, earlier review must still snapshot only observations up to that review.
        self.client.delete(f"/api/memories/{lesson['id']}")
        self.assertEqual(self.client.post(lesson_path, json=payload).status_code, 409)
        lesson = self.client.post(lesson_path, json={**payload, 'expected_revision': 3}).json()
        self.assertEqual(len(lesson['provenance']['outcome_learning']['commitment']['reviews']), 1)
        other = self.client.post('/api/conversations', json={}).json()['id']
        self.client.post(f"/api/conversations/{other}/memories/{lesson['id']}")
        answers = [{'model': 'analyst', 'response': 'Try training first'}]
        with patch.object(main, 'validate_configuration'), patch.object(main, 'generate_conversation_title', new=AsyncMock(return_value='New workflow')), patch.object(main, 'stage1_collect_responses', new=AsyncMock(return_value=answers)) as first, patch.object(main, 'stage2_collect_rankings', new=AsyncMock(return_value=([], {}))) as review, patch.object(main, 'stage3_synthesize_final', new=AsyncMock(return_value={'model': 'moderator', 'response': 'Pilot first'})) as final:
            result = self.client.post(f'/api/conversations/{other}/message/stream', json={'content': 'Should we launch the new workflow?'})
            self.assertIn('"type": "complete"', result.text)
            for stage in (first, review, final):
                context = stage.call_args.args[0]
                for text in ('Three users needed help', 'Training may be missing', 'Experienced users may differ', 'recorded retrospectively'):
                    self.assertIn(text, context)
                self.assertNotIn(self.answer['stage3']['response'], context)
                self.assertNotIn('Later report', context)
        self.client.delete(f'/api/conversations/{self.id}')
        self.assertEqual(memory.get_memory(lesson['id']), lesson)
        self.client.delete(f"/api/memories/{lesson['id']}")
        self.assertEqual(storage.get_conversation(other)['messages'][-1]['metadata']['memories'], [lesson])

    def test_outcome_lesson_validation_and_no_write_failures(self):
        from backend import memory
        record = self.create()
        path = f"{self.path}/{record['id']}/lessons"
        payload = dict(expected_revision=1, review_index=0, title='Lesson', expected='Expected result',
                       interpretation='Possible explanation', applies_when='Similar context', exceptions='Different context', lesson='Test first')
        self.assertEqual(self.client.post(path, json=payload).status_code, 422)
        self.client.post(f"{self.path}/{record['id']}/reviews", json=dict(expected_revision=1, observations='Observed facts', disposition='close'))
        payload['expected_revision'] = 2
        for change in ({'title': ' '}, {'expected': '\x00'}, {'exceptions': 'x'*1001}, {'review_index': True}, {'review_index': 99}, {'extra': 'no'}, {'expected_revision': 1}):
            response = self.client.post(path, json={**payload, **change})
            self.assertIn(response.status_code, (409, 422), response.text)
            self.assertEqual(memory.list_memories(), [])
        main.active_runs.add(self.id)
        try:
            self.assertEqual(self.client.post(path, json=payload).status_code, 409)
        finally: main.active_runs.discard(self.id)
        with patch.object(memory, 'save_memory', side_effect=OSError('Disk full')):
            client = TestClient(main.app, raise_server_exceptions=False)
            self.assertEqual(client.post(path, json=payload).status_code, 500)
        self.assertEqual(memory.list_memories(), [])
        self.assertEqual(self.client.post(path, json=payload).status_code, 201)
        self.assertEqual(self.client.post(f'{self.path}/missing/lessons', json=payload).status_code, 404)

    def test_outcome_context_is_bounded_and_never_edits_full_records(self):
        from backend import memory
        record = self.create()
        reviewed = self.client.post(f"{self.path}/{record['id']}/reviews", json=dict(expected_revision=1, observations=('Observed fact. '*800).strip(), disposition='close'))
        self.assertEqual(reviewed.status_code, 201, reviewed.text)
        path = f"{self.path}/{record['id']}/lessons"
        payload = dict(expected_revision=2, review_index=0, title='Learning', expected='Expected. '*200,
                       interpretation='Explanation. '*150, applies_when='Context', exceptions='Exceptions. '*80, lesson='Test first')
        response = self.client.post(path, json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        lesson = response.json()
        original = copy.deepcopy(lesson)
        context = memory.memory_context([lesson])
        self.assertIn('EXCERPT', context)
        self.assertIn('excerpted_fields', context)
        self.assertLess(len(context), 7000)
        self.assertEqual(lesson, original)
        self.assertEqual(memory.get_memory(lesson['id']), original)
        self.assertEqual(len(lesson['provenance']['outcome_learning']['commitment']['reviews'][0]['observations']), 11999)
