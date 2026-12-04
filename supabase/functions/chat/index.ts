/**
 * POST /functions/v1/chat
 *
 * Auth: a signed-in user's JWT (checked by the platform and by withSupabase).
 * Body: ChatRequest (see _shared/protocol.ts). Response: text/event-stream.
 *
 * Secrets: AI_PROVIDER and the matching API key, see _shared/providers/index.ts.
 */
import { withSupabase } from 'npm:@supabase/server@1';

import { providerFromEnv } from '../_shared/providers/index.ts';
import type { ProviderMessage } from '../_shared/providers/types.ts';
import { normalizeHistory } from '../_shared/history.ts';
import { handleChat, type ChatDeps } from './handler.ts';

const provider = providerFromEnv();

export default {
  fetch: withSupabase({ auth: 'user' }, (req, ctx) => {
    const userId = ctx.userClaims!.id;
    // Writes use the admin client so users cannot forge messages or skip the
    // quota. Every query below is filtered by userId explicitly for that reason.
    const admin = ctx.supabaseAdmin;

    const deps: ChatDeps = {
      userId,
      provider,
      now: () => new Date(),
      log: (event, data) => console.log(JSON.stringify({ event, ...data })),
      db: {
        async consumeQuota() {
          const { data, error } = await admin.rpc('consume_quota', { p_user: userId });
          if (error) throw error;
          if (data === null) return null;
          const { data: limit } = await admin.rpc('daily_message_limit');
          return { usedToday: data as number, dailyLimit: (limit as number) ?? 0 };
        },
        async refundQuota() {
          await admin.rpc('refund_quota', { p_user: userId });
        },
        async ensureThread(threadId, title) {
          if (threadId) {
            const { data } = await admin.from('threads').select('id, title').eq('id', threadId).eq('user_id', userId).maybeSingle();
            return data ? { id: data.id, title: data.title, created: false } : null;
          }
          const { data, error } = await admin.from('threads').insert({ user_id: userId, title }).select('id, title').single();
          if (error) throw error;
          return { id: data.id, title: data.title, created: true };
        },
        async insertUserMessage(threadId, clientMessageId, content) {
          const { error } = await admin
            .from('messages')
            .upsert(
              { thread_id: threadId, user_id: userId, role: 'user', content, client_message_id: clientMessageId },
              { onConflict: 'thread_id,client_message_id', ignoreDuplicates: true },
            );
          if (error) throw error;
        },
        async loadHistory(threadId, limit) {
          const { data, error } = await admin
            .from('messages')
            .select('role, content')
            .eq('thread_id', threadId)
            .eq('user_id', userId)
            .neq('content', '')
            .order('created_at', { ascending: false })
            .limit(limit);
          if (error) throw error;
          return normalizeHistory((data ?? []).reverse() as ProviderMessage[]);
        },
        async insertAssistantMessage(threadId, content, status, usage) {
          const { data, error } = await admin
            .from('messages')
            .insert({
              thread_id: threadId,
              user_id: userId,
              role: 'assistant',
              content,
              status,
              input_tokens: usage.inputTokens ?? null,
              output_tokens: usage.outputTokens ?? null,
            })
            .select('id')
            .single();
          if (error) throw error;
          return data.id as string;
        },
      },
    };

    return handleChat(req, deps);
  }),
};
