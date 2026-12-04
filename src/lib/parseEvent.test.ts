import { parseStreamEvent } from './parseEvent';

const ev = (event: string, data: unknown) => ({ event, data: JSON.stringify(data) });

describe('parseStreamEvent', () => {
  it('accepts well-formed events', () => {
    expect(parseStreamEvent(ev('delta', { text: 'Hi' }))).toEqual({ type: 'delta', text: 'Hi' });
    expect(parseStreamEvent(ev('usage', { usedToday: 2, dailyLimit: 50 }))).toEqual({ type: 'usage', usedToday: 2, dailyLimit: 50 });
    expect(parseStreamEvent(ev('done', { messageId: 'm1' }))).toEqual({ type: 'done', messageId: 'm1' });
  });

  it('ignores unknown event types and bad JSON', () => {
    expect(parseStreamEvent(ev('future_event', { x: 1 }))).toBeNull();
    expect(parseStreamEvent({ event: 'delta', data: '{oops' })).toBeNull();
    expect(parseStreamEvent(ev('delta', { text: 42 }))).toBeNull();
  });

  it('maps unknown error codes to internal', () => {
    expect(parseStreamEvent(ev('error', { code: 'weird', message: 'x' }))).toEqual({ type: 'error', code: 'internal', message: 'x' });
  });

  it('validates tool proposals and drops invalid dates', () => {
    expect(
      parseStreamEvent(ev('tool', { tool: { id: 't1', name: 'create_reminder', input: { title: 'Dentist', dueAt: 'not a date' } } })),
    ).toEqual({ type: 'tool', tool: { id: 't1', name: 'create_reminder', input: { title: 'Dentist', dueAt: null } } });

    expect(parseStreamEvent(ev('tool', { tool: { id: 't1', name: 'delete_everything', input: {} } }))).toBeNull();
  });
});
