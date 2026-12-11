import unittest
from unittest.mock import AsyncMock, patch

import httpx
from backend import config, providers
from backend.personalities import PERSONALITIES, AVAILABLE_EXPERTS


class PersonalityTests(unittest.IsolatedAsyncioTestCase):
    async def test_each_personality_reaches_the_inference_system_prompt(self):
        with patch.object(providers, 'list_local_models', new=AsyncMock(return_value=[config.OLLAMA_MODEL])):
            for expert_id, expected in PERSONALITIES.items():
                with self.subTest(expert=expert_id):
                    response = httpx.Response(200, request=httpx.Request('POST', 'http://localhost/api/chat'),
                                              json={'message': {'content': 'An interpreted perspective.'}})
                    with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(return_value=response)) as post:
                        answer = await providers.query_model(expert_id, [{'role': 'user', 'content': 'How should we approach this?'}])
                    system = post.call_args.kwargs['json']['messages'][0]['content']
                    self.assertIn(expected['name'], system)
                    self.assertIn(expected['system_prompt'], system)
                    self.assertIn('not the real person', system)
                    self.assertIn('anonymous', system)
                    self.assertEqual(answer['expert']['name'], expected['name'])

    def test_new_defaults_leave_archived_experts_and_settings_distinct(self):
        self.assertEqual(set(AVAILABLE_EXPERTS), set(PERSONALITIES))
        self.assertEqual(len(config.COUNCIL_MODELS), 4)
        self.assertEqual(config.CHAIRMAN_MODEL, 'benjamin-franklin')
        self.assertTrue(set(config.COUNCIL_MODELS) <= set(AVAILABLE_EXPERTS))
        self.assertEqual(config.resolve_model('analyst')['name'], 'Analyst')
        self.assertEqual(config.resolve_model('elon-musk', {'inventor': {'system_prompt': 'Old saved role'}})['system_prompt'],
                         PERSONALITIES['elon-musk']['system_prompt'])
