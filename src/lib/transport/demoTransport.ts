import { demoStore } from '../data/demoStore';
import { newId } from '../id';
import type { ChatTransport } from './types';
import { chunkForStreaming, demoReply } from './demoBrain';

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

export const titleFrom = (message: string) => {
  const words = message.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  return words.length > 48 ? `${words.slice(0, 47)}…` : words || 'New chat';
};

/**
 * Local stand-in for the Edge Function. Emits the same events in the same
 * order (thread, usage, delta..., tool, done), so every screen behaves the
 * same in demo mode and against the real backend.
 */
export const demoTransport: ChatTransport = {
  async stream(request, { signal, onEvent }) {
    await sleep(350, signal);
    if (signal.aborted) return;

    const usage = demoStore.consumeQuota();
    if (!usage) {
      onEvent({ type: 'error', code: 'quota_exceeded', message: "You've used today's demo messages. The allowance resets at midnight." });
      return;
    }

    if (!request.threadId) {
      onEvent({ type: 'thread', threadId: newId(), title: titleFrom(request.message) });
    }
    onEvent({ type: 'usage', ...usage });

    const reply = demoReply(request.message);
    for (const chunk of chunkForStreaming(reply.text)) {
      await sleep(18 + Math.random() * 40, signal);
      if (signal.aborted) return;
      onEvent({ type: 'delta', text: chunk });
    }

    if (reply.fail) {
      await sleep(300, signal);
      if (!signal.aborted) {
        onEvent({ type: 'error', code: 'provider_unavailable', message: 'The model is busy right now. Try again in a moment.' });
      }
      return;
    }

    if (reply.tool) {
      onEvent({ type: 'tool', tool: { id: newId(), name: 'create_reminder', input: reply.tool } });
    }
    onEvent({ type: 'done', messageId: newId() });
  },
};
