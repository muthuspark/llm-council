import asyncio
import unittest
from unittest.mock import patch, AsyncMock

import httpx
from backend import config, providers


class LocalProviderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        installed = patch.object(providers, 'list_local_models', new=AsyncMock(return_value=['qwen3.6:35b-a3b', 'llama3.1:8b']))
        installed.start()
        self.addCleanup(installed.stop)

    def response(self, status=200, content='answer'):
        return httpx.Response(status, request=httpx.Request('POST', 'http://127.0.0.1:11434/api/chat'), json={'message': {'content': content}, 'eval_count': 12})

    async def test_native_local_endpoint_has_no_auth_and_injects_personality(self):
        with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(return_value=self.response())) as post:
            result = await providers.query_model('analyst', [{'role': 'user', 'content': 'question'}])
        self.assertEqual(result['content'], 'answer')
        self.assertEqual(post.call_args.args[0], 'http://127.0.0.1:11434/api/chat')
        payload = post.call_args.kwargs['json']
        self.assertNotIn('headers', post.call_args.kwargs)
        self.assertEqual(payload['model'], 'qwen3.6:35b-a3b')
        self.assertFalse(payload['stream'])
        self.assertIn('rigorous analytical thinker', payload['messages'][0]['content'])
        self.assertEqual(payload['options']['temperature'], 0.3)
        self.assertEqual(result['expert']['id'], 'analyst')

    async def test_structured_response_schema_reaches_local_ollama(self):
        schema = {'type': 'object', 'properties': {'verdict': {'type': 'string'}}}
        with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(return_value=self.response(content='{"verdict":"not_met"}'))) as post:
            result = await providers.query_model('moderator', [], response_format=schema)
        self.assertEqual(post.call_args.kwargs['json']['format'], schema)
        self.assertEqual(result['content'], '{"verdict":"not_met"}')

    async def test_different_experts_have_distinct_prompts_sampling_and_seeds(self):
        payloads = []
        async def post(_url, **kwargs):
            payloads.append(kwargs['json'])
            return self.response()
        with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(side_effect=post)), patch.object(providers.secrets, 'randbelow', side_effect=[11, 22, 33, 44]):
            for expert in config.COUNCIL_MODELS:
                await providers.query_model(expert, [{'role': 'user', 'content': 'same question'}])
        self.assertEqual(len({item['messages'][0]['content'] for item in payloads}), 4)
        self.assertEqual(len({item['options']['temperature'] for item in payloads}), 4)
        self.assertEqual(len({item['options']['top_p'] for item in payloads}), 4)
        self.assertEqual(len({item['options']['seed'] for item in payloads}), 4)

    async def test_user_settings_apply_to_prompt_sampling_and_local_model(self):
        overrides = {'inventor': {'model': 'llama3.1:8b', 'temperature': 1.2, 'top_p': 0.9, 'system_prompt': 'Explore novel hypotheses with careful evidence.'}}
        with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(return_value=self.response())) as post:
            await providers.query_model('inventor', [], overrides=overrides)
        payload = post.call_args.kwargs['json']
        self.assertEqual(payload['model'], 'llama3.1:8b')
        self.assertEqual(payload['options']['temperature'], 1.2)
        self.assertIn('Explore novel hypotheses', payload['messages'][0]['content'])

    async def test_cloud_or_uninstalled_override_never_reaches_generation(self):
        for model in ['glm:cloud', 'missing-model']:
            with patch.object(httpx.AsyncClient, 'post', new=AsyncMock()) as post:
                with self.assertRaises(ValueError):
                    await providers.query_model('analyst', [], overrides={'analyst': {'model': model}})
                post.assert_not_awaited()

    def test_cloud_aliases_and_non_gguf_models_are_excluded(self):
        self.assertTrue(providers.is_local_model({'name': 'local', 'details': {'format': 'gguf'}}))
        for entry in [
            {'name': 'glm:cloud', 'details': {'format': 'gguf'}},
            {'name': 'innocent-alias', 'remote_host': 'https://remote.example', 'details': {'format': 'gguf'}},
            {'name': 'innocent-alias', 'remote_model': 'cloud-model', 'details': {'format': 'gguf'}},
            {'name': 'remote-without-marker', 'details': {'format': ''}},
            {'name': 'embedding', 'details': {'format': 'gguf'}, 'capabilities': ['embedding']},
        ]:
            self.assertFalse(providers.is_local_model(entry))

    def test_remote_endpoints_are_rejected(self):
        for url in ['https://remote.example', 'http://192.168.1.2:11434', 'http://localhost.evil.example', 'http://user:pass@127.0.0.1:11434', 'http://127.0.0.1:11434/redirect']:
            with self.assertRaises(ValueError):
                config.validate_local_endpoint(url)
        self.assertEqual(config.validate_local_endpoint('http://127.0.0.1:11434'), 'http://127.0.0.1:11434')

    async def test_failure_and_empty_content_are_isolated(self):
        for response in [self.response(500), self.response(content=None)]:
            with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(return_value=response)):
                self.assertIsNone(await providers.query_model('skeptic', []))

    async def test_local_concurrency_limit(self):
        active, peak = 0, 0
        async def post(_url, **_kwargs):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0.01)
            active -= 1
            return self.response()
        with patch.object(httpx.AsyncClient, 'post', new=AsyncMock(side_effect=post)):
            results = await providers.query_models_parallel(config.COUNCIL_MODELS, [])
        self.assertTrue(all(results.values()))
        self.assertGreater(peak, 0)
        self.assertLessEqual(peak, config.OLLAMA_CONCURRENCY)
