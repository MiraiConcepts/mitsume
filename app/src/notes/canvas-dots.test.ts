import { canvasDots } from './canvas-dots';
import { boxAround } from './section-boxes';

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

  it('has one at the top left of a section, also with every other one gone', () => {
    const { x, y } = boxAround([{ x: 320, y: 192, w: 192, h: 64 }])!;
    for (const zoom of [1, 0.65]) {
      const at = canvasDots(size, { ...home, zoom }).flatMap((g) => g.at);
      const dots = new Set<string>();
      for (let i = 0; i < at.length; i += 2)
        dots.add(`${at[i].toFixed(3)} ${at[i + 1].toFixed(3)}`);
      expect(dots).toContain(
        `${(x * zoom).toFixed(3)} ${(y * zoom).toFixed(3)}`
      );
    }
  });

  it('never has too many, at any zoom', () => {
    for (let zoom = 0.05; zoom < 4; zoom *= 1.1)
      expect(count(canvasDots(size, { ...home, zoom }))).toBeLessThan(
        (2 * 2 * size.w * size.h) / (14 * 14)
      );
  });
});
