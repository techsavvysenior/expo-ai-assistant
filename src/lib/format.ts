/** "Just now", "5m", "3h", "Yesterday", "Mon", "12 Mar" */
export function relativeTime(ms: number, now = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const minute = 60_000;
  if (diff < minute) return 'Just now';
  if (diff < 60 * minute) return `${Math.floor(diff / minute)}m`;
  const then = new Date(ms);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (ms >= startOfToday) return `${Math.floor(diff / (60 * minute))}h`;
  if (ms >= startOfToday - 86_400_000) return 'Yesterday';
  if (ms >= startOfToday - 6 * 86_400_000) return then.toLocaleDateString(undefined, { weekday: 'short' });
  return then.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "Tomorrow, 9:00 AM" style label for a due date. */
export function dueLabel(iso: string | null, now = new Date()): string {
  if (!iso) return 'No due time';
  const due = new Date(iso);
  const time = due.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(due) - dayStart(now)) / 86_400_000);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Tomorrow, ${time}`;
  if (days > 1 && days < 7) return `${due.toLocaleDateString(undefined, { weekday: 'long' })}, ${time}`;
  return `${due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}
