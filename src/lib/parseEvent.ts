import type { SseMessage } from './sse';
import type { StreamErrorCode, StreamEvent } from './protocol';

const ERROR_CODES: readonly StreamErrorCode[] = [
  'unauthorized',
  'quota_exceeded',
  'blocked_input',
  'bad_request',
  'provider_unavailable',
  'internal',
];

const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validate one server event. Anything malformed or unknown returns null, so a
 * newer server can add event types without crashing older app builds.
 */
export function parseStreamEvent(message: SseMessage): StreamEvent | null {
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(message.data);
    if (!parsed || typeof parsed !== 'object') return null;
    data = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  switch (message.event) {
    case 'thread':
      return isString(data.threadId) && isString(data.title)
        ? { type: 'thread', threadId: data.threadId, title: data.title }
        : null;
    case 'delta':
      return isString(data.text) ? { type: 'delta', text: data.text } : null;
    case 'usage':
      return isNumber(data.usedToday) && isNumber(data.dailyLimit)
        ? { type: 'usage', usedToday: data.usedToday, dailyLimit: data.dailyLimit }
        : null;
    case 'done':
      return isString(data.messageId) ? { type: 'done', messageId: data.messageId } : null;
    case 'error': {
      const code = ERROR_CODES.includes(data.code as StreamErrorCode) ? (data.code as StreamErrorCode) : 'internal';
      return { type: 'error', code, message: isString(data.message) ? data.message : 'Something went wrong.' };
    }
    case 'tool': {
      const tool = data.tool as Record<string, unknown> | undefined;
      const input = tool?.input as Record<string, unknown> | undefined;
      if (!tool || !isString(tool.id) || tool.name !== 'create_reminder' || !input || !isString(input.title)) return null;
      const dueAt = isString(input.dueAt) && !Number.isNaN(Date.parse(input.dueAt)) ? input.dueAt : null;
      return { type: 'tool', tool: { id: tool.id, name: 'create_reminder', input: { title: input.title.slice(0, 200), dueAt } } };
    }
    default:
      return null;
  }
}
