import { SseParser } from '../sse.ts';
import { isRetryableStatus, ProviderError, type ChatProvider, type ProviderEvent, type ProviderRequest } from './types.ts';

interface Options {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Anthropic Messages API with `stream: true`.
 * Text arrives as `text_delta`; tool input arrives as `input_json_delta`
 * fragments that are only valid JSON once the block stops.
 */
export function anthropicProvider({ apiKey, model, baseUrl = 'https://api.anthropic.com', fetchImpl = fetch }: Options): ChatProvider {
  return {
    name: `anthropic:${model}`,
    async *stream(request: ProviderRequest, signal: AbortSignal): AsyncGenerator<ProviderEvent> {
      const response = await fetchImpl(`${baseUrl}/v1/messages`, {
        method: 'POST',
        signal,
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: request.maxTokens,
          stream: true,
          system: request.system,
          messages: request.messages,
          tools: request.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })),
        }),
      });

      if (!response.ok || !response.body) {
        const detail = await response.text().catch(() => '');
        throw new ProviderError(`Anthropic ${response.status}: ${detail.slice(0, 300)}`, response.status, isRetryableStatus(response.status));
      }

      const tools = new Map<number, { id: string; name: string; json: string }>();
      const parser = new SseParser();
      const reader = response.body.getReader();

      try {
        for (;;) {
          const { value, done } = await reader.read();
          for (const message of done ? parser.end() : parser.pushBytes(value)) {
            // deno-lint-ignore no-explicit-any
            let data: any;
            try {
              data = JSON.parse(message.data);
            } catch {
              continue;
            }

            switch (data.type) {
              case 'message_start':
                yield { type: 'usage', inputTokens: data.message?.usage?.input_tokens };
                break;
              case 'content_block_start':
                if (data.content_block?.type === 'tool_use') {
                  tools.set(data.index, { id: data.content_block.id, name: data.content_block.name, json: '' });
                }
                break;
              case 'content_block_delta':
                if (data.delta?.type === 'text_delta' && data.delta.text) yield { type: 'text', text: data.delta.text };
                else if (data.delta?.type === 'input_json_delta') {
                  const tool = tools.get(data.index);
                  if (tool) tool.json += data.delta.partial_json ?? '';
                }
                break;
              case 'content_block_stop': {
                const tool = tools.get(data.index);
                if (tool) {
                  tools.delete(data.index);
                  let input: unknown = {};
                  try {
                    input = tool.json ? JSON.parse(tool.json) : {};
                  } catch {
                    input = null; // Rejected later by the tool validator.
                  }
                  yield { type: 'tool_call', id: tool.id, name: tool.name, input };
                }
                break;
              }
              case 'message_delta':
                if (data.usage?.output_tokens !== undefined) yield { type: 'usage', outputTokens: data.usage.output_tokens };
                break;
              case 'error': {
                const kind = data.error?.type ?? 'error';
                throw new ProviderError(`Anthropic stream error: ${kind}`, kind === 'overloaded_error' ? 529 : 500, true);
              }
              // `ping`, `message_stop` and future event types need no action.
            }
          }
          if (done) break;
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
}
