import { describe, expect, it } from '@jest/globals';

import { RAIL_STEP, dropAt } from './rail-drag';

const rail = (pinned: number, others: number) => [
  ...Array.from({ length: pinned }, () => ({ pinned: true })),
  ...Array.from({ length: others }, () => ({ pinned: false })),
];

describe('dropAt', () => {
  it('stays put until it is moved', () => {
    const leaves = rail(2, 3);
    leaves.forEach(({ pinned }, index) =>
      expect(dropAt(leaves, index, 0)).toEqual({ index, pinned })
    );
  });

  it('pins one dragged over the line, where it is dropped', () => {
    const leaves = rail(2, 3);
    // The first of the others: over the line it is the last pinned one.
    expect(dropAt(leaves, 2, -35)).toEqual({ index: 2, pinned: true });
    expect(dropAt(leaves, 2, -RAIL_STEP - 20)).toEqual({
      index: 1,
      pinned: true,
    });
    expect(dropAt(leaves, 4, -900)).toEqual({ index: 0, pinned: true });
  });

  it('lets a pinned one go under the line', () => {
    const leaves = rail(2, 3);
    expect(dropAt(leaves, 1, 35)).toEqual({ index: 1, pinned: false });
    expect(dropAt(leaves, 0, 900)).toEqual({ index: 4, pinned: false });
  });

  it('only reorders where none is pinned, or all are', () => {
    expect(dropAt(rail(0, 3), 1, -900)).toEqual({ index: 0, pinned: false });
    expect(dropAt(rail(3, 0), 1, 40)).toEqual({ index: 2, pinned: true });
  });
});
