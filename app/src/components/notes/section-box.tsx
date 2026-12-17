import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { AccentColor, Spacing, theme } from '@/constants/theme';

import type { Rect } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

/**
 * A section's card, under its notes and photos. Presses are the canvas's,
 * which knows what box they are in.
 */
export function SectionBox({
  rect,
  lit,
  tx,
  ty,
  zoom,
}: {
  rect: Rect;
  /** Just pressed, or being dragged. */
  lit: boolean;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
}) {
  const animated = useAnimatedStyle(() => ({
    width: rect.w * zoom.value,
    height: rect.h * zoom.value,
    transform: [
      { translateX: rect.x * zoom.value + tx.value },
      { translateY: rect.y * zoom.value + ty.value },
    ],
  }));
  return (
    <Animated.View
      testID="section-box"
      style={[styles.box, lit && styles.lit, animated]}
    />
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: Spacing.one,
    borderWidth: 1,
    borderColor: theme.border,
    // The same as a note's, which so needs no edge of its own.
    backgroundColor: theme.backgroundElement,
    pointerEvents: 'none',
  },
  lit: {
    borderColor: AccentColor,
  },
});
