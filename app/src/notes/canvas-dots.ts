import { GRID } from './canvas-math';

import type { Camera, Rect, Size } from './canvas-math';

/** Dots on screen are never closer than this: every other one fades first. */
const CLOSEST = 14;
const FADE = 4;
/** How far light from a section reaches, on the canvas, and at least on screen. */
const REACH = 150;
const LEAST_REACH = 56;
/** How bright it is at a section's edge, of 1, with nothing going on. */
const AT_REST = 0.55;
/** How far around a section you touch its dots stir, on screen. */
const STIR_REACH = 90;
/** How far they give way to it, on screen. */
const PUSH = 8;
/** Steps of brightness: the dots of each are drawn in one go. */
const LEVELS = 10;

/** What touching a section does to the dots around it. */
export type Stir = {
  /** Which one, by its place in `boxes`. */
  box: number;
  /** How much, from 0 to 1. */
  energy: number;
  /** Moves the light outwards; runs only while there is energy. */
  time: number;
};

/** Dots to draw alike, as x, y, x, y, … on screen. */
export type DotGroup = {
  at: number[];
  lit: boolean;
  radius: number;
  opacity: number;
};

/**
 * The dots the canvas has for a background, for where the camera is. They lie
 * on the canvas and move with it, and those near a section are lit by it.
 * None are under a section, where they wouldn't be seen.
 */
export function canvasDots(
  size: Size,
  camera: Camera,
  boxes: Rect[],
  stir: Stir | null
): DotGroup[] {
  const { zoom } = camera;
  let apart = (GRID / 2) * zoom;
  while (apart < CLOSEST) apart *= 2;
  const between = Math.min(1, (apart - CLOSEST) / FADE);
  const reach = Math.max(LEAST_REACH, REACH * zoom);
  const near = boxes
    .map((box, i) => ({
      x: box.x * zoom + camera.x,
      y: box.y * zoom + camera.y,
      w: box.w * zoom,
      h: box.h * zoom,
      energy: stir && stir.box === i ? stir.energy : 0,
    }))
    .filter(
      (b) =>
        b.x < size.w + reach &&
        b.y < size.h + reach &&
        b.x + b.w > -reach &&
        b.y + b.h > -reach
    );

  const full: number[] = [];
  const faded: number[] = [];
  const lit: number[][] = Array.from({ length: LEVELS + 1 }, () => []);
  const first = (t: number) => Math.floor(-t / apart);
  for (let i = first(camera.x); i * apart + camera.x <= size.w + apart; i++)
    for (let j = first(camera.y); j * apart + camera.y <= size.h + apart; j++) {
      const odd = i % 2 !== 0 || j % 2 !== 0;
      const shown = odd ? between : 1;
      if (shown < 0.05) continue;
      let x = i * apart + camera.x;
      let y = j * apart + camera.y;
      let light = 0;
      let under = false;
      let [dx, dy] = [0, 0];
      for (const b of near) {
        const d = Math.hypot(
          Math.max(b.x - x, 0, x - b.x - b.w),
          Math.max(b.y - y, 0, y - b.y - b.h)
        );
        if (d === 0) {
          under = true;
          break;
        }
        const stirred = b.energy * Math.max(0, 1 - d / STIR_REACH);
        const wave = stir ? Math.sin(d / 16 - stir.time * 2.6) : 0;
        light = Math.max(
          light,
          AT_REST * Math.max(0, 1 - d / reach) + stirred * (0.5 + 0.2 * wave)
        );
        if (stirred > 0) {
          const [fromX, fromY] = [x - b.x - b.w / 2, y - b.y - b.h / 2];
          const push = (PUSH * stirred * stirred) / Math.hypot(fromX, fromY);
          dx += fromX * push;
          dy += fromY * push;
        }
      }
      if (under) continue;
      x += dx;
      y += dy;
      (odd ? faded : full).push(x, y);
      const level = Math.round(Math.min(1, light) * shown * LEVELS);
      if (level > 0) lit[level].push(x, y);
    }

  return [
    { at: full, lit: false, radius: 1.3, opacity: 1 },
    { at: faded, lit: false, radius: 1.3, opacity: between },
    ...lit.map((at, level) => ({
      at,
      lit: true,
      radius: 1.3 + (2 * level) / LEVELS,
      opacity: Math.min(1, (1.2 * level) / LEVELS),
    })),
  ].filter(({ at }) => at.length > 0);
}
