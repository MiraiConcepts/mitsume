import { describe, expect, it } from '@jest/globals';

import { noteLook, placesIn } from './note-look';
import { showBoxes } from './text-edit';

const first = (text: string) => noteLook(text).lines[0];

describe('noteLook', () => {
  it('never changes a letter', () => {
    const text = [
      '# A **bold** title',
      '> said _so_, see https://a.b/c_d_e',
      '  - item with `code *x*`',
      '- [x] done [here](https://a.b)',
      '- [ ] open',
      '2. two',
      '',
      'a * b * c **',
    ].join('\n');
    const { drawn, lines } = noteLook(text);
    expect(drawn).toBe(true);
    expect(
      lines.map(({ runs }) => runs.map((r) => r.text).join('')).join('\n')
    ).toBe(showBoxes(text));
  });

  it('leaves plain text, and its open boxes, to the field', () => {
    expect(noteLook('just words\nand more')).toEqual({
      drawn: false,
      lines: [],
    });
    const { drawn, lines } = noteLook('words\n- [ ] do it\nmore');
    expect(drawn).toBe(false);
    expect(lines).toHaveLength(2);
    expect(noteLook('- [x] did it').drawn).toBe(true);
  });

  it('makes the signs faint and what is between them bold', () => {
    expect(first('a **b** c').runs).toEqual([
      { text: 'a ' },
      { text: '**', mark: true },
      { text: 'b', bold: true },
      { text: '**', mark: true },
      { text: ' c' },
    ]);
    expect(first('# Title')).toMatchObject({
      kind: 'heading',
      runs: [
        { text: showBoxes('# '), mark: true },
        { text: 'Title', bold: true },
      ],
    });
    expect(first('> Said').kind).toBe('quote');
    expect(first(' # Title').kind).toBe('heading');
    expect(noteLook('#hashtag').drawn).toBe(false);
  });

  it('shows a link as one, whatever is in its address', () => {
    expect(first('see https://a.b/c_d_e now').runs[1]).toEqual({
      text: 'https://a.b/c_d_e',
      link: true,
    });
    expect(
      first('[here](https://a.b)').runs.find((run) => run.link)?.text
    ).toBe('here');
  });
});

describe('placesIn', () => {
  it('says where the caret is, or what is selected', () => {
    const lines = ['ab', '', 'cde'];
    const at = (start: number, end = start) => placesIn(lines, { start, end });
    expect(at(2)).toEqual([2, null, null]);
    expect(at(3)).toEqual([null, 0, null]);
    expect(at(7)).toEqual([null, null, 3]);
    expect(at(1, 5)).toEqual(['selected', 'selected', 'selected']);
    expect(placesIn(lines, null)).toEqual([null, null, null]);
  });
});
