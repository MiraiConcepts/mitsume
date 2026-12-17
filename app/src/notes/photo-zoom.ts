import type { Point, Size } from './canvas-math';

/** A photo in the full-screen view: how far in, and off the middle. */
export type PhotoZoom = { scale: number; x: number; y: number };

export const WHOLE: PhotoZoom = { scale: 1, x: 0, y: 0 };
export const CLOSEST = 5;
/** What a double tap goes to. */
export const CLOSE = 2.5;

/** The photo's size with all of it on screen. */
export const fitPhoto = (photo: Size, screen: Size): Size => {
  const ratio = Math.min(screen.w / photo.w, screen.h / photo.h);
  return { w: photo.w * ratio, h: photo.h * ratio };
};

const within = (value: number, most: number): number =>
  // Plain 0, never -0.
  Math.max(-most, Math.min(most, value)) || 0;

/** Keeps a photo's edges from coming into the screen while it's larger. */
export const keepOnScreen = (
  { scale, x, y }: PhotoZoom,
  fitted: Size,
  screen: Size
): PhotoZoom => ({
  scale,
  x: within(x, Math.max(0, (fitted.w * scale - screen.w) / 2)),
  y: within(y, Math.max(0, (fitted.h * scale - screen.h) / 2)),
});

/** Zooms by `factor`, with what is at `at` (a spot on screen) staying put. */
export const zoomPhotoAt = (
  now: PhotoZoom,
  factor: number,
  at: Point,
  fitted: Size,
  screen: Size
): PhotoZoom => {
  const scale = Math.max(1, Math.min(CLOSEST, now.scale * factor));
  const by = scale / now.scale;
  const fromMiddle = { x: at.x - screen.w / 2, y: at.y - screen.h / 2 };
  return keepOnScreen(
    {
      scale,
      x: fromMiddle.x - (fromMiddle.x - now.x) * by,
      y: fromMiddle.y - (fromMiddle.y - now.y) * by,
    },
    fitted,
    screen
  );
};

/** Which photo a swipe ends on: `moved` px, at `speed` px/s. */
export const swipeTo = (
  index: number,
  count: number,
  moved: number,
  speed: number,
  width: number
): number => {
  const far = Math.abs(moved) > width / 4 || Math.abs(speed) > 500;
  // A quick flick back is a change of mind.
  const back = Math.abs(speed) > 500 && Math.sign(speed) !== Math.sign(moved);
  const step = far && !back ? -Math.sign(moved) : 0;
  return Math.max(0, Math.min(count - 1, index + step));
};
