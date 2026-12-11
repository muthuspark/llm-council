"""Isolated real API for browser QA; only inference and inventory are replaced."""
import asyncio
import json
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import uvicorn
from backend import main, storage, providers, council, stress_test, reality_check

# These historical-workflow fixtures deliberately retain archived role IDs.
# The public-figure default and migration are covered by personalities.spec.js.
main.AVAILABLE_EXPERTS = ['analyst', 'skeptic', 'inventor', 'pragmatist', 'moderator']
main.COUNCIL_MODELS = ['analyst', 'skeptic', 'inventor', 'pragmatist']
main.CHAIRMAN_MODEL = 'moderator'

folder = tempfile.TemporaryDirectory(prefix='council-reality-e2e-')
storage.DATA_DIR = folder.name
state = {'fail': False, 'slow': False, 'offline': False}

async def inventory(*args, **kwargs):
    if state['offline']:
        raise ValueError('Local Ollama is unavailable. Your observations remain saved.')
    return ['qwen3.6:35b-a3b']

async def query(model, messages, **kwargs):
    prompt = messages[-1]['content']
    if state['slow']:
        await asyncio.sleep(30)
    if 'moderate an evidence-driven' in prompt:
        if state['fail']:
            return None
        content = json.dumps({
            'verdict': 'not_met', 'result': 'Only 5 of 20 completed, below the saved threshold of 12.',
            'recommendation': 'Pause the rollout and repair onboarding.',
            'changes': 'The original pilot recommendation is now informed by observed failure.',
            'uncertainty': 'The Skeptic notes that the small sample does not establish causation.',
            'next_action': 'Test the repair with 20 new customers.',
            'pass_condition': 'At least 12 must complete without help, with no critical errors.',
        })
    elif 'FINAL RANKING:' in prompt and 'INDEPENDENT PERSPECTIVES (anonymous' not in prompt:
        content = 'The first assessment respects the criterion. FINAL RANKING:\n1. Response A\n2. Response B'
    elif 'SOURCE RECORDS (JSON)' in prompt:
        content = '## Grounded recommendation\nThe budget is limited [S1:L2]. The proposals conflict [S1:L1: "Must work offline."] [S2:L1]. An invented citation [S99:L1] must be inspected.\n\nUnknown: which constraint takes priority?'
    elif 'Reassess a prior recommendation' in prompt:
        content = f'## {model.title()} assessment\n5 of 20 contradicts the 12 of 20 success criterion. Pause rollout. No causal conclusion is justified.'
    else:
        content = '## Pilot recommendation\nRun a small onboarding pilot before deciding on a full rollout.'
    return {'content': content, 'expert': {**main.resolve_model(model, kwargs.get('overrides')), 'seed': 42}, 'usage': {'output_tokens': 50}}

providers.query_model = query
council.query_model = query
stress_test.query_model = query
reality_check.query_model = query
main.validate_experts = inventory
main.list_local_models = inventory

@main.app.post('/qa/state')
async def configure(payload: dict):
    state.update(payload)
    return {'ok': True}

if __name__ == '__main__':
    uvicorn.run(main.app, host='127.0.0.1', port=int(sys.argv[1]) if len(sys.argv) > 1 else 8012, log_level='warning')
