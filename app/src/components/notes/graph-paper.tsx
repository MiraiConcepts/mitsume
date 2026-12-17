import { useState } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { runOnJS, useAnimatedReaction } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { theme } from '@/constants/theme';
import { GRID } from '@/notes/canvas-math';

import type { Camera, Size } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

/** One line in this many is a stronger one. */
const STRONG_EVERY = 4;
/** Lines this close together on screen start to fade; this close, they're gone. */
const FADE_START_PX = 16;
const FADE_END_PX = 8;

/** How visible lines `apart` px apart are: zoomed far out they would be a blur. */
const lineOpacity = (apart: number): number =>
  Math.min(
    1,
    Math.max(0, (apart - FADE_END_PX) / (FADE_START_PX - FADE_END_PX))
  );

export type GraphPaperProps = {
  /** The canvas's, on screen. */
  size: Size;
  /** Where the camera opens. */
  start: Camera;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
};

/** Lines across the whole canvas, `apart` px apart, each on whole pixels. */
function linesPath({ w, h }: Size, { x, y }: Camera, apart: number): string {
  const half = StyleSheet.hairlineWidth / 2;
  const at = (v: number) => PixelRatio.roundToNearestPixel(v) + half;
  let path = '';
  for (let i = ((x % apart) + apart) % apart; i < w; i += apart)
    path += `M${at(i)} 0V${h}`;
  for (let i = ((y % apart) + apart) % apart; i < h; i += apart)
    path += `M0 ${at(i)}H${w}`;
  return path;
}

/**
 * The canvas's squared paper, a line on every step of the grid that cards
 * snap to (web override: graph-paper.web.tsx, in CSS). Drawn anew as the
 * camera moves, so lines stay a hairline at any zoom; the camera is mirrored
 * into React state per frame, which the canvas already pays for in gestures.
 */
export function GraphPaper({ size, start, tx, ty, zoom }: GraphPaperProps) {
  // Not read from the shared values: reanimated warns about that in render.
  const [cam, setCam] = useState(start);
  useAnimatedReaction(
    () => [tx.value, ty.value, zoom.value] as const,
    (v) => {
      runOnJS(setCam)({ x: v[0], y: v[1], zoom: v[2] });
    }
  );
  const step = GRID * cam.zoom;
  return (
    // In numbers: "100%" isn't drawn again when the canvas alone grows.
    <Svg width={size.w} height={size.h} style={styles.paper}>
      {[
        { apart: step, color: theme.grid },
        { apart: step * STRONG_EVERY, color: theme.gridStrong },
      ].map(({ apart, color }) => {
        const opacity = lineOpacity(apart);
        return opacity === 0 ? null : (
          <Path
            key={color}
            d={linesPath(size, cam, apart)}
            stroke={color}
            strokeWidth={StyleSheet.hairlineWidth}
            opacity={opacity}
          />
        );
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  paper: {
    position: 'absolute',
    top: 0,
    left: 0,
    pointerEvents: 'none',
  },
});
