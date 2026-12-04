/**
 * Small Markdown subset for assistant replies.
 *
 * Models answer in Markdown. Pulling in a full Markdown engine for chat
 * bubbles costs bundle size and makes streaming janky, because the text
 * changes on every token. This parser covers what assistants actually use
 * and is safe on half-finished input: an unclosed code fence or `**` while
 * streaming renders as plain text until it closes.
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'italic'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: 1 | 2 | 3; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'code'; lang: string; text: string; closed: boolean }
  | { type: 'quote'; children: Inline[] };

const FENCE = /^```\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,3})\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', children: parseInline(paragraph.join('\n')) });
      paragraph = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    const fence = FENCE.exec(line);
    if (fence) {
      flushParagraph();
      const body: string[] = [];
      let closed = false;
      while (++i < lines.length) {
        if (/^```\s*$/.test(lines[i]!)) {
          closed = true;
          break;
        }
        body.push(lines[i]!);
      }
      blocks.push({ type: 'code', lang: fence[1] ?? '', text: body.join('\n'), closed });
      continue;
    }

    if (line.trim() === '') {
      flushParagraph();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      blocks.push({ type: 'heading', level: heading[1]!.length as 1 | 2 | 3, children: parseInline(heading[2]!) });
      continue;
    }

    const bullet = BULLET.exec(line);
    const ordered = ORDERED.exec(line);
    if (bullet || ordered) {
      flushParagraph();
      const isOrdered = !bullet;
      const items: Inline[][] = [];
      let j = i;
      while (j < lines.length) {
        const m = (isOrdered ? ORDERED : BULLET).exec(lines[j]!);
        if (!m) break;
        items.push(parseInline(m[1]!));
        j++;
      }
      blocks.push({ type: 'list', ordered: isOrdered, items });
      i = j - 1;
      continue;
    }

    const quote = QUOTE.exec(line);
    if (quote) {
      flushParagraph();
      blocks.push({ type: 'quote', children: parseInline(quote[1]!) });
      continue;
    }

    paragraph.push(line);
  }
  flushParagraph();
  return blocks;
}

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))|(\*[^*\n]+\*|_[^_\n]+_)/;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let rest = text;

  while (rest.length) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push({ type: 'text', text: rest });
      break;
    }
    if (m.index > 0) out.push({ type: 'text', text: rest.slice(0, m.index) });
    const token = m[0];

    if (m[1]) out.push({ type: 'code', text: token.slice(1, -1) });
    else if (m[2]) out.push({ type: 'bold', children: parseInline(token.slice(2, -2)) });
    else if (m[3]) {
      const close = token.indexOf('](');
      out.push({ type: 'link', text: token.slice(1, close), href: token.slice(close + 2, -1) });
    } else out.push({ type: 'italic', children: parseInline(token.slice(1, -1)) });

    rest = rest.slice(m.index + token.length);
  }
  return mergeText(out);
}

function mergeText(nodes: Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const node of nodes) {
    const prev = merged[merged.length - 1];
    if (node.type === 'text' && prev?.type === 'text') prev.text += node.text;
    else merged.push(node);
  }
  return merged;
}

/** Plain text version, used for copy-to-clipboard and accessibility labels. */
export function toPlainText(blocks: Block[]): string {
  const inline = (nodes: Inline[]): string =>
    nodes.map((n) => (n.type === 'text' || n.type === 'code' || n.type === 'link' ? n.text : inline(n.children))).join('');
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'code':
          return b.text;
        case 'list':
          return b.items.map((item, i) => `${b.ordered ? `${i + 1}.` : '•'} ${inline(item)}`).join('\n');
        default:
          return inline(b.children);
      }
    })
    .join('\n\n');
}
