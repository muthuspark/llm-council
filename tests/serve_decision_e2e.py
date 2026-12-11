"""Live app QA with real routes, SSE and temporary storage; deterministic inference only."""
import asyncio
import json
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import uvicorn
from backend import main, storage, council, decision_lab, reality_check, forecasts

# These historical-workflow fixtures deliberately retain archived role IDs.
# The public-figure default and migration are covered by personalities.spec.js.
main.AVAILABLE_EXPERTS = ['analyst', 'skeptic', 'inventor', 'pragmatist', 'moderator']
main.COUNCIL_MODELS = ['analyst', 'skeptic', 'inventor', 'pragmatist']
main.CHAIRMAN_MODEL = 'moderator'

folder = tempfile.TemporaryDirectory(prefix='council-decision-qa-')
storage.DATA_DIR = folder.name
state = {'mode': 'normal', 'slow': False, 'offline': False}
prompts = []

async def inventory(*args, **kwargs):
    if state['offline']:
        raise ValueError('Ollama offline')
    return ['qwen3.6:35b-a3b']

async def query(model, messages, **kwargs):
    prompts.append({'model': model, 'messages': messages})
    del prompts[:-30]
    if state['slow']:
        await asyncio.sleep(30)
    if 'probability' in (kwargs.get('response_format') or {}).get('properties', {}):
        if state.get('forecast_mode') == 'partial' and model == 'skeptic':
            return {'content': '{}'}
        content = json.dumps({'probability': 80 if model in ('analyst', 'inventor') else 20,
                              'reason': 'A reported base rate supports this estimate, but the small pilot may differ.'})
    elif 'verdict' in (kwargs.get('response_format') or {}).get('properties', {}):
        content = json.dumps({'verdict': 'met', 'result': 'The reported measurement meets the saved condition.', 'recommendation': 'Use the report to reassess the comparison.', 'changes': 'The reported evidence supports the tested affordability assumption.', 'uncertainty': 'The report is user supplied and not independently verified.', 'next_action': 'Repeat the observation under normal usage.', 'pass_condition': 'The same saved condition is met again.'})
    elif 'tradeoffs' in (kwargs.get('response_format') or {}).get('properties', {}):
        if state['mode'] == 'moderator':
            return None
        content = json.dumps({'tradeoffs': 'Keep the current tool for affordability; building offers flexibility.',
                              'disagreements': 'The experts disagree on the cost burden.',
                              'next_test': 'Trial the custom workflow with five users.',
                              'success_condition': 'At least four finish without assistance.'})
    elif kwargs.get('response_format'):
        if state['mode'] == 'malformed' or state['mode'] == 'partial' and model == 'skeptic':
            return {'content': '{}'}
        scores = [5,1,1,5] if model in ('analyst','inventor') else [4,2,2,4]
        if state['mode'] == 'revised':
            scores = [1, 1, 5, 5]
        data = {}
        for i, key in enumerate(kwargs['response_format']['properties']):
            score = ([5, 1, 1, 5, 3, 3, 2, 2][i % 8] if state['mode'] == 'alignment' else scores[i % 4])
            if state['mode'] == 'robustness':
                score = ([5,3,1,3,4,3,2,1] if model in ('analyst', 'inventor') else [1,3,5,3,3,3,2,1])[i % 8]
            if state['mode'] == 'guaranteed':
                score = [5,5,1,1,3,3,2,2][i % 8]
            if state['mode'] == 'unknown' and key == 'o1_c2':
                score = None
            data[key] = {'score': score, 'reason': 'The current tool saves money [S1:L1].' if key == 'o1_c1' else f'{model.title()} sees a trade-off here; verify this assumption.'}
        content = json.dumps(data)
    elif 'INDEPENDENT PERSPECTIVES (anonymous' in messages[-1]['content']:
        if state['mode'] == 'moderator':
            return None
        content = '## Decision trade-offs\nKeep the current tool if affordability dominates. Building offers flexibility. Test the workflow before investing.'
        if 'DECISION LAB:' not in messages[-1]['content']:
            content = '## Follow-up answer\nCheck the evidence before committing.'
    elif 'FINAL RANKING:' in messages[-1]['content']:
        content = 'Both assessments expose the trade-offs. FINAL RANKING:\n1. Response A\n2. Response B'
    else:
        content = '## Follow-up answer\nCheck the evidence before committing.'
    return {'content': content, 'expert': {**main.resolve_model(model, kwargs.get('overrides')), 'seed': 42}}

main.validate_experts = inventory
main.list_local_models = inventory
council.query_model = query
decision_lab.query_model = query
reality_check.query_model = query
forecasts.query_model = query
real_today = forecasts.today_utc
forecasts.today_utc = lambda: state.get('forecast_today') or real_today()

@main.app.post('/qa/state')
async def configure(payload: dict):
    state.update(payload)
    return state

@main.app.get('/qa/prompts')
async def captured_prompts():
    return prompts

if __name__ == '__main__':
    uvicorn.run(main.app, host='127.0.0.1', port=int(sys.argv[1]) if len(sys.argv) > 1 else 8014, log_level='warning')
