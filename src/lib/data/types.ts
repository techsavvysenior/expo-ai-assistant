import type { UiMessage } from '@/features/chat/chatReducer';

export interface ThreadSummary {
  id: string;
  title: string;
  preview: string;
  updatedAt: number;
}

export interface Reminder {
  id: string;
  title: string;
  dueAt: string | null;
  createdAt: number;
}

/** Everything the screens read or write besides the live stream. */
export interface ChatRepository {
  listThreads(): Promise<ThreadSummary[]>;
  loadThread(id: string): Promise<{ title: string; messages: UiMessage[] }>;
  renameThread(id: string, title: string): Promise<void>;
  deleteThread(id: string): Promise<void>;
  listReminders(): Promise<Reminder[]>;
  saveReminder(input: { threadId: string | null; title: string; dueAt: string | null }): Promise<Reminder>;
  usage(): Promise<{ usedToday: number; dailyLimit: number }>;
}
