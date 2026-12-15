import { StyleSheet } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
} from 'react-native-reanimated';

import { AccentColor, Spacing } from '@/constants/theme';

import type { Rect } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

const WIDTH = 3;
/** Between the ring and its card. */
const GAP = 2;
const FADE_MS = 160;

/**
 * A ring around a card for a moment, to say "this one": photos just added,
 * or the one you pressed in the notes. In screen space, like
 * everything on the canvas.
 */
export function HighlightRing({
  rect,
  tx,
  ty,
  zoom,
}: {
  rect: Rect;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
}) {
  const out = WIDTH + GAP;
  const animated = useAnimatedStyle(() => {
    const z = zoom.value;
    return {
      width: rect.w * z + 2 * out,
      height: rect.h * z + 2 * out,
      transform: [
        { translateX: rect.x * z + tx.value - out },
        { translateY: rect.y * z + ty.value - out },
      ],
    };
  });
  return (
    <Animated.View style={[styles.place, animated]}>
      <Animated.View
        entering={FadeIn.duration(FADE_MS)}
        exiting={FadeOut.duration(FADE_MS)}
        style={styles.ring}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    left: 0,
    top: 0,
    pointerEvents: 'none',
    // Between the items and the selection chrome.
    zIndex: 999_999,
  },
  ring: {
    flex: 1,
    borderWidth: WIDTH,
    borderColor: AccentColor,
    borderRadius: Spacing.one,
  },
});
