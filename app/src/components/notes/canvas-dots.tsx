import { useState } from 'react';
import { runOnJS, useAnimatedReaction } from 'react-native-reanimated';

import { canvasDots } from '@/notes/canvas-dots';

import { DotLayer } from './dot-layer';

import type { Camera, Size } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

/**
 * The canvas's background: dots, which only move with it. Drawn anew as the
 * camera moves, so they stay as small at any zoom.
 */
export function CanvasDots({
  size,
  start,
  tx,
  ty,
  zoom,
}: {
  /** The canvas's, on screen. */
  size: Size;
  /** Where the camera opens. */
  start: Camera;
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
  return <DotLayer size={size} groups={canvasDots(size, camera)} />;
}
