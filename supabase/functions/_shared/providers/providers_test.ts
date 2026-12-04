import { deepStrictEqual as assertEquals, rejects as assertRejects } from 'node:assert/strict';

import { anthropicProvider } from './anthropic.ts';
import { openAiCompatibleProvider } from './openai.ts';
import { ProviderError, type ProviderEvent, type ProviderRequest } from './types.ts';

const REQUEST: ProviderRequest = { system: 's', messages: [{ role: 'user', content: 'hi' }], tools: [], maxTokens: 64 };

/** A fetch that streams `body` back in awkward 7-byte chunks, to exercise the parser. */
function fakeFetch(body: string, status = 200): typeof fetch {
  return (() => {
    const bytes = new TextEncoder().encode(body);
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
        c.close();
      },
    });
    return Promise.resolve(new Response(status === 200 ? stream : body, { status }));
  }) as typeof fetch;
}

async function collect(gen: AsyncGenerator<ProviderEvent>) {
  const out: ProviderEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

Deno.test('anthropic: text, tool input split across deltas, and usage', async () => {
  const body = [
    sse('message_start', { type: 'message_start', message: { usage: { input_tokens: 25, output_tokens: 1 } } }),
    sse('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    sse('ping', { type: 'ping' }),
    sse('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } }),
    sse('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '!' } }),
    sse('content_block_stop', { type: 'content_block_stop', index: 0 }),
    sse('content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'create_reminder', input: {} } }),
    sse('content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"title": "Call ' } }),
    sse('content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: 'mom"}' } }),
    sse('content_block_stop', { type: 'content_block_stop', index: 1 }),
    sse('message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 15 } }),
    sse('message_stop', { type: 'message_stop' }),
  ].join('');

  const provider = anthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: fakeFetch(body) });
  assertEquals(await collect(provider.stream(REQUEST, new AbortController().signal)), [
    { type: 'usage', inputTokens: 25 },
    { type: 'text', text: 'Hello' },
    { type: 'text', text: '!' },
    { type: 'tool_call', id: 'toolu_1', name: 'create_reminder', input: { title: 'Call mom' } },
    { type: 'usage', outputTokens: 15 },
  ]);
});

Deno.test('anthropic: a mid-stream overloaded error becomes a retryable ProviderError', async () => {
  const body = sse('error', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
  const provider = anthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: fakeFetch(body) });
  await assertRejects(collect(provider.stream(REQUEST, new AbortController().signal)), (e: unknown) => e instanceof ProviderError && e.retryable && e.status === 529);
});

Deno.test('anthropic: HTTP 429 is retryable, 400 is not', async () => {
  for (const [status, retryable] of [[429, true], [400, false]] as const) {
    const provider = anthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: fakeFetch('{"error":{}}', status) });
    await assertRejects(collect(provider.stream(REQUEST, new AbortController().signal)), (e: unknown) => e instanceof ProviderError && e.retryable === retryable);
  }
});

Deno.test('openai-compatible: text, tool call fragments and usage', async () => {
  const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
  const body = [
    chunk({ choices: [{ delta: { role: 'assistant', content: 'Hi' } }] }),
    chunk({ choices: [{ delta: { content: ' there' } }] }),
    chunk({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'create_reminder', arguments: '{"title":' } }] } }] }),
    chunk({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"Dentist"}' } }] } }] }),
    chunk({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }),
    chunk({ choices: [], usage: { prompt_tokens: 30, completion_tokens: 9 } }),
    'data: [DONE]\n\n',
  ].join('');

  const provider = openAiCompatibleProvider({ apiKey: 'k', model: 'm', fetchImpl: fakeFetch(body) });
  assertEquals(await collect(provider.stream(REQUEST, new AbortController().signal)), [
    { type: 'text', text: 'Hi' },
    { type: 'text', text: ' there' },
    { type: 'tool_call', id: 'call_1', name: 'create_reminder', input: { title: 'Dentist' } },
    { type: 'usage', inputTokens: 30, outputTokens: 9 },
  ]);
});
