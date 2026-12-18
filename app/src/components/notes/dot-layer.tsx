import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { theme } from '@/constants/theme';
import { DOT_RADIUS } from '@/notes/canvas-dots';

import type { DotGroup } from '@/notes/canvas-dots';
import type { Size } from '@/notes/canvas-math';

export type DotLayerProps = { size: Size; groups: DotGroup[] };

/** Every dot is the round end of a line with no length to speak of. */
function dotsPath(at: number[]): string {
  let path = '';
  for (let i = 0; i < at.length; i += 2)
    path += `M${at[i].toFixed(1)} ${at[i + 1].toFixed(1)}h.01`;
  return path;
}

/** Draws the canvas's dots (web override: dot-layer.web.tsx). */
export function DotLayer({ size, groups }: DotLayerProps) {
  return (
    // In numbers: "100%" isn't drawn again when the canvas alone grows.
    <Svg width={size.w} height={size.h} style={styles.layer}>
      {groups.map(({ at, opacity }, i) => (
        <Path
          key={i}
          d={dotsPath(at)}
          stroke={theme.dot}
          strokeWidth={2 * DOT_RADIUS}
          strokeLinecap="round"
          opacity={opacity}
        />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    pointerEvents: 'none',
  },
});
