import { canvasDots } from './canvas-dots';

import type { DotGroup } from './canvas-dots';

const size = { w: 800, h: 600 };
const home = { x: 0, y: 0, zoom: 1 };
const count = (groups: DotGroup[]) =>
  groups.reduce((n, { at }) => n + at.length / 2, 0);

describe('canvasDots', () => {
  it('moves with the canvas', () => {
    const still = canvasDots(size, home)[0].at;
    const moved = canvasDots(size, { ...home, x: 5 })[0].at;
    expect(moved.includes(still[0] + 5)).toBe(true);
  });

  it('never has too many, at any zoom', () => {
    for (let zoom = 0.05; zoom < 4; zoom *= 1.1)
      expect(count(canvasDots(size, { ...home, zoom }))).toBeLessThan(
        (2 * 2 * size.w * size.h) / (14 * 14)
      );
  });
});
