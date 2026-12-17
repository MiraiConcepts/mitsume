import { canvasDots } from './canvas-dots';

import type { DotGroup } from './canvas-dots';

const size = { w: 800, h: 600 };
const box = { x: 200, y: 200, w: 200, h: 100 };
const home = { x: 0, y: 0, zoom: 1 };
const count = (groups: DotGroup[]) =>
  groups.reduce((n, { at }) => n + at.length / 2, 0);

describe('canvasDots', () => {
  it('lights the dots near a section, and has none under it', () => {
    const dots = canvasDots(size, home, [box], null);
    const lit = dots.filter((g) => g.lit);
    expect(lit.length).toBeGreaterThan(2);
    for (const { at } of dots)
      for (let i = 0; i < at.length; i += 2)
        expect(
          at[i] >= 200 && at[i] <= 400 && at[i + 1] >= 200 && at[i + 1] <= 300
        ).toBe(false);
    expect(canvasDots(size, home, [], null).some((g) => g.lit)).toBe(false);
  });

  it('moves with the canvas', () => {
    const at = (x: number) =>
      canvasDots(size, { ...home, x }, [box], null).map((g) => count([g]));
    expect(at(32)).toEqual(at(32));
    const still = canvasDots(size, home, [], null)[0].at;
    const moved = canvasDots(size, { ...home, x: 5 }, [], null)[0].at;
    expect(moved.includes(still[0] + 5)).toBe(true);
  });

  it('stirs only the section that is touched', () => {
    const far = { ...box, x: 2000 };
    const rest = canvasDots(size, home, [box, far], null);
    const stir = { energy: 1, time: 0 };
    expect(canvasDots(size, home, [box, far], { ...stir, box: 1 })).toEqual(
      rest
    );
    expect(canvasDots(size, home, [box, far], { ...stir, box: 0 })).not.toEqual(
      rest
    );
  });

  it('never has too many, at any zoom', () => {
    for (let zoom = 0.05; zoom < 4; zoom *= 1.1)
      expect(count(canvasDots(size, { ...home, zoom }, [], null))).toBeLessThan(
        (2 * 2 * size.w * size.h) / (14 * 14)
      );
  });
});
