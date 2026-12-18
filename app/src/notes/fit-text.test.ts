import { describe, expect, it } from '@jest/globals';

import { LONG_WIDTH, SLOT } from './canvas-math';
import { fitText, narrowest } from './fit-text';

describe('narrowest', () => {
  it('leaves room for the longest word, after its box', () => {
    expect(narrowest('a b c')).toBe(128);
    // 8 letters of 13.5 and 28 for the box: 136.
    expect(narrowest('- [ ] Pegboard Vinyl')).toBe(160);
    expect(narrowest('x'.repeat(80))).toBe(SLOT);
  });
});

describe('fitText', () => {
  it('is as wide as the longest line, in whole squares', () => {
    const list = ['3D Printer', 'Pegboard Vinyl', 'Guitar Practice'];
    const size = fitText(list.map((t) => `- [ ] ${t}`).join('\n'));
    expect(size).toEqual({ w: 256, h: 3 * 39 + 8 });
  });

  it('is never narrower than a slot, or wider than two', () => {
    expect(fitText('a').w).toBe(SLOT);
    const long = fitText('word '.repeat(40));
    expect(long.w).toBe(LONG_WIDTH);
    // 416 / 13.5 is 30 letters: six of `word ` to a line.
    expect(long.h).toBe(7 * 39 + 8);
  });
});
