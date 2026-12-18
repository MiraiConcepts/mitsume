import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';

import { lookOf } from './look';

/** What is drawn of a note with the caret at `caret` (none: not in it). */
function drawn(text: string, caret: number | null = null) {
  const state = EditorState.create({
    doc: text,
    selection: EditorSelection.cursor(caret ?? 0),
    extensions: [markdown({ base: markdownLanguage })],
  });
  const { all, atomic } = lookOf(state, caret !== null, [
    { from: 0, to: text.length },
  ]);
  const of = (name: string) =>
    all
      .filter(({ value }) => value.spec.class?.split(' ').includes(name))
      .map(({ from, to }) => text.slice(from, to));
  return {
    of,
    lines: (name: string) =>
      all
        .filter(({ value }) => value.spec.class?.split(' ').includes(name))
        .map(({ from }) => state.doc.lineAt(from).number),
    hidden: atomic.map(({ from, to }) => text.slice(from, to)),
  };
}

describe('lookOf', () => {
  it('hides the signs of a heading, but not where the caret is', () => {
    const text = 'a\n## Two\n### Three';
    const away = drawn(text, 0);
    expect(away.hidden).toEqual(['## ', '### ']);
    expect(away.lines('cm-h2')).toEqual([2]);
    expect(away.lines('cm-h3')).toEqual([3]);
    const there = drawn(text, 6);
    expect(there.hidden).toEqual(['### ']);
    expect(there.of('cm-sign')).toEqual(['## ']);
  });

  it('hides everything when you are not in the note', () => {
    expect(drawn('# One').hidden).toEqual(['# ']);
  });

  it('draws a quote on each line that has its sign', () => {
    const quote = drawn('> one\n> two\nlazy\n\nthree', 20);
    expect(quote.lines('cm-quote')).toEqual([1, 2]);
    expect(quote.hidden).toEqual(['> ', '> ']);
  });

  it('puts a box in place of a task, also on the line you are in', () => {
    const tasks = drawn('- [ ] open\n- [x] done\n- item', 3);
    expect(tasks.hidden).toEqual(['- [ ] ', '- [x] ', '-']);
    expect(tasks.lines('cm-done')).toEqual([2]);
    expect(drawn('- item', 3).of('cm-sign')).toEqual(['-']);
  });

  it('formats within a line, and shows a link by its name', () => {
    const line = drawn('x\n**b** *i* `c` [n](https://a.b) https://c.d');
    expect(line.of('cm-strong')).toEqual(['**b**']);
    expect(line.of('cm-em')).toEqual(['*i*']);
    expect(line.of('cm-code')).toEqual(['`c`']);
    expect(line.of('cm-link')).toEqual(['n', 'https://c.d']);
    expect(line.hidden).toEqual([
      '**',
      '**',
      '*',
      '*',
      '`',
      '`',
      '[',
      '](https://a.b)',
    ]);
  });

  it('leaves what only looks like Markdown', () => {
    const plain = drawn('#hashtag and 2 * 3 * 4 and a_b_c');
    expect(plain.hidden).toEqual([]);
    expect(plain.lines('cm-h')).toEqual([]);
  });
});
