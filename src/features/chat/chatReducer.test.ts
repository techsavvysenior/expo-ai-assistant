import { chatReducer, initialChatState, promptFor, type ChatState } from './chatReducer';

const sent = (): ChatState =>
  chatReducer(initialChatState, { type: 'send', userId: 'u1', assistantId: 'a1', text: 'Hello', at: 1000 });

describe('chatReducer', () => {
  it('adds the user message and an empty assistant placeholder', () => {
    const s = sent();
    expect(s.messages.map((m) => [m.role, m.status])).toEqual([
      ['user', 'done'],
      ['assistant', 'sending'],
    ]);
    expect(s.activeId).toBe('a1');
  });

  it('refuses a second send while a reply is streaming', () => {
    const s = sent();
    expect(chatReducer(s, { type: 'send', userId: 'u2', assistantId: 'a2', text: 'x', at: 2 })).toBe(s);
  });

  it('appends deltas in order and marks the reply as streaming', () => {
    let s = sent();
    s = chatReducer(s, { type: 'delta', id: 'a1', text: 'Hi ' });
    s = chatReducer(s, { type: 'delta', id: 'a1', text: 'there' });
    expect(s.messages[1]).toMatchObject({ text: 'Hi there', status: 'streaming' });
  });

  it('ignores deltas that arrive after Stop', () => {
    let s = chatReducer(sent(), { type: 'delta', id: 'a1', text: 'Partial' });
    s = chatReducer(s, { type: 'stop', id: 'a1' });
    const after = chatReducer(s, { type: 'delta', id: 'a1', text: ' late' });
    expect(after).toBe(s);
    expect(after.messages[1]).toMatchObject({ text: 'Partial', status: 'stopped' });
    expect(after.activeId).toBeNull();
  });

  it('marks provider errors as retryable and quota errors as not', () => {
    const provider = chatReducer(sent(), { type: 'fail', id: 'a1', code: 'provider_unavailable', message: 'Busy' });
    expect(provider.messages[1]!.error).toEqual({ code: 'provider_unavailable', message: 'Busy', retryable: true });

    const quota = chatReducer(sent(), { type: 'fail', id: 'a1', code: 'quota_exceeded', message: 'Limit' });
    expect(quota.messages[1]!.error?.retryable).toBe(false);
  });

  it('retry resets the failed reply and makes it active again', () => {
    let s = chatReducer(sent(), { type: 'delta', id: 'a1', text: 'half' });
    s = chatReducer(s, { type: 'fail', id: 'a1', code: 'internal', message: 'Oops' });
    s = chatReducer(s, { type: 'retry', assistantId: 'a1', at: 5000 });
    expect(s.activeId).toBe('a1');
    expect(s.messages[1]).toMatchObject({ text: '', status: 'sending', error: undefined, createdAt: 5000 });
  });

  it('retry is a no-op for a finished reply', () => {
    const s = chatReducer(sent(), { type: 'done', id: 'a1' });
    expect(chatReducer(s, { type: 'retry', assistantId: 'a1', at: 1 })).toBe(s);
  });

  it('tracks a tool proposal through confirmation', () => {
    let s = chatReducer(sent(), {
      type: 'tool',
      id: 'a1',
      tool: { id: 't1', name: 'create_reminder', input: { title: 'Call mom', dueAt: null } },
    });
    expect(s.messages[1]!.tool?.state).toBe('pending');
    s = chatReducer(s, { type: 'tool_state', id: 'a1', state: 'accepted' });
    expect(s.messages[1]!.tool?.state).toBe('accepted');
  });

  it('stores thread id, title and usage', () => {
    let s = chatReducer(sent(), { type: 'thread', threadId: 't9', title: 'Trip plan' });
    s = chatReducer(s, { type: 'usage', usedToday: 3, dailyLimit: 50 });
    expect(s).toMatchObject({ threadId: 't9', title: 'Trip plan', usage: { usedToday: 3, dailyLimit: 50 } });
  });

  it('finds the prompt that a reply answers', () => {
    expect(promptFor(sent().messages, 'a1')?.text).toBe('Hello');
  });
});
