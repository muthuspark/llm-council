"""Verify the envelope against exhaustive scenarios, not a duplicate formula."""
import copy
import itertools
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main, storage
from backend.robustness import robustness_report


def baseline(scores, weights=(5, 5), minimum=None, failed=()):
    return {'decision': {'options': ['A', 'B', 'C'][:len(scores[0]) // 2],
                         'criteria': [{'name': 'Cost', 'weight': weights[0], **({'minimum': minimum} if minimum else {})},
                                      {'name': 'Fit', 'weight': weights[1]}]},
            'stage1': [{'model': f'expert-{e}', 'ratings': {
                f'o{i // 2 + 1}_c{i % 2 + 1}': {'score': s, 'reason': f'Reason {i}'}
                for i, s in enumerate(values)}} for e, values in enumerate(scores)],
            'stage3': {'response': 'Completed'}, 'sources': [], 'failed_models': list(failed)}


class RobustnessTests(unittest.TestCase):
    def test_exhaustive_unknown_endpoints_and_mixtures(self):
        data = baseline([[5, None, 1, 4, 3, None], [None, 1, 5, None, 3, 3]], (7, 3))
        original = copy.deepcopy(data)
        report = robustness_report(data)
        actual = [0, 0, 0]
        scenarios = []
        for expert in data['stage1']:
            values = [r['score'] for r in expert['ratings'].values()]
            unknown = [i for i, v in enumerate(values) if v is None]
            for endpoints in itertools.product(range(6), repeat=len(unknown)):
                completed = values[:]
                for i, value in zip(unknown, endpoints): completed[i] = value
                scenarios.append([(completed[o*2]*7 + completed[o*2+1]*3)/10 for o in range(3)])
        for fits in scenarios:
            for o in range(3): actual[o] = max(actual[o], max(fits) - fits[o])
        for row, expected in zip(report['rows'], actual):
            self.assertAlmostEqual(row['worst_regret'], expected)
        for a, b in itertools.product(scenarios, repeat=2):
            for fraction in [0.1, 0.5, 0.9]:
                mixed = [x*fraction+y*(1-fraction) for x, y in zip(a, b)]
                for o in range(3): self.assertLessEqual(max(mixed)-mixed[o], actual[o]+1e-9)
        self.assertEqual(data, original)
        for row in report['rows']:
            for witness in row['witnesses']:
                self.assertAlmostEqual(sum(t['contribution'] for t in witness['terms']), row['worst_regret'])

    def test_compromise_ties_robust_best_and_self_unknown(self):
        report = robustness_report(baseline([[5, 3, 1, 3, 4, 3], [1, 3, 5, 3, 3, 3]]))
        self.assertEqual(report['minimax'], ['C'])
        self.assertEqual(report['minimum_worst_regret'], 1)
        self.assertEqual(report['robust_best'], [])
        self.assertEqual(len(report['rows'][0]['witnesses']), 1)
        report = robustness_report(baseline([[5, 5, 1, 1], [4, 4, 2, 2]]))
        self.assertEqual(report['robust_best'], ['A'])
        report = robustness_report(baseline([[3, 3, 3, 3]]))
        self.assertEqual(report['robust_best'], ['A', 'B'])
        report = robustness_report(baseline([[None, None, None, None]]))
        self.assertEqual(report['minimax'], ['A', 'B'])
        self.assertEqual(report['minimum_worst_regret'], 5)

    def test_dominated_minimax_tie_is_excluded(self):
        # A and B tie on maximum sacrifice (1), but B is never better than A.
        data = baseline([[4, 4, 4, 4, 5, 5], [4, 4, 3, 3, 0, 0]])
        report = robustness_report(data)
        self.assertEqual(report['rows'][0]['worst_regret'], 1)
        self.assertEqual(report['rows'][1]['worst_regret'], 1)
        self.assertEqual(report['rows'][1]['dominated_by'], ['A'])
        self.assertEqual(report['minimax'], ['A'])

    def test_gates_missing_experts_and_zero_priority(self):
        report = robustness_report(baseline([[5, 1, 1, 5]], (0, 10), minimum=4))
        self.assertEqual(report['rows'][1]['status'], 'blocked')
        self.assertEqual(report['robust_best'], ['A'])
        self.assertEqual(report['rows'][0]['worst_regret'], 0)  # self never varies against itself
        report = robustness_report(baseline([[5, 5, None, 5]], minimum=4))
        self.assertEqual(report['rows'][1]['status'], 'unresolved')
        self.assertEqual(report['minimax'], ['A'])
        report = robustness_report(baseline([[5, 5, 1, 1]], failed=['skeptic']))
        self.assertEqual(report['minimum_worst_regret'], 5)
        self.assertEqual(report['robust_best'], [])
        self.assertTrue(report['rows'][0]['witnesses'][0]['missing'])
        report = robustness_report(baseline([[5, 5, 1, 1]], minimum=4, failed=['skeptic']))
        self.assertEqual(report['minimax'], [])
        self.assertEqual(report['rows'][0]['status'], 'unresolved')

    def test_read_only_api_offline_validation_and_reproducible_inputs(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(storage, 'DATA_DIR', folder):
            client = TestClient(main.app)
            cid = client.post('/api/conversations', json={}).json()['id']
            data = baseline([[5, 3, 1, 3, 4, 3], [1, 3, 5, 3, 3, 3]])
            conversation = storage.get_conversation(cid)
            answer = {'role': 'assistant', 'stage1': data['stage1'], 'stage3': data['stage3'],
                      'metadata': {'decision': data['decision'], 'sources': [{'id': 'S1', 'content': 'Facts'}]}}
            conversation['messages'] = [{'role': 'user', 'content': 'Compare'}, answer]
            storage.save_conversation(conversation)
            path = f'/api/conversations/{cid}/answers/1/robustness'
            with patch.object(main, 'list_local_models', side_effect=AssertionError('Must work offline')):
                response = client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()['minimax'], ['C'])
            self.assertEqual(response.json()['inputs']['sources'], answer['metadata']['sources'])
            self.assertEqual(storage.get_conversation(cid), conversation)
            for index in [-1, 0, 9, 'invalid']:
                self.assertEqual(client.get(path.replace('/1/', f'/{index}/')).status_code, 422)
            self.assertEqual(client.get('/api/conversations/missing/answers/1/robustness').status_code, 404)
            for flag in ['error', 'interrupted']:
                conversation['messages'][1]['metadata'][flag] = True
                storage.save_conversation(conversation)
                self.assertEqual(client.get(path).status_code, 422)
                del conversation['messages'][1]['metadata'][flag]
