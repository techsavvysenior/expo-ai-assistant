import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { isDemo } from '@/lib/config';
import { demoStore } from '@/lib/data/demoStore';
import { newId } from '@/lib/id';
import { LIMITS, type StreamEvent } from '@/lib/protocol';
import { repository, transport } from '@/lib/services';
import { chatReducer, initialChatState, promptFor, type ChatState } from './chatReducer';

const tap = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
  if (Platform.OS !== 'web') void Haptics.impactAsync(style);
};

export interface UseChat {
  state: ChatState;
  loading: boolean;
  loadError: string | null;
  send: (text: string) => void;
  stop: () => void;
  retry: (assistantId: string) => void;
  resolveTool: (assistantId: string, accept: boolean) => Promise<void>;
}

/**
 * Owns one conversation: loading history, streaming replies, stop, retry
 * and tool confirmation. Screens render `state` and call the actions.
 */
export function useChat(threadId: string | null, onThreadCreated?: (id: string) => void): UseChat {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  // Event handlers read the latest state through this ref.
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });

  const abortRef = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(Boolean(threadId));
  const [loadError, setLoadError] = useState<string | null>(null);

  // Load an existing conversation once.
  useEffect(() => {
    if (!threadId || stateRef.current.threadId === threadId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    repository
      .loadThread(threadId)
      .then(({ title, messages }) => {
        if (!cancelled) dispatch({ type: 'hydrate', threadId, title, messages });
      })
      .catch((e: Error) => !cancelled && setLoadError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [threadId, setLoading, setLoadError]);

  // Cancel an in-flight reply when the screen unmounts.
  useEffect(() => () => abortRef.current?.abort(), []);

  // Demo mode keeps chats on the device. Save a turn whenever a reply
  // finishes, fails or is stopped, using the state after that transition.
  const previousActive = useRef<string | null>(null);
  useEffect(() => {
    const finished = previousActive.current;
    previousActive.current = state.activeId;
    if (!isDemo || !finished || state.activeId === finished || !state.threadId) return;
    const assistant = state.messages.find((m) => m.id === finished);
    const user = assistant && promptFor(state.messages, finished);
    if (assistant && user) demoStore.saveTurn(state.threadId, state.title ?? 'New chat', user, assistant);
  }, [state]);

  const run = useCallback(
    (assistantId: string, text: string, clientMessageId: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      let firstToken = true;

      const onEvent = (event: StreamEvent) => {
        if (controller.signal.aborted) return;
        switch (event.type) {
          case 'thread':
            dispatch({ type: 'thread', threadId: event.threadId, title: event.title });
            onThreadCreated?.(event.threadId);
            break;
          case 'delta':
            if (firstToken) {
              firstToken = false;
              tap(Haptics.ImpactFeedbackStyle.Soft);
            }
            dispatch({ type: 'delta', id: assistantId, text: event.text });
            break;
          case 'tool':
            dispatch({ type: 'tool', id: assistantId, tool: event.tool });
            break;
          case 'usage':
            dispatch({ type: 'usage', usedToday: event.usedToday, dailyLimit: event.dailyLimit });
            break;
          case 'done':
            dispatch({ type: 'done', id: assistantId });
            break;
          case 'error':
            dispatch({ type: 'fail', id: assistantId, code: event.code, message: event.message });
            if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
            break;
        }
      };

      transport
        .stream({ threadId: stateRef.current.threadId, message: text, clientMessageId }, { signal: controller.signal, onEvent })
        .catch(() => onEvent({ type: 'error', code: 'internal', message: 'Something went wrong. Try again.' }));
    },
    [onThreadCreated],
  );

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim().slice(0, LIMITS.maxMessageChars);
      if (!text || stateRef.current.activeId) return;
      const userId = newId();
      const assistantId = newId();
      tap();
      dispatch({ type: 'send', userId, assistantId, text, at: Date.now() });
      run(assistantId, text, userId);
    },
    [run],
  );

  const stop = useCallback(() => {
    const id = stateRef.current.activeId;
    if (!id) return;
    abortRef.current?.abort();
    dispatch({ type: 'stop', id });
    tap();
  }, []);

  const retry = useCallback(
    (assistantId: string) => {
      const prompt = promptFor(stateRef.current.messages, assistantId);
      if (!prompt || stateRef.current.activeId) return;
      dispatch({ type: 'retry', assistantId, at: Date.now() });
      run(assistantId, prompt.text, prompt.id);
    },
    [run],
  );

  const resolveTool = useCallback(async (assistantId: string, accept: boolean) => {
    const message = stateRef.current.messages.find((m) => m.id === assistantId);
    if (!message?.tool || message.tool.state !== 'pending') return;
    if (!accept) {
      dispatch({ type: 'tool_state', id: assistantId, state: 'declined' });
      return;
    }
    dispatch({ type: 'tool_state', id: assistantId, state: 'saving' });
    try {
      await repository.saveReminder({
        threadId: stateRef.current.threadId,
        title: message.tool.input.title,
        dueAt: message.tool.input.dueAt,
      });
      dispatch({ type: 'tool_state', id: assistantId, state: 'accepted' });
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      dispatch({ type: 'tool_state', id: assistantId, state: 'pending' });
    }
  }, []);

  return { state, loading, loadError, send, stop, retry, resolveTool };
}
