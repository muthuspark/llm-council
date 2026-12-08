"""Ollama-only inference. No API keys, remote hosts, cloud models, or fallback providers."""

import asyncio
import logging
import secrets
import weakref

import httpx
from .config import (OLLAMA_BASE_URL, OLLAMA_CONCURRENCY, OLLAMA_NUM_CTX,
                     OLLAMA_NUM_PREDICT, GROUND_RULES, resolve_model, validate_local_endpoint)

logger = logging.getLogger(__name__)
_loop_limits = weakref.WeakKeyDictionary()


def is_local_model(model):
    name = model.get('name', '')
    return bool(name and ':cloud' not in name.lower()
                and not model.get('remote_host') and not model.get('remote_model')
                and model.get('details', {}).get('format') == 'gguf'
                and ('completion' in model.get('capabilities', ['completion'])))


async def list_local_models():
    validate_local_endpoint()
    try:
        async with httpx.AsyncClient(timeout=5, trust_env=False, follow_redirects=False) as client:
            response = await client.get(f'{OLLAMA_BASE_URL}/api/tags')
            response.raise_for_status()
            entries = response.json()['models']
        return [item['name'] for item in entries if is_local_model(item)]
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        raise ValueError('Cannot reach local Ollama. Run ollama serve and download a model with ollama pull qwen3.6:35b-a3b.') from exc


async def validate_experts(experts, overrides=None):
    installed = await list_local_models()
    for expert_id in experts:
        expert = resolve_model(expert_id, overrides)
        if expert['model'] not in installed:
            raise ValueError(f"{expert['model']} is not a downloaded local model. Select an installed model or run ollama pull {expert['model']}.")
    return installed


async def query_model(expert_id, messages, timeout=600.0, overrides=None, response_format=None, output_limit=None):
    expert = resolve_model(expert_id, overrides)
    # Recheck the actual Ollama inventory before every generation, including aliases.
    # Merely using localhost does not prove a model is local: Ollama also exposes cloud aliases.
    await validate_experts([expert_id], overrides)
    loop = asyncio.get_running_loop()
    semaphore = _loop_limits.setdefault(loop, asyncio.Semaphore(OLLAMA_CONCURRENCY))
    seed = secrets.randbelow(2 ** 31)
    payload = {
        'model': expert['model'], 'stream': False, 'think': False, 'keep_alive': '10m',
        'messages': [{'role': 'system', 'content': GROUND_RULES + '\n\n' + expert['system_prompt']},
                     *[message for message in messages if message['role'] in {'user', 'assistant'}]],
        'options': {'temperature': expert['temperature'], 'top_p': expert['top_p'],
                    'repeat_penalty': expert['repeat_penalty'], 'seed': seed,
                    'num_ctx': OLLAMA_NUM_CTX, 'num_predict': max(OLLAMA_NUM_PREDICT, min(output_limit or 0, 4096))},
    }
    if response_format is not None:
        payload['format'] = response_format
    try:
        async with semaphore:
            async with httpx.AsyncClient(timeout=timeout, trust_env=False, follow_redirects=False) as client:
                response = await client.post(f'{OLLAMA_BASE_URL}/api/chat', json=payload)
                response.raise_for_status()
                data = response.json()
        content = data['message'].get('content')
        if not isinstance(content, str) or not content.strip():
            logger.warning('Local expert %s returned no answer text', expert_id)
            return None
        return {'content': content, 'expert': {**expert, 'seed': seed},
                'usage': {'prompt_tokens': data.get('prompt_eval_count'), 'output_tokens': data.get('eval_count')}}
    except httpx.HTTPStatusError as exc:
        logger.warning('Local expert %s failed with HTTP %s', expert_id, exc.response.status_code)
    except (httpx.RequestError, ValueError, KeyError, TypeError):
        logger.warning('Local expert %s failed: Ollama unavailable or invalid response', expert_id)
    return None


async def query_models_parallel(experts, messages, overrides=None):
    async def collect(expert):
        try:
            return await query_model(expert, messages, overrides=overrides)
        except ValueError as exc:
            logger.warning('Local expert %s unavailable: %s', expert, exc)
            return None
    responses = await asyncio.gather(*(collect(expert) for expert in experts))
    return dict(zip(experts, responses))
