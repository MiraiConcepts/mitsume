import { GRID } from './canvas-math';
import { BOX_PAD } from './section-boxes';

import type { Camera, Size } from './canvas-math';

/** Dots on screen are never closer than this: every other one fades first. */
const CLOSEST = 14;
const FADE = 4;
/** On screen, at any zoom. */
export const DOT_RADIUS = 1.3;

/** Dots to draw alike, as x, y, x, y, … on screen. */
export type DotGroup = {
  at: number[];
  opacity: number;
};

/**
 * The dots the canvas has for a background, for where the camera is. They lie
 * on the canvas and move with it, across from where cards are by as much as a
 * section reaches beyond its own: its left and top edges are what is to be on
 * them. The others are wherever its cards have them.
 */
export function canvasDots(size: Size, camera: Camera): DotGroup[] {
  let apart = (GRID / 2) * camera.zoom;
  while (apart < CLOSEST) apart *= 2;
  const between = Math.min(1, (apart - CLOSEST) / FADE);

  const left = camera.x - BOX_PAD.x * camera.zoom;

  const full: number[] = [];
  const faded: number[] = [];
  const first = (t: number) => Math.floor(-t / apart);
  for (let i = first(left); i * apart + left <= size.w + apart; i++)
    for (let j = first(camera.y); j * apart + camera.y <= size.h + apart; j++) {
      const odd = i % 2 !== 0 || j % 2 !== 0;
      if (odd && between < 0.05) continue;
      (odd ? faded : full).push(i * apart + left, j * apart + camera.y);
    }

  return [
    { at: full, opacity: 1 },
    { at: faded, opacity: between },
  ].filter(({ at }) => at.length > 0);
}
