import { useState } from 'react';
import { runOnJS, useAnimatedReaction } from 'react-native-reanimated';

import { canvasDots } from '@/notes/canvas-dots';

import { DotLayer } from './dot-layer';
import { useStir } from './use-stir';

import type { Camera, Point, Rect, Size } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';
import type { Touch } from './use-stir';

/**
 * The canvas's background: dots, lit by the sections near them. They only
 * move when you press or drag a card or a section, and then only around it.
 * Drawn anew as the camera moves, so they stay as small at any zoom.
 */
export function CanvasDots({
  size,
  start,
  boxes,
  touch,
  touched,
  drag,
  tx,
  ty,
  zoom,
}: {
  /** The canvas's, on screen. */
  size: Size;
  /** Where the camera opens. */
  start: Camera;
  /** The sections', as they are drawn. */
  boxes: Rect[];
  touch: Touch | null;
  /** Which of `boxes` that is. */
  touched: number;
  /** How far something is being dragged. */
  drag: Point;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
}) {
  // Not read from the shared values: reanimated warns about that in render.
  const [camera, setCamera] = useState(start);
  useAnimatedReaction(
    () => [tx.value, ty.value, zoom.value] as const,
    (v) => {
      runOnJS(setCamera)({ x: v[0], y: v[1], zoom: v[2] });
    }
  );
  const { energy, time } = useStir(touch, drag.x, drag.y);
  const stir = energy > 0 ? { box: touched, energy, time } : null;
  return (
    <DotLayer size={size} groups={canvasDots(size, camera, boxes, stir)} />
  );
}
