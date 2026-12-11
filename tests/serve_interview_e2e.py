"""Real API and storage; deterministic inference for reproducible interview journeys."""
import json
import serve_reality_e2e as fixture
import uvicorn
from backend import interview, council, decision_lab

prompts = []
original = fixture.query

async def query(model, messages, **kwargs):
    prompt = messages[-1]['content']
    prompts.append(prompt)
    if 'COUNCIL INTERVIEW:' in prompt:
        if fixture.state.get('malformed'):
            return {'content': 'invalid json'}
        question = ('How many weeks of runway remain?' if model == 'analyst' else 'Is customer demand observed?')
        if fixture.state.get('no_questions'):
            question = None
        return {'content': json.dumps({'question': question, 'why': 'Short runway favors a pilot; verified demand could justify building.'}),
                'expert': fixture.main.resolve_model(model, kwargs.get('overrides'))}
    if fixture.state.get('inference_fail'):
        return None
    fields = (kwargs.get('response_format') or {}).get('properties', {})
    if 'tradeoffs' in fields:
        return {'content': json.dumps({key: 'Run a pilot with six weeks of runway; demand is unknown.' for key in fields})}
    if 'o1_c1' in fields:
        return {'content': json.dumps({key: {'score': 3, 'reason': 'Six weeks of runway; test demand first.'} for key in fields})}
    if 'COUNCIL INTERVIEW RECORD' in prompt:
        content = ('The interview changes viable scope. FINAL RANKING:\n1. Response A\n2. Response B' if 'FINAL RANKING:' in prompt and 'INDEPENDENT PERSPECTIVES (anonymous' not in prompt else
                   '## Interview-informed recommendation\nWith six weeks of runway, run a concierge pilot. Demand remains unknown; validate it before building.')
        return {'content': content}
    return await original(model, messages, **kwargs)

interview.query_model = query
council.query_model = query
decision_lab.query_model = query

@fixture.main.app.get('/qa/interview-prompts')
async def captured():
    return prompts

if __name__ == '__main__':
    uvicorn.run(fixture.main.app, host='127.0.0.1', port=8021, log_level='warning')
