/**
 * Wire protocol between the app and the `chat` Edge Function.
 *
 * The function answers a chat request with a `text/event-stream` body. Every
 * event has a name and a JSON payload. The app never talks to the model
 * provider directly, so the provider can change without an app release.
 *
 * KEEP IN SYNC with `supabase/functions/_shared/protocol.ts`.
 * `src/lib/protocol.sync.test.ts` fails the build if the two files drift.
 */

export type ChatRole = 'user' | 'assistant';

export interface ChatRequest {
  /** Existing thread id, or null to start a new thread. */
  threadId: string | null;
  /** The user's new message. History is loaded on the server. */
  message: string;
  /** Client generated id, used to make retries idempotent. */
  clientMessageId: string;
}

/** A tool the model asked to run. The app must ask the user before running it. */
export interface ToolProposal {
  id: string;
  name: 'create_reminder';
  input: { title: string; dueAt: string | null };
}

export type StreamEvent =
  | { type: 'thread'; threadId: string; title: string }
  | { type: 'delta'; text: string }
  | { type: 'tool'; tool: ToolProposal }
  | { type: 'usage'; usedToday: number; dailyLimit: number }
  | { type: 'done'; messageId: string }
  | { type: 'error'; code: StreamErrorCode; message: string };

export type StreamErrorCode =
  | 'unauthorized'
  | 'quota_exceeded'
  | 'blocked_input'
  | 'bad_request'
  | 'provider_unavailable'
  | 'internal';

/** Error codes the user can fix by trying again later. */
export const RETRYABLE_ERRORS: readonly StreamErrorCode[] = ['provider_unavailable', 'internal'];

export const LIMITS = {
  /** Longest message a user can send, in characters. */
  maxMessageChars: 4000,
  /** How many earlier messages the server sends to the model. */
  historyWindow: 20,
} as const;
