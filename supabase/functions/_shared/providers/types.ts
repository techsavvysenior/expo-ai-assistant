/** Provider-neutral shapes. The chat handler never sees a vendor format. */

export interface ProviderMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the tool input. */
  inputSchema: Record<string, unknown>;
}

export interface ProviderRequest {
  system: string;
  messages: ProviderMessage[];
  tools: ToolDefinition[];
  maxTokens: number;
}

export type ProviderEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: unknown }
  | { type: 'usage'; inputTokens?: number; outputTokens?: number };

export interface ChatProvider {
  readonly name: string;
  stream(request: ProviderRequest, signal: AbortSignal): AsyncGenerator<ProviderEvent>;
}

/** A failure the user should see as "try again", such as rate limits or overload. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export const isRetryableStatus = (status: number) => status === 408 || status === 409 || status === 429 || status >= 500;
