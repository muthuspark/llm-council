"""Temporary API for path browser QA, substituting inventory and inference only."""
import serve_reality_e2e as fixture
import uvicorn
from backend import council, providers

prompts = []
original = fixture.query

async def query(model, messages, **kwargs):
    prompt = messages[-1]['content']
    prompts.append(prompt)
    if 'ALTERNATIVE PATH REVIEW' in prompt:
        content = ('Compare assumptions, not votes. FINAL RANKING:\n1. Response A\n2. Response B'
                   if 'FINAL RANKING:' in prompt and 'INDEPENDENT PERSPECTIVES (anonymous' not in prompt else
                   '## Paths reconciled\nThe small-team path fits the no-growth assumption. The original pilot path tests demand. Run a pilot before committing; measure completion to choose between the paths.')
        result = await original(model, messages, **kwargs)
        return {**result, 'content': content}
    return await original(model, messages, **kwargs)

council.query_model = query
providers.query_model = query

@fixture.main.app.get('/qa/prompts')
async def captured():
    return prompts

if __name__ == '__main__':
    uvicorn.run(fixture.main.app, host='127.0.0.1', port=8018, log_level='warning')
