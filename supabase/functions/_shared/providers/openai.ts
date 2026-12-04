import { SseParser } from '../sse.ts';
import { isRetryableStatus, ProviderError, type ChatProvider, type ProviderEvent, type ProviderRequest } from './types.ts';

interface Options {
  apiKey: string;
  model: string;
  /** Any OpenAI-compatible Chat Completions endpoint (OpenAI, Azure OpenAI, OpenRouter, Groq, local servers). */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * OpenAI-compatible Chat Completions with `stream: true`.
 * Tool calls stream as `delta.tool_calls[]` fragments keyed by `index`;
 * the arguments string is complete when the choice finishes.
 */
export function openAiCompatibleProvider({ apiKey, model, baseUrl = 'https://api.openai.com/v1', fetchImpl = fetch }: Options): ChatProvider {
  return {
    name: `openai-compatible:${model}`,
    async *stream(request: ProviderRequest, signal: AbortSignal): AsyncGenerator<ProviderEvent> {
      const response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: request.maxTokens,
          messages: [{ role: 'system', content: request.system }, ...request.messages],
          tools: request.tools.map((t) => ({
            type: 'function',
            function: { name: t.name, description: t.description, parameters: t.inputSchema },
          })),
        }),
      });

      if (!response.ok || !response.body) {
        const detail = await response.text().catch(() => '');
        throw new ProviderError(`OpenAI-compatible ${response.status}: ${detail.slice(0, 300)}`, response.status, isRetryableStatus(response.status));
      }

      const calls = new Map<number, { id: string; name: string; args: string }>();
      const flushCalls = function* (): Generator<ProviderEvent> {
        for (const call of calls.values()) {
          let input: unknown = null;
          try {
            input = call.args ? JSON.parse(call.args) : {};
          } catch {
            // Rejected later by the tool validator.
          }
          yield { type: 'tool_call', id: call.id, name: call.name, input };
        }
        calls.clear();
      };

      const parser = new SseParser();
      const reader = response.body.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          for (const message of done ? parser.end() : parser.pushBytes(value)) {
            if (message.data === '[DONE]') continue;
            // deno-lint-ignore no-explicit-any
            let chunk: any;
            try {
              chunk = JSON.parse(message.data);
            } catch {
              continue;
            }
            if (chunk.error) throw new ProviderError(`OpenAI-compatible stream error: ${chunk.error.message ?? 'unknown'}`, 500, true);

            const choice = chunk.choices?.[0];
            if (choice?.delta?.content) yield { type: 'text', text: choice.delta.content };
            for (const part of choice?.delta?.tool_calls ?? []) {
              const call = calls.get(part.index) ?? { id: part.id ?? `call_${part.index}`, name: '', args: '' };
              if (part.id) call.id = part.id;
              if (part.function?.name) call.name += part.function.name;
              if (part.function?.arguments) call.args += part.function.arguments;
              calls.set(part.index, call);
            }
            if (choice?.finish_reason) yield* flushCalls();
            if (chunk.usage) {
              yield { type: 'usage', inputTokens: chunk.usage.prompt_tokens, outputTokens: chunk.usage.completion_tokens };
            }
          }
          if (done) break;
        }
        yield* flushCalls();
      } finally {
        reader.releaseLock();
      }
    },
  };
}
