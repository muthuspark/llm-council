"""Real API, SSE and persistence with only inference replaced."""
import asyncio
import json
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from backend import main, storage, council, decision_lab

BRIEF = {'options': ['Keep current tool', 'Build in-house'], 'criteria': [
    {'name': 'Affordability', 'weight': 7}, {'name': 'Flexibility', 'weight': 3}]}


def ratings(brief=BRIEF, score=3):
    return {key: {'score': score, 'reason': 'A judgment requiring validation.'}
            for key in decision_lab.assessment_schema(brief)['properties']}


class DecisionLabTests(unittest.TestCase):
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
        self.path = f'/api/conversations/{self.id}/message/stream'

    def run_decision(self, mode=None):
        calls = []
        async def query(model, messages, **kwargs):
            prompt = messages[-1]['content']
            calls.append((model, prompt, kwargs))
            if 'tradeoffs' in (kwargs.get('response_format') or {}).get('properties', {}):
                if mode == 'moderator':
                    return None
                return {'content': json.dumps({'tradeoffs': 'One costs more but allows customization.', 'disagreements': 'Ratings differ.', 'next_test': 'Trial the workflow.', 'success_condition': 'Four of five users finish.'})}
            if kwargs.get('response_format'):
                if mode == 'all_bad' or mode == 'partial' and model == 'skeptic':
                    return {'content': '{}'}
                data = ratings()
                data['o1_c1']['score'] = None
                return {'content': json.dumps(data), 'expert': {'model': 'qwen3.6:35b-a3b'}}
            if mode == 'moderator' and 'Chairman of an LLM' in prompt:
                return None
            return {'content': 'Trade-offs remain. FINAL RANKING:\n1. Response A\n2. Response B'}
        with patch.object(decision_lab, 'query_model', side_effect=query), patch.object(council, 'query_model', side_effect=query):
            response = self.client.post(self.path, json={'content': 'Which tool?', 'models': ['analyst', 'skeptic'], 'decision': BRIEF})
        return response, calls

    def test_complete_run_snapshots_and_grounding(self):
        self.client.post(f'/api/conversations/{self.id}/sources', json={'title': 'Costs', 'text': 'The current tool is free.'})
        response, calls = self.run_decision()
        self.assertIn('"type": "complete"', response.text)
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(saved['metadata']['decision'], BRIEF)
        self.assertEqual(saved['metadata']['mode'], 'decision_lab')
        self.assertIn('No clear leader: missing assessments', saved['stage3']['response'])
        self.assertIn('Success condition', saved['stage3']['response'])
        self.assertEqual(saved['stage1'][0]['ratings']['o1_c1']['score'], None)
        self.assertIn('Unknown', saved['stage1'][0]['response'])
        self.assertEqual(len(calls), 5)
        for _, prompt, _ in calls:
            self.assertIn('Affordability', prompt)
            self.assertIn('current tool is free', prompt)
        self.assertNotIn('Response A', calls[0][1])
        self.assertGreaterEqual(calls[0][2]['output_limit'], 528)
        self.assertIn('not probabilities', calls[0][1])
        self.assertNotIn('(priority 7/10)', calls[0][1])
        context = main.build_history(storage.get_conversation(self.id))
        self.assertIn('Saved Decision Lab brief', context[-1]['content'])
        self.assertIn('Affordability', context[-1]['content'])
        self.client.delete(f'/api/conversations/{self.id}/sources/S1')
        self.assertEqual(saved['metadata']['sources'][0]['text'], 'The current tool is free.')
        self.assertNotIn(self.id, main.active_runs)

    def test_partial_and_failed_moderator_keep_ratings(self):
        _, _ = self.run_decision('partial')
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(saved['metadata']['failed_models'], ['skeptic'])
        self.assertEqual(len(saved['stage1']), 1)
        response, _ = self.run_decision('moderator')
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertTrue(saved['metadata']['error'])
        self.assertEqual(len(saved['stage1']), 2)
        self.assertEqual(response.status_code, 200)

    def test_all_invalid_does_not_fabricate_scores(self):
        response, _ = self.run_decision('all_bad')
        self.assertIn('No complete decision assessments', response.text)
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertTrue(saved['metadata']['error'])
        self.assertEqual(saved['stage1'], [])
        self.assertNotIn(self.id, main.active_runs)

    def test_strict_schema_including_boolean_and_nan(self):
        for invalid in [-1, 6, True, 2.5, '3', float('nan')]:
            data = ratings()
            data['o1_c1']['score'] = invalid
            with self.assertRaises(ValueError):
                decision_lab.validate_assessment(json.dumps(data), BRIEF)
        for data in [{}, {**ratings(), 'extra': {}}, {**ratings(), 'o1_c1': {'score': 3, 'reason': ''}}]:
            with self.assertRaises(ValueError):
                decision_lab.validate_assessment(json.dumps(data), BRIEF)

    def test_moderator_receives_exact_original_bounds(self):
        data = ratings()
        for key, score in zip(data, [5, 1, 1, 5]):
            data[key]['score'] = score
        comparison = decision_lab.original_comparison(BRIEF, [{'ratings': data}])
        self.assertEqual(comparison['clear_leader'], ['Keep current tool'])
        self.assertEqual(comparison['weighted_fit_bounds_out_of_5'][0]['lower'], 3.8)
        data['o1_c2']['score'] = None
        comparison = decision_lab.original_comparison(BRIEF, [{'ratings': data}])
        self.assertEqual(comparison['weighted_fit_bounds_out_of_5'][0]['lower'], 3.5)
        self.assertEqual(comparison['weighted_fit_bounds_out_of_5'][0]['upper'], 5)
        _, calls = self.run_decision()
        self.assertIn('ORIGINAL PRIORITY CALCULATION', calls[-1][1])
        self.assertIn('weighted_fit_bounds_out_of_5', calls[-1][1])

    def test_duplicate_json_fields_are_rejected(self):
        content = json.dumps(ratings()).replace('\"score\": 3', '\"score\": 3, \"score\": 5', 1)
        with self.assertRaises(ValueError):
            decision_lab.validate_assessment(content, BRIEF)

    def test_invalid_briefs_and_exclusive_modes(self):
        invalid = [
            {**BRIEF, 'options': [' A ', 'a']},
            {**BRIEF, 'options': ['one']},
            {**BRIEF, 'options': [' ', 'two']},
            {**BRIEF, 'options': ['x' * 241, 'two']},
            {**BRIEF, 'criteria': [{'name': 'Cost', 'weight': 0}, {'name': 'Speed', 'weight': 0}]},
            {**BRIEF, 'criteria': [{'name': 'Cost', 'weight': True}, {'name': 'Speed', 'weight': 5}]},
        ]
        for brief in invalid:
            with self.subTest(brief=brief):
                self.assertEqual(self.client.post(self.path, json={'content': 'Compare', 'decision': brief}).status_code, 422)
        for extra in [{'challenge_of': 1}, {'experiment_id': 'missing'}]:
            self.assertEqual(self.client.post(self.path, json={'content': 'Compare', 'decision': BRIEF, **extra}).status_code, 422)
        self.assertEqual(storage.get_conversation(self.id)['messages'], [])

    def test_cancel_preserves_completed_structured_assessments(self):
        async def scenario():
            request = main.SendMessageRequest(content='Compare', decision=BRIEF, models=['analyst', 'skeptic'])
            async def query(model, messages, **kwargs):
                if model == 'skeptic':
                    await asyncio.sleep(30)
                return {'content': json.dumps(ratings())}
            conversation = storage.get_conversation(self.id)
            main.active_runs.add(self.id)
            with patch.object(decision_lab, 'query_model', side_effect=query):
                gen = main.deliberate(self.id, request, conversation, ['analyst', 'skeptic'], 'moderator')
                await anext(gen)
                event = await anext(gen)
                self.assertEqual(event['type'], 'model_complete')
                with self.assertRaises(asyncio.CancelledError):
                    await gen.athrow(asyncio.CancelledError())
            saved = storage.get_conversation(self.id)['messages'][-1]
            self.assertTrue(saved['metadata']['interrupted'])
            self.assertEqual(len(saved['stage1']), 1)
            self.assertIn('ratings', saved['stage1'][0])
        asyncio.run(scenario())

    def test_requirement_gates_preserve_dissent_unknowns_and_missing_experts(self):
        brief = {**BRIEF, 'criteria': [{'name': 'Affordability', 'weight': 0, 'minimum': 4}, {'name': 'Flexibility', 'weight': 10}]}
        first, second = ratings(), ratings()
        for data, scores in [(first, [5, 5, 4, 1]), (second, [3, 5, 4, 1])]:
            for cell, score in zip(data.values(), scores):
                cell['score'] = score
        experts = [{'ratings': first}, {'ratings': second}]
        result = decision_lab.original_comparison(brief, experts)
        self.assertEqual(result['clear_leader'], ['Build in-house'])
        self.assertEqual(result['weighted_fit_bounds_out_of_5'][0]['requirements'][0]['below'], 1)
        second['o1_c1']['score'] = None
        result = decision_lab.original_comparison(brief, experts)
        self.assertIsNone(result['clear_leader'])
        self.assertEqual(result['weighted_fit_bounds_out_of_5'][0]['status'], 'unresolved')
        result = decision_lab.original_comparison(brief, [{'ratings': first}], missing_experts=1)
        self.assertIsNone(result['clear_leader'])
        self.assertTrue(all(r['status'] == 'unresolved' for r in result['weighted_fit_bounds_out_of_5']))
        for value in [0, 6, True, 2.5, '4']:
            invalid = {**brief, 'criteria': [{**brief['criteria'][0], 'minimum': value}, brief['criteria'][1]]}
            self.assertEqual(self.client.post(self.path, json={'content': 'Compare', 'decision': invalid}).status_code, 422)

    def test_required_minimum_end_to_end_saved_synthesis(self):
        brief = {**BRIEF, 'criteria': [{**BRIEF['criteria'][0], 'minimum': 4}, BRIEF['criteria'][1]]}
        async def query(model, messages, **kwargs):
            if 'tradeoffs' in (kwargs.get('response_format') or {}).get('properties', {}):
                return {'content': json.dumps({k: 'Inspect the unresolved requirement.' for k in decision_lab.COMMENTARY_FIELDS})}
            if kwargs.get('response_format'):
                data = ratings()
                data['o1_c1']['score'] = None
                return {'content': json.dumps(data)}
            return {'content': 'Review. FINAL RANKING:\n1. Response A\n2. Response B'}
        with patch.object(decision_lab, 'query_model', side_effect=query), patch.object(council, 'query_model', side_effect=query):
            self.client.post(self.path, json={'content': 'Compare', 'models': ['analyst', 'skeptic'], 'decision': brief})
        saved = storage.get_conversation(self.id)['messages'][-1]
        self.assertEqual(saved['metadata']['decision'], brief)
        self.assertIn('No eligible leader', saved['stage3']['response'])
        self.assertIn('minimum 4/5; unresolved', saved['stage3']['response'])
        self.assertIn('minimum 4/5; blocked', saved['stage3']['response'])

    def test_browser_server_gate_and_bound_parity(self):
        # Exercise both implementations with the same bounded adversarial inputs.
        import itertools
        import subprocess
        from pathlib import Path
        cases = []
        for scores in itertools.product([None, 0, 3, 5], repeat=4):
            data = ratings()
            for cell, score in zip(data.values(), scores):
                cell['score'] = score
            for missing in [0, 1]:
                brief = {**BRIEF, 'criteria': [{'name': 'Affordability', 'weight': 0, 'minimum': 3}, {'name': 'Flexibility', 'weight': 10}]}
                cases.append({'brief': brief, 'assessments': [{'ratings': data}], 'missing': missing})
        root = Path(__file__).resolve().parents[1]
        script = """import {evaluateDecision} from './frontend/src/decision.js';
let input=''; for await (const chunk of process.stdin) input+=chunk;
console.log(JSON.stringify(JSON.parse(input).map(c => evaluateDecision(c.brief,c.assessments,c.brief.criteria.map(x=>x.weight),c.missing))));"""
        result = subprocess.run(['node', '--input-type=module', '-e', script], input=json.dumps(cases), text=True, capture_output=True, cwd=root, check=True)
        for case, browser in zip(cases, json.loads(result.stdout)):
            server = decision_lab.original_comparison(case['brief'], case['assessments'], case['missing'])
            self.assertEqual(server['clear_leader'] or [], browser['leaders'] if len(browser['leaders']) == 1 else [])
            for saved, live in zip(server['weighted_fit_bounds_out_of_5'], browser['rows']):
                self.assertEqual(saved['status'], live['status'])
                self.assertAlmostEqual(saved['lower'], live['low'])
                self.assertAlmostEqual(saved['upper'], live['high'])

    def test_single_json_fence_preserves_strict_schema_and_duplicates(self):
        content = json.dumps(ratings())
        self.assertEqual(decision_lab.validate_assessment('```json\n' + content + '\n```', BRIEF), ratings())
        for invalid in [
            'Intro\n```json\n' + content + '\n```',
            '```json\n' + content + '\n```\nExtra',
            '```json\n{"o1": {"c1": {"score": 5, "reason": "Nested"}}}\n```',
            '```json\n' + content.replace('"score": 3', '"score": 3, "score": 5', 1) + '\n```',
        ]:
            with self.assertRaises(ValueError):
                decision_lab.validate_assessment(invalid, BRIEF)
