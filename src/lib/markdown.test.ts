import { parseInline, parseMarkdown, toPlainText } from './markdown';

describe('parseInline', () => {
  it('parses bold, italic, code and links', () => {
    expect(parseInline('Use **npm ci** with `--prefer-offline`, see [docs](https://docs.npmjs.com) or _later_.')).toEqual([
      { type: 'text', text: 'Use ' },
      { type: 'bold', children: [{ type: 'text', text: 'npm ci' }] },
      { type: 'text', text: ' with ' },
      { type: 'code', text: '--prefer-offline' },
      { type: 'text', text: ', see ' },
      { type: 'link', text: 'docs', href: 'https://docs.npmjs.com' },
      { type: 'text', text: ' or ' },
      { type: 'italic', children: [{ type: 'text', text: 'later' }] },
      { type: 'text', text: '.' },
    ]);
  });

  it('leaves an unclosed marker as text while streaming', () => {
    expect(parseInline('This is **half')).toEqual([{ type: 'text', text: 'This is **half' }]);
  });

  it('does not turn javascript: links into links', () => {
    expect(parseInline('[x](javascript:alert(1))')).toEqual([{ type: 'text', text: '[x](javascript:alert(1))' }]);
  });
});

describe('parseMarkdown', () => {
  it('splits headings, lists, quotes, code and paragraphs', () => {
    const blocks = parseMarkdown(
      ['## Plan', '', 'Two steps:', '1. Pack', '2. Go', '', '- milk', '- eggs', '', '> note', '', '```ts', 'const a = 1;', '```'].join('\n'),
    );
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'quote', 'code']);
    expect(blocks[2]).toMatchObject({ type: 'list', ordered: true });
    expect(blocks[3]).toMatchObject({ type: 'list', ordered: false });
    expect(blocks[5]).toEqual({ type: 'code', lang: 'ts', text: 'const a = 1;', closed: true });
  });

  it('marks a code fence that has not closed yet', () => {
    expect(parseMarkdown('```swift\nlet x')).toEqual([{ type: 'code', lang: 'swift', text: 'let x', closed: false }]);
  });

  it('produces readable plain text', () => {
    expect(toPlainText(parseMarkdown('**Hi**\n\n- a\n- b'))).toBe('Hi\n\n• a\n• b');
  });
});
