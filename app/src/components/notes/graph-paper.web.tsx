import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { theme } from '@/constants/theme';
import { GRID } from '@/notes/canvas-math';

import type { GraphPaperProps } from './graph-paper';
import type { ViewStyle } from 'react-native';

/** As in graph-paper.tsx, which this file stands in for. */
const STRONG_EVERY = 4;
const FADE_START_PX = 16;
const FADE_END_PX = 8;

/**
 * The canvas's squared paper on web: CSS gradients, moved and scaled with the
 * camera by style alone, so nothing renders as it moves.
 */
export function GraphPaper(camera: GraphPaperProps) {
  return (
    <>
      <Lines {...camera} every={1} color={theme.grid} />
      <Lines {...camera} every={STRONG_EVERY} color={theme.gridStrong} />
    </>
  );
}

function Lines({
  tx,
  ty,
  zoom,
  every,
  color,
}: GraphPaperProps & { every: number; color: string }) {
  const animated = useAnimatedStyle(() => {
    const apart = GRID * every * zoom.value;
    return {
      opacity: Math.min(
        1,
        Math.max(0, (apart - FADE_END_PX) / (FADE_START_PX - FADE_END_PX))
      ),
      backgroundSize: `${apart}px ${apart}px`,
      backgroundPosition: `${tx.value % apart}px ${ty.value % apart}px`,
    } as unknown as ViewStyle;
  });
  const lines = {
    backgroundImage: ['to right', 'to bottom']
      .map((to) => `linear-gradient(${to}, ${color} 1px, transparent 1px)`)
      .join(', '),
  } as unknown as ViewStyle;
  return <Animated.View style={[styles.paper, lines, animated]} />;
}

const styles = StyleSheet.create({
  paper: {
    ...StyleSheet.absoluteFill,
    pointerEvents: 'none',
  },
});
