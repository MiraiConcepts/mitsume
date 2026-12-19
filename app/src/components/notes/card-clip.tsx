import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';

import { AccentColor } from '@/constants/theme';
import { webCursor } from '@/utils/web-cursor';

import type { Rect } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

/** As large on the screen however far the canvas is zoomed. */
const WIDTH = 18;
const HEIGHT = 30;
/**
 * How far down it the card's edge is: what is above shows whole. Below it
 * there is no more than the card's own margin, so it is never on its words.
 */
const ABOVE = 18;
/** How long it takes to be lifted, or set down. */
const LIFT_MS = 140;
/** Room around it to take hold of. */
const REACH = 6;

/**
 * A wire paper clip seen from the front, clipped over a top edge: the long
 * outer loop lies on the paper, and the short tongue inside it goes behind,
 * so it is drawn only down to the edge.
 */
const clip = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
  // Down the right, round the bottom, up the left, over the top, and in.
  `<path d="M14.5 8V22A5.25 5.25 0 0 1 4 22V6.5A3.5 3.5 0 0 1 11 6.5V${ABOVE}"/>` +
  // The tongue's other wire, where it comes back up to the edge.
  `<path d="M7.5 11V${ABOVE}"/>` +
  `</svg>`;

/**
 * A paper clip on the top edge of a card, near its left end, upright and
 * with its tongue behind the paper: what you take hold of to move it. Nothing else on a card moves it, so pressing its words
 * or dragging across them is never a move by mistake. In screen space, like
 * the selection's handles (see SelectionChrome).
 */
export function CardClip({
  id,
  rect,
  own = false,
  inset = 0,
  held = false,
  tx,
  ty,
  zoom,
  onBegin,
  onMoveBy,
  onEnd,
  onCancel,
}: {
  id: string;
  /** What it is clipped to, in the canvas's own measure. */
  rect: Rect;
  /** One card's among several in its section, not the section's. */
  own?: boolean;
  /** How far from the left end, on the screen. */
  inset?: number;
  /** In your hand: it is lifted a little, and set down when you let go. */
  held?: boolean;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  onBegin: (id: string) => void;
  onMoveBy: (changeX: number, changeY: number) => void;
  onEnd: () => void;
  onCancel: () => void;
}) {
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(1)
        .runOnJS(true)
        .onBegin(() => onBegin(id))
        .onChange((e) => onMoveBy(e.changeX, e.changeY))
        .onEnd(onEnd)
        .onFinalize(onCancel),
    [id, onBegin, onMoveBy, onEnd, onCancel]
  );
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = withTiming(held ? 1 : 0, { duration: LIFT_MS });
  }, [held, lift]);
  const animated = useAnimatedStyle(() => ({
    transform: [
      { translateX: rect.x * zoom.value + tx.value + inset },
      { translateY: rect.y * zoom.value + ty.value - ABOVE - REACH },
      { translateY: -4 * lift.value },
      { rotate: `${-8 * lift.value}deg` },
      { scale: 1 + 0.1 * lift.value },
    ],
  }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID={own ? 'own-clip' : 'card-clip'}
        accessibilityLabel="Move"
        style={[styles.clip, webCursor('grab'), animated]}
        collapsable={false}
      >
        <SvgXml xml={clip(AccentColor)} />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  clip: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: WIDTH + 2 * REACH,
    height: HEIGHT + 2 * REACH,
    alignItems: 'center',
    justifyContent: 'center',
    // Over the cards and the selection's handles, whose corner it is at:
    // under only what floats over the canvas.
    zIndex: 1_000_001,
  },
});
