"""Isolated browser harness; production routes/storage/UI, controlled inference."""
import sys
import uuid
import uvicorn
from serve_decision_e2e import main, storage
from test_backtest import record


@main.app.post('/qa/backtest-fixture')
async def seed():
    conversation = storage.create_conversation(str(uuid.uuid4()))
    conversation['title'] = 'Backtest audit'
    conversation['messages'] = [{'role': 'user', 'content': 'Evaluate our pilot.'},
        {'role': 'assistant', 'stage1': [], 'stage2': [], 'stage3': {'response': 'Check the completion log.'}, 'metadata': {}}]
    conversation['forecasts'] = [record('one', 'yes'), record('two', 'no', 20, 80, seed=100),
        record('changed', 'yes', 90, 20, version=2), record('open', None), record('void', 'void')]
    for forecast in conversation['forecasts']:
        forecast.update(source_index=1, client_id=str(uuid.uuid4()), baseline={'answer': conversation['messages'][1], 'user_reports': conversation['messages'][:1]})
        forecast['round'].update(models=['analyst', 'skeptic'], created_at='2025-01-02', expert_settings={})
    storage.save_conversation(conversation)
    return {'id': conversation['id']}


if __name__ == '__main__':
    uvicorn.run(main.app, host='127.0.0.1', port=int(sys.argv[1]), log_level='warning')
