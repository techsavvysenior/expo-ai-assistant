import { SseParser, encodeSse } from './sse';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('SseParser', () => {
  it('parses a complete event', () => {
    const p = new SseParser();
    expect(p.pushText('event: delta\ndata: {"text":"Hi"}\n\n')).toEqual([
      { event: 'delta', data: '{"text":"Hi"}' },
    ]);
  });

  it('waits for the blank line before emitting', () => {
    const p = new SseParser();
    expect(p.pushText('event: delta\ndata: {"text":"a"}\n')).toEqual([]);
    expect(p.pushText('\n')).toEqual([{ event: 'delta', data: '{"text":"a"}' }]);
  });

  it('handles events split at every possible byte boundary', () => {
    const raw = encodeSse('delta', { text: 'héllo wörld 👋' }) + encodeSse('done', { messageId: 'm1' });
    const encoded = bytes(raw);
    for (let cut = 1; cut < encoded.length; cut++) {
      const p = new SseParser();
      const events = [...p.pushBytes(encoded.slice(0, cut)), ...p.pushBytes(encoded.slice(cut))];
      expect(events.map((e) => e.event)).toEqual(['delta', 'done']);
      expect(JSON.parse(events[0]!.data)).toEqual({ text: 'héllo wörld 👋' });
    }
  });

  it('accepts CRLF and lone CR line endings', () => {
    const p = new SseParser();
    const events = [...p.pushText('event: a\r\ndata: 1\r\n\r\nevent: b\rdata: 2\r\r'), ...p.end()];
    expect(events).toEqual([
      { event: 'a', data: '1' },
      { event: 'b', data: '2' },
    ]);
  });

  it('does not split CRLF across chunks into two line breaks', () => {
    const p = new SseParser();
    expect(p.pushText('data: x\r')).toEqual([]);
    expect(p.pushText('\n\r\n')).toEqual([{ event: 'message', data: 'x' }]);
  });

  it('joins multi-line data and ignores comments', () => {
    const p = new SseParser();
    expect(p.pushText(': keep-alive\ndata: line 1\ndata: line 2\n\n')).toEqual([
      { event: 'message', data: 'line 1\nline 2' },
    ]);
  });

  it('flushes a trailing event on end()', () => {
    const p = new SseParser();
    p.pushText('event: done\ndata: {}');
    expect(p.end()).toEqual([{ event: 'done', data: '{}' }]);
  });

  it('drops an event name with no data', () => {
    const p = new SseParser();
    expect(p.pushText('event: ping\n\n')).toEqual([]);
  });
});
