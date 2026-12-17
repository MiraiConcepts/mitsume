import { parseInline, parseMarkdown, toggleTask } from './markdown';

describe('parseMarkdown', () => {
  it('reads quotes', () => {
    expect(parseMarkdown('> Quiet *work*\n>')).toEqual([
      {
        kind: 'quote',
        line: 0,
        inline: [{ text: 'Quiet ' }, { text: 'work', italic: true }],
      },
      { kind: 'quote', line: 1, inline: [] },
    ]);
  });

  it('reads headings, tasks, lists and paragraphs line by line', () => {
    const blocks = parseMarkdown(
      '# Trip\n- [ ] Singapore\n- [x] Tokyo\n- bag\n2. passport\n\nplain'
    );
    expect(blocks.map((b) => b.kind)).toEqual([
      'heading',
      'task',
      'task',
      'bullet',
      'ordered',
      'blank',
      'paragraph',
    ]);
    expect(blocks[0]).toMatchObject({ level: 1, inline: [{ text: 'Trip' }] });
    expect(blocks[1]).toMatchObject({ checked: false, line: 1 });
    expect(blocks[2]).toMatchObject({ checked: true, line: 2 });
    expect(blocks[4]).toMatchObject({ marker: '2.' });
  });

  it('reads `- [ ] Singapore` as a task, not a bullet', () => {
    expect(parseMarkdown('- [ ] Singapore')[0]).toMatchObject({
      kind: 'task',
      checked: false,
      inline: [{ text: 'Singapore' }],
    });
  });

  it('nests by two spaces of indent', () => {
    expect(parseMarkdown('    - deep')[0]).toMatchObject({
      kind: 'bullet',
      indent: 2,
    });
  });

  it('needs a space after the marker', () => {
    expect(parseMarkdown('#tag')[0].kind).toBe('paragraph');
    expect(parseMarkdown('-dash')[0].kind).toBe('paragraph');
  });
});

describe('parseInline', () => {
  it('reads links, whatever their address holds', () => {
    const url = 'https://a.com/my_long_name*x*';
    expect(parseInline(`see ${url}`)).toEqual([
      { text: 'see ' },
      {
        text: 'https://a.com/my_long_name*x',
        link: 'https://a.com/my_long_name*x',
      },
      { text: '*' },
    ]);
    expect(parseInline('a_b www.c.com/d_e')).toEqual([
      { text: 'a_b ' },
      { text: 'www.c.com/d_e', link: 'https://www.c.com/d_e' },
    ]);
  });

  it('keeps the emphasis around a link, and none inside code', () => {
    expect(parseInline('**go [Here](https://a.com)** `https://b.com`')).toEqual(
      [
        { text: 'go ', bold: true },
        { text: 'Here', bold: true, link: 'https://a.com' },
        { text: ' ' },
        { text: 'https://b.com', code: true },
      ]
    );
  });

  it('splits bold, italic and code from plain text', () => {
    expect(parseInline('a **b** *c* `d` _e_')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' ' },
      { text: 'c', italic: true },
      { text: ' ' },
      { text: 'd', code: true },
      { text: ' ' },
      { text: 'e', italic: true },
    ]);
  });

  it('leaves emphasis markers inside code alone', () => {
    expect(parseInline('`**x**`')).toEqual([{ text: '**x**', code: true }]);
  });

  it('keeps a lone asterisk as text', () => {
    expect(parseInline('2 * 3')).toEqual([{ text: '2 * 3' }]);
  });
});

describe('toggleTask', () => {
  it('ticks and unticks the box on that line only', () => {
    const text = '- [ ] a\n- [ ] b';
    const ticked = toggleTask(text, 1);
    expect(ticked).toBe('- [ ] a\n- [x] b');
    expect(toggleTask(ticked, 1)).toBe(text);
  });

  it('keeps indentation and a capital X unticks', () => {
    expect(toggleTask('  * [X] done', 0)).toBe('  * [ ] done');
  });

  it('leaves a line that is not a task unchanged', () => {
    expect(toggleTask('- plain', 0)).toBe('- plain');
  });
});
