import { chunkForStreaming, demoReply, guessDueAt, reminderTitle } from './demoBrain';

// Wednesday 3 December 2025, 10:00 local time.
const NOW = new Date(2025, 11, 3, 10, 0, 0);

describe('guessDueAt', () => {
  it('handles tomorrow at a time', () => {
    const due = new Date(guessDueAt('call mom tomorrow at 9am', NOW)!);
    expect([due.getDate(), due.getHours(), due.getMinutes()]).toEqual([4, 9, 0]);
  });

  it('handles the next weekday with pm time', () => {
    const due = new Date(guessDueAt('team review on friday 3:30pm', NOW)!);
    expect([due.getDay(), due.getHours(), due.getMinutes()]).toEqual([5, 15, 30]);
  });

  it('moves a same-weekday mention to next week', () => {
    const due = new Date(guessDueAt('wednesday', NOW)!);
    expect(due.getDate()).toBe(10);
  });

  it('handles relative hours', () => {
    expect(new Date(guessDueAt('in 2 hours', NOW)!).getHours()).toBe(12);
  });

  it('returns null when there is no time', () => {
    expect(guessDueAt('buy milk', NOW)).toBeNull();
  });
});

describe('reminderTitle', () => {
  it('strips the command and the time words', () => {
    expect(reminderTitle('Remind me to call the dentist tomorrow at 9am')).toBe('Call the dentist');
  });
});

describe('demoReply', () => {
  it('proposes a reminder tool for remind requests', () => {
    const reply = demoReply('remind me to water the plants tonight', NOW);
    expect(reply.tool?.title).toBe('Water the plants');
    expect(new Date(reply.tool!.dueAt!).getHours()).toBe(20);
  });

  it('can simulate a provider failure', () => {
    expect(demoReply('/error').fail).toBe(true);
  });
});

describe('chunkForStreaming', () => {
  it('keeps every character', () => {
    const text = 'Hello  world,\n- item';
    expect(chunkForStreaming(text).join('')).toBe(text);
  });
});
