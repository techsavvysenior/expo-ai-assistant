import { fetch } from 'expo/fetch';

import { config } from '../config';
import { parseStreamEvent } from '../parseEvent';
import type { StreamErrorCode } from '../protocol';
import { SseParser } from '../sse';
import { getSupabase } from '../supabase';
import type { ChatTransport } from './types';

const STATUS_TO_CODE: Record<number, StreamErrorCode> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'unauthorized',
  422: 'blocked_input',
  429: 'quota_exceeded',
  502: 'provider_unavailable',
  503: 'provider_unavailable',
  504: 'provider_unavailable',
};

/**
 * Streams a reply from the `chat` Edge Function.
 *
 * Uses `expo/fetch`, which exposes the response body as a ReadableStream on
 * iOS, Android and web. React Native's default fetch buffers the whole body,
 * which would make streaming impossible.
 */
export const supabaseTransport: ChatTransport = {
  async stream(request, { signal, onEvent }) {
    const { data } = await getSupabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      onEvent({ type: 'error', code: 'unauthorized', message: 'Your session expired. Sign in again.' });
      return;
    }

    let response: Response;
    try {
      response = (await fetch(`${config.supabaseUrl}/functions/v1/chat`, {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: config.supabasePublishableKey,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(request),
      })) as unknown as Response;
    } catch {
      if (signal.aborted) return;
      onEvent({ type: 'error', code: 'provider_unavailable', message: 'No connection. Check your internet and try again.' });
      return;
    }

    if (!response.ok || !response.body) {
      const body = (await response.json().catch(() => null)) as { code?: StreamErrorCode; message?: string } | null;
      onEvent({
        type: 'error',
        code: body?.code ?? STATUS_TO_CODE[response.status] ?? 'internal',
        message: body?.message ?? 'The assistant could not answer right now.',
      });
      return;
    }

    const parser = new SseParser();
    const reader = response.body.getReader();
    let finished = false;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        const messages = done ? parser.end() : parser.pushBytes(value);
        for (const message of messages) {
          const event = parseStreamEvent(message);
          if (!event) continue;
          if (event.type === 'done' || event.type === 'error') finished = true;
          onEvent(event);
        }
        if (done) break;
      }
    } catch {
      if (signal.aborted) return;
    } finally {
      reader.releaseLock();
    }

    if (!finished && !signal.aborted) {
      onEvent({ type: 'error', code: 'provider_unavailable', message: 'The connection dropped before the reply finished.' });
    }
  },
};
