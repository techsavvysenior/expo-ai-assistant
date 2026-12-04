import 'expo-sqlite/localStorage/install';

import type { UiMessage } from '@/features/chat/chatReducer';
import { config } from '../config';
import { newId } from '../id';
import type { ChatRepository, Reminder, ThreadSummary } from './types';

interface StoredThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: UiMessage[];
}

interface DemoDb {
  threads: StoredThread[];
  reminders: Reminder[];
  usage: { day: string; count: number };
}

const KEY = 'pocket-assistant.demo.v1';
const today = () => new Date().toISOString().slice(0, 10);

function read(): DemoDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    // Corrupt or unavailable storage: start clean rather than crash.
  }
  return { threads: [], reminders: [], usage: { day: today(), count: 0 } };
}

function write(db: DemoDb) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    // Storage full or blocked (private browsing). The session still works in memory.
  }
}

/** Device-local store used in demo mode. Mirrors what the Supabase tables hold. */
export const demoStore = {
  saveTurn(threadId: string, title: string, user: UiMessage, assistant: UiMessage) {
    const db = read();
    let thread = db.threads.find((t) => t.id === threadId);
    if (!thread) {
      thread = { id: threadId, title, updatedAt: Date.now(), messages: [] };
      db.threads.push(thread);
    }
    thread.messages = thread.messages.filter((m) => m.id !== user.id && m.id !== assistant.id);
    thread.messages.push(user, { ...assistant, status: assistant.status === 'streaming' ? 'done' : assistant.status });
    thread.updatedAt = Date.now();
    write(db);
  },

  /** Counts a message against today's allowance. Returns null when the allowance is used up. */
  consumeQuota(): { usedToday: number; dailyLimit: number } | null {
    const db = read();
    if (db.usage.day !== today()) db.usage = { day: today(), count: 0 };
    if (db.usage.count >= config.demoDailyLimit) return null;
    db.usage.count += 1;
    write(db);
    return { usedToday: db.usage.count, dailyLimit: config.demoDailyLimit };
  },

  hasThread(id: string) {
    return read().threads.some((t) => t.id === id);
  },
};

export const demoRepository: ChatRepository = {
  async listThreads(): Promise<ThreadSummary[]> {
    return read()
      .threads.slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((t) => ({
        id: t.id,
        title: t.title,
        updatedAt: t.updatedAt,
        preview: [...t.messages].reverse().find((m) => m.role === 'assistant' && m.status === 'done' && m.text)?.text.slice(0, 120) ?? '',
      }));
  },

  async loadThread(id) {
    const thread = read().threads.find((t) => t.id === id);
    if (!thread) throw new Error('Conversation not found');
    return { title: thread.title, messages: thread.messages };
  },

  async renameThread(id, title) {
    const db = read();
    const thread = db.threads.find((t) => t.id === id);
    if (thread) thread.title = title.trim().slice(0, 80) || thread.title;
    write(db);
  },

  async deleteThread(id) {
    const db = read();
    db.threads = db.threads.filter((t) => t.id !== id);
    write(db);
  },

  async listReminders() {
    return read().reminders.slice().sort((a, b) => b.createdAt - a.createdAt);
  },

  async saveReminder({ title, dueAt }) {
    const db = read();
    const reminder: Reminder = { id: newId(), title, dueAt, createdAt: Date.now() };
    db.reminders.push(reminder);
    write(db);
    return reminder;
  },

  async usage() {
    const db = read();
    const usedToday = db.usage.day === today() ? db.usage.count : 0;
    return { usedToday, dailyLimit: config.demoDailyLimit };
  },
};
