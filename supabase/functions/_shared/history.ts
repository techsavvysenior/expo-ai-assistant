import type { ProviderMessage } from './providers/types.ts';

/**
 * Model APIs expect turns to alternate and to start with the user.
 * Failed replies can leave two user turns in a row, so merge them.
 */
export function normalizeHistory(messages: ProviderMessage[]): ProviderMessage[] {
  const out: ProviderMessage[] = [];
  for (const m of messages) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else out.push({ ...m });
  }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
}
