/**
 * Incremental parser for `text/event-stream` bodies.
 *
 * Network chunks can split an event anywhere, even inside a multi-byte
 * character or between `\r` and `\n`. The parser keeps the unfinished tail
 * and only emits complete events, following the WHATWG event-stream rules
 * that matter here: `event:` and `data:` fields, multi-line data, comments
 * starting with `:`, and CRLF, CR or LF line endings.
 */

export interface SseMessage {
  event: string;
  data: string;
}

export class SseParser {
  private buffer = '';
  private eventName = '';
  private dataLines: string[] = [];
  private readonly decoder = new TextDecoder();

  /** Feed raw bytes. Returns every event completed by this chunk. */
  pushBytes(chunk: Uint8Array): SseMessage[] {
    return this.pushText(this.decoder.decode(chunk, { stream: true }));
  }

  /** Feed already decoded text. Returns every event completed by this text. */
  pushText(text: string): SseMessage[] {
    this.buffer += text;
    const out: SseMessage[] = [];

    for (;;) {
      const match = /\r\n|\r|\n/.exec(this.buffer);
      if (!match) break;
      // A lone `\r` at the very end may be the first half of `\r\n`.
      if (match[0] === '\r' && match.index === this.buffer.length - 1) break;

      const line = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      const message = this.processLine(line);
      if (message) out.push(message);
    }
    return out;
  }

  /** Flush at end of stream. A final event without a blank line is still delivered. */
  end(): SseMessage[] {
    const tail = this.decoder.decode();
    const out = tail ? this.pushText(tail) : [];
    if (this.buffer.length > 0) {
      const message = this.processLine(this.buffer);
      this.buffer = '';
      if (message) out.push(message);
    }
    const last = this.dispatch();
    if (last) out.push(last);
    return out;
  }

  private processLine(line: string): SseMessage | null {
    if (line === '') return this.dispatch();
    if (line.startsWith(':')) return null;

    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') this.eventName = value;
    else if (field === 'data') this.dataLines.push(value);
    return null;
  }

  private dispatch(): SseMessage | null {
    if (this.dataLines.length === 0) {
      this.eventName = '';
      return null;
    }
    const message = { event: this.eventName || 'message', data: this.dataLines.join('\n') };
    this.eventName = '';
    this.dataLines = [];
    return message;
  }
}

/** Serialize one event. Used by the demo stream and mirrored on the server. */
export function encodeSse(event: string, payload: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
}
