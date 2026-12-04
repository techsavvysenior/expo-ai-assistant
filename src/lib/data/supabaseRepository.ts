import type { UiMessage } from '@/features/chat/chatReducer';
import { getSupabase } from '../supabase';
import type { ChatRepository, Reminder } from './types';

interface MessageRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'done' | 'stopped' | 'failed';
  created_at: string;
}

const toUi = (row: MessageRow): UiMessage => ({
  id: row.id,
  role: row.role,
  text: row.content,
  status: row.status,
  createdAt: Date.parse(row.created_at),
});

const raise = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

/**
 * Reads go straight to Postgres with the signed-in user's token, so Row Level
 * Security (see `supabase/migrations`) decides what each user can see. Writes
 * of chat messages happen only inside the Edge Function.
 */
export const supabaseRepository: ChatRepository = {
  async listThreads() {
    const { data, error } = await getSupabase()
      .from('threads')
      .select('id, title, preview, updated_at')
      .order('updated_at', { ascending: false })
      .limit(100);
    raise(error);
    return (data ?? []).map((t) => ({
      id: t.id as string,
      title: t.title as string,
      preview: (t.preview as string | null) ?? '',
      updatedAt: Date.parse(t.updated_at as string),
    }));
  },

  async loadThread(id) {
    const supabase = getSupabase();
    const [thread, messages] = await Promise.all([
      supabase.from('threads').select('title').eq('id', id).single(),
      supabase
        .from('messages')
        .select('id, role, content, status, created_at')
        .eq('thread_id', id)
        .order('created_at', { ascending: true })
        .limit(500),
    ]);
    raise(thread.error);
    raise(messages.error);
    return { title: thread.data!.title as string, messages: (messages.data as MessageRow[]).map(toUi) };
  },

  async renameThread(id, title) {
    const { error } = await getSupabase().from('threads').update({ title: title.trim().slice(0, 80) }).eq('id', id);
    raise(error);
  },

  async deleteThread(id) {
    const { error } = await getSupabase().from('threads').delete().eq('id', id);
    raise(error);
  },

  async listReminders() {
    const { data, error } = await getSupabase()
      .from('reminders')
      .select('id, title, due_at, created_at')
      .order('created_at', { ascending: false });
    raise(error);
    return (data ?? []).map(
      (r): Reminder => ({
        id: r.id as string,
        title: r.title as string,
        dueAt: (r.due_at as string | null) ?? null,
        createdAt: Date.parse(r.created_at as string),
      }),
    );
  },

  async saveReminder({ threadId, title, dueAt }) {
    const { data, error } = await getSupabase()
      .from('reminders')
      .insert({ thread_id: threadId, title, due_at: dueAt })
      .select('id, title, due_at, created_at')
      .single();
    raise(error);
    return { id: data!.id, title: data!.title, dueAt: data!.due_at, createdAt: Date.parse(data!.created_at) };
  },

  async usage() {
    const { data, error } = await getSupabase().rpc('usage_today');
    raise(error);
    const row = (Array.isArray(data) ? data[0] : data) as { used_today: number; daily_limit: number } | undefined;
    return { usedToday: row?.used_today ?? 0, dailyLimit: row?.daily_limit ?? 0 };
  },
};
