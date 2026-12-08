import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from './api.js';

function mockStream(parts) {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(parts);
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      // Byte-sized chunks split both JSON records and multibyte Unicode.
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }));
}

test('preserves events and Unicode across network chunk boundaries', async () => {
  mockStream('data: {"type":"stage1_complete","data":"café"}\n\ndata: {"type":"complete"}\n\n');
  const events = [];
  await api.sendMessageStream('id', 'hello', (_type, event) => events.push(event));
  assert.equal(events[0].data, 'café');
  assert.equal(events[1].type, 'complete');
});

test('surfaces local inference failures', async () => {
  mockStream('data: {"type":"error","message":"Check local Ollama"}\n\n');
  await assert.rejects(api.sendMessageStream('id', 'hello', () => {}), /Check local Ollama/);
});

test('rejects truncated streams', async () => {
  mockStream('data: {"type":"stage1_start"}\n\n');
  await assert.rejects(api.sendMessageStream('id', 'hello', () => {}), /Connection closed/);
});

test('shows configuration errors returned before streaming starts', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Start local Ollama' }), { status: 503 });
  await assert.rejects(api.sendMessageStream('id', 'hello', () => {}), /Start local Ollama/);
});
