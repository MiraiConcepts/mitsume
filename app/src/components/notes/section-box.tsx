import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { AccentColor, Spacing, theme } from '@/constants/theme';

import type { Rect } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

/**
 * Where a section in your hand is, with its cards just over it: above every
 * other card (theirs count up from nothing as they are made), under the
 * selection and what floats over the canvas.
 */
export const RAISED = 900_000;

/**
 * How round a card's corners are, its bar's at the top and its own at the
 * foot: a tad more than the 4 of the rest of the app, which on something
 * this large was hardly seen.
 */
export const CARD_ROUND = Spacing.two;

/**
 * A section's card, under its notes and photos. Presses are the canvas's,
 * which knows what box they are in.
 */
export function SectionBox({
  rect,
  lit,
  lifted = false,
  over = false,
  tx,
  ty,
  zoom,
}: {
  rect: Rect;
  /** Just pressed, or being dragged. */
  lit: boolean;
  /** Picked up by its bar: off the page, until it is set down. */
  lifted?: boolean;
  /** In your hand: over every other section and its cards (see RAISED). */
  over?: boolean;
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
      style={[
        styles.box,
        lit && styles.lit,
        lifted && styles.lifted,
        over && styles.over,
        animated,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    left: 0,
    top: 0,
    // Square at the top, where its bar is joined to it (see CardBar).
    borderBottomLeftRadius: CARD_ROUND,
    borderBottomRightRadius: CARD_ROUND,
    borderWidth: 1,
    borderColor: theme.border,
    // The same as a note's, which so needs no edge of its own.
    backgroundColor: theme.backgroundElement,
    pointerEvents: 'none',
  },
  lit: {
    borderColor: AccentColor,
  },
  over: {
    zIndex: RAISED,
  },
  lifted: {
    // Hard-edged: a card held just off the page, under one light.
    boxShadow: '5px 7px 1px rgba(0, 0, 0, 0.35)',
  },
});
