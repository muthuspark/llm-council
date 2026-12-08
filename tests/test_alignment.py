"""Offline persistence, strict input bounds and stale-write protection."""
import copy
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main, storage

class AlignmentTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        p = patch.object(storage, 'DATA_DIR', folder.name)
        p.start(); self.addCleanup(p.stop)
        self.client = TestClient(main.app)
        self.id = self.client.post('/api/conversations', json={}).json()['id']
        self.path = f'/api/conversations/{self.id}/alignment'
        self.answer = {'role': 'assistant', 'stage3': {'response': 'Saved conclusion'},
                       'stage1': [{'model': 'analyst', 'ratings': {}}],
                       'metadata': {'decision': {'options': ['A', 'B'], 'criteria': [
                           {'name': 'Cost', 'weight': 7}, {'name': 'Fit', 'weight': 3}]}}}
        conversation = storage.get_conversation(self.id)
        conversation['messages'] = [{'role': 'user', 'content': 'Facts'}, self.answer]
        storage.save_conversation(conversation)
        self.payload = {'source_index': 1, 'expected_revision': 0, 'profiles': [
            {'name': 'Finance', 'weights': [10, 0]}, {'name': 'Product', 'weights': [0, 10]}]}

    def test_save_reload_conflict_and_original_isolation(self):
        response = self.client.put(self.path, json=self.payload)
        self.assertEqual(response.status_code, 200)
        record = response.json()
        self.assertEqual(record['revision'], 1)
        saved = self.client.get(f'/api/conversations/{self.id}').json()['messages'][1]
        self.assertEqual(saved['metadata'].pop('alignment'), record)
        self.assertEqual(saved, self.answer)
        self.assertEqual(self.client.put(self.path, json=self.payload).status_code, 409)
        self.payload['expected_revision'] = 1
        self.payload['profiles'][0]['name'] = ' CFO '
        response = self.client.put(self.path, json=self.payload)
        self.assertEqual(response.json()['revision'], 2)
        self.assertEqual(response.json()['profiles'][0]['name'], 'CFO')

    def test_validation_no_writes_and_run_lock(self):
        invalid = []
        for name, value in [('source_index', -1), ('source_index', True), ('source_index', 0),
                            ('source_index', 100), ('expected_revision', '0'), ('profiles', [])]:
            invalid.append({**self.payload, name: value})
        for weights in [[0, 0], [True, 0], ['5', 0], [1.5, 2], [11, 0], [1, 2, 3]]:
            p = copy.deepcopy(self.payload); p['profiles'][0]['weights'] = weights; invalid.append(p)
        for name in [' ', 'x' * 81, ' product ', '\x00']:
            p = copy.deepcopy(self.payload); p['profiles'][0]['name'] = name; invalid.append(p)
        for payload in invalid:
            self.assertEqual(self.client.put(self.path, json=payload).status_code, 422, payload)
        self.assertEqual(storage.get_conversation(self.id)['messages'][1], self.answer)
        main.active_runs.add(self.id)
        try: self.assertEqual(self.client.put(self.path, json=self.payload).status_code, 409)
        finally: main.active_runs.discard(self.id)
        self.assertEqual(self.client.put('/api/conversations/not-an-id/alignment', json=self.payload).status_code, 404)

    def test_failed_interrupted_and_non_decision_sources_rejected(self):
        for changes in [{'error': 'failed'}, {'interrupted': True}, {'decision': None}]:
            c = storage.get_conversation(self.id)
            c['messages'][1]['metadata'] = {**self.answer['metadata'], **changes}
            storage.save_conversation(c)
            self.assertEqual(self.client.put(self.path, json=self.payload).status_code, 422)
