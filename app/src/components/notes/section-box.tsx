import { StyleSheet, View } from 'react-native';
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
  fade = 1,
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
  /** How much of it is left to see: a temporal leaf's, as its days go. */
  fade?: number;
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
        styles.place,
        lifted && styles.lifted,
        over && styles.over,
        animated,
      ]}
    >
      <View style={[styles.box, lit && styles.lit, { opacity: fade }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // The page's own color under it: a faded card is fainter, not one the
  // canvas's dots are seen through.
  place: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderBottomLeftRadius: CARD_ROUND,
    borderBottomRightRadius: CARD_ROUND,
    backgroundColor: theme.background,
    pointerEvents: 'none',
  },
  box: {
    ...StyleSheet.absoluteFill,
    // Square at the top, where its bar is joined to it (see CardBar).
    borderBottomLeftRadius: CARD_ROUND,
    borderBottomRightRadius: CARD_ROUND,
    borderWidth: 1,
    borderColor: theme.border,
    // The same as a note's, which so needs no edge of its own.
    backgroundColor: theme.backgroundElement,
  },
  // Not along the top, where its bar is: no line of any color there, which
  // between the bar and the lit sides was seen as a gap.
  lit: {
    borderColor: AccentColor,
    borderTopColor: theme.backgroundElement,
  },
  over: {
    zIndex: RAISED,
  },
  lifted: {
    // Hard-edged: a card held just off the page, under one light.
    boxShadow: '5px 7px 1px rgba(0, 0, 0, 0.35)',
  },
});
