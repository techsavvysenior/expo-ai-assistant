import type { ChatRequest, StreamEvent } from '../protocol';

export interface StreamOptions {
  signal: AbortSignal;
  onEvent: (event: StreamEvent) => void;
}

/** Sends one chat turn and reports server events until the reply ends. */
export interface ChatTransport {
  stream(request: ChatRequest, options: StreamOptions): Promise<void>;
}
