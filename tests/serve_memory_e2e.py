"""Isolated API/storage for browser QA. Only model inference is substituted."""
import serve_reality_e2e as fixture
import uvicorn
from backend import council, stress_test, reality_check, providers

prompts = []
original = fixture.query

async def query(model, messages, **kwargs):
    prompts.append(messages[-1]['content'])
    result = await original(model, messages, **kwargs)
    if result and 'COUNCIL MEMORY' in messages[-1]['content'] and 'FINAL RANKING:' not in result['content']:
        result['content'] += '\n\nLesson considered: Pilot first. It applies to untested onboarding; verify it with a new pilot.'
    return result

for module in (council, stress_test, reality_check, providers):
    module.query_model = query

@fixture.main.app.get('/qa/prompts')
async def captured():
    return prompts

if __name__ == '__main__':
    uvicorn.run(fixture.main.app, host='127.0.0.1', port=8016, log_level='warning')
