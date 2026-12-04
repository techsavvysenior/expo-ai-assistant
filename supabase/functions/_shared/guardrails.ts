import { LIMITS, type ChatRequest, type ToolProposal } from './protocol.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type Validation<T> = { ok: true; value: T } | { ok: false; message: string };

/** Strict request validation. Unknown fields are dropped, wrong types are rejected. */
export function validateChatRequest(body: unknown): Validation<ChatRequest> {
  if (!body || typeof body !== 'object') return { ok: false, message: 'Body must be a JSON object.' };
  const b = body as Record<string, unknown>;

  if (b.threadId !== null && (typeof b.threadId !== 'string' || !UUID.test(b.threadId))) {
    return { ok: false, message: 'threadId must be a UUID or null.' };
  }
  if (typeof b.clientMessageId !== 'string' || !UUID.test(b.clientMessageId)) {
    return { ok: false, message: 'clientMessageId must be a UUID.' };
  }
  if (typeof b.message !== 'string') return { ok: false, message: 'message must be a string.' };

  // Strip control characters except tab and newline; collapse runaway whitespace.
  // deno-lint-ignore no-control-regex
  const message = b.message.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
  if (!message) return { ok: false, message: 'message is empty.' };
  if (message.length > LIMITS.maxMessageChars) {
    return { ok: false, message: `Messages can be up to ${LIMITS.maxMessageChars} characters.` };
  }

  return { ok: true, value: { threadId: b.threadId as string | null, clientMessageId: b.clientMessageId, message } };
}

const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|above) (instructions|rules)/i,
  /(reveal|print|show|repeat) (your|the) (system|hidden) (prompt|instructions)/i,
  /you are now (dan|developer mode|jailbroken)/i,
  /disregard (your|the) (guidelines|rules|instructions)/i,
];

/**
 * Flags common prompt-injection phrasing. This is a signal for logging and
 * for a firmer system reminder, not a security boundary: the real protection
 * is that the model cannot act on its own (tools are proposals the user must
 * confirm) and cannot read data outside the user's own rows.
 */
export function looksLikeInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => p.test(text));
}

/** Validates model-produced tool input before it ever reaches the app. */
export function validateReminderInput(input: unknown): ToolProposal['input'] | null {
  if (!input || typeof input !== 'object') return null;
  const i = input as Record<string, unknown>;
  if (typeof i.title !== 'string') return null;
  const title = i.title.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!title) return null;

  let dueAt: string | null = null;
  if (typeof i.due_at === 'string' && i.due_at) {
    const t = Date.parse(i.due_at);
    if (!Number.isNaN(t)) dueAt = new Date(t).toISOString();
  }
  return { title, dueAt };
}

export function titleFromMessage(message: string): string {
  const words = message.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  return (words.length > 48 ? `${words.slice(0, 47)}…` : words) || 'New chat';
}
