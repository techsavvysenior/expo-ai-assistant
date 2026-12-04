import type { StreamErrorCode, ToolProposal } from '@/lib/protocol';
import { RETRYABLE_ERRORS } from '@/lib/protocol';

export type MessageStatus = 'sending' | 'streaming' | 'done' | 'failed' | 'stopped';
export type ToolState = 'pending' | 'saving' | 'accepted' | 'declined';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  status: MessageStatus;
  createdAt: number;
  error?: { code: StreamErrorCode; message: string; retryable: boolean };
  tool?: ToolProposal & { state: ToolState };
}

export interface ChatState {
  threadId: string | null;
  title: string | null;
  messages: UiMessage[];
  usage: { usedToday: number; dailyLimit: number } | null;
  /** Id of the assistant message currently streaming, if any. */
  activeId: string | null;
}

export type ChatAction =
  | { type: 'hydrate'; threadId: string; title: string; messages: UiMessage[] }
  | { type: 'send'; userId: string; assistantId: string; text: string; at: number }
  | { type: 'thread'; threadId: string; title: string }
  | { type: 'delta'; id: string; text: string }
  | { type: 'tool'; id: string; tool: ToolProposal }
  | { type: 'tool_state'; id: string; state: ToolState }
  | { type: 'usage'; usedToday: number; dailyLimit: number }
  | { type: 'done'; id: string }
  | { type: 'fail'; id: string; code: StreamErrorCode; message: string }
  | { type: 'stop'; id: string }
  | { type: 'retry'; assistantId: string; at: number };

export const initialChatState: ChatState = {
  threadId: null,
  title: null,
  messages: [],
  usage: null,
  activeId: null,
};

const update = (messages: UiMessage[], id: string, fn: (m: UiMessage) => UiMessage) =>
  messages.map((m) => (m.id === id ? fn(m) : m));

/**
 * Pure state machine for one conversation. Every transition is covered by
 * `chatReducer.test.ts`. Late events for a message that already finished
 * (for example a delta after the user pressed Stop) are ignored.
 */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'hydrate':
      return { ...initialChatState, threadId: action.threadId, title: action.title, messages: action.messages };

    case 'send': {
      if (state.activeId) return state;
      const user: UiMessage = { id: action.userId, role: 'user', text: action.text, status: 'done', createdAt: action.at };
      const assistant: UiMessage = { id: action.assistantId, role: 'assistant', text: '', status: 'sending', createdAt: action.at + 1 };
      return { ...state, messages: [...state.messages, user, assistant], activeId: action.assistantId };
    }

    case 'thread':
      return { ...state, threadId: action.threadId, title: action.title };

    case 'delta':
      if (state.activeId !== action.id) return state;
      return {
        ...state,
        messages: update(state.messages, action.id, (m) => ({ ...m, text: m.text + action.text, status: 'streaming' })),
      };

    case 'tool':
      if (state.activeId !== action.id) return state;
      return {
        ...state,
        messages: update(state.messages, action.id, (m) => ({ ...m, tool: { ...action.tool, state: 'pending' } })),
      };

    case 'tool_state':
      return {
        ...state,
        messages: update(state.messages, action.id, (m) => (m.tool ? { ...m, tool: { ...m.tool, state: action.state } } : m)),
      };

    case 'usage':
      return { ...state, usage: { usedToday: action.usedToday, dailyLimit: action.dailyLimit } };

    case 'done':
      if (state.activeId !== action.id) return state;
      return { ...state, activeId: null, messages: update(state.messages, action.id, (m) => ({ ...m, status: 'done' })) };

    case 'fail':
      if (state.activeId !== action.id) return state;
      return {
        ...state,
        activeId: null,
        messages: update(state.messages, action.id, (m) => ({
          ...m,
          status: 'failed',
          error: { code: action.code, message: action.message, retryable: RETRYABLE_ERRORS.includes(action.code) },
        })),
      };

    case 'stop':
      if (state.activeId !== action.id) return state;
      return { ...state, activeId: null, messages: update(state.messages, action.id, (m) => ({ ...m, status: 'stopped' })) };

    case 'retry': {
      if (state.activeId) return state;
      const target = state.messages.find((m) => m.id === action.assistantId);
      if (!target || (target.status !== 'failed' && target.status !== 'stopped')) return state;
      return {
        ...state,
        activeId: target.id,
        messages: update(state.messages, target.id, (m) => ({
          ...m,
          text: '',
          status: 'sending',
          error: undefined,
          tool: undefined,
          createdAt: action.at,
        })),
      };
    }
  }
}

/** The user message that an assistant reply answers. Used when retrying. */
export function promptFor(messages: UiMessage[], assistantId: string): UiMessage | undefined {
  const index = messages.findIndex((m) => m.id === assistantId);
  for (let i = index - 1; i >= 0; i--) {
    if (messages[i]!.role === 'user') return messages[i];
  }
  return undefined;
}
