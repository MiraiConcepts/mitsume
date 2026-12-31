import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';

import { BAR_LAP } from './card-bar';

import type { Rect } from '@/notes/canvas-math';
import type { SettleRect } from './settle';
import type { SharedValue } from 'react-native-reanimated';

/** On the screen, so the same at every zoom. */
const BORDER_WIDTH = 2;

/**
 * The border around the selected card, positioned in SCREEN space
 * (translate = world·zoom + t; width = w·zoom) as a SIBLING of the items, so
 * it is as thick at every zoom. It has no handles: a card is as wide as it
 * was made and as tall as what is in it, and is not sized by hand.
 */
export function SelectionChrome({
  rect,
  outset,
  settling,
  settle,
  tx,
  ty,
  zoom,
  action,
}: {
  rect: Rect;
  /** Drawn this much larger: around its section's box, when alone in it. */
  outset?: { x: number; y: number; under: number };
  settling: boolean;
  settle: SettleRect;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  /** Something to do with the card, as a button in its corner. */
  action?: { label: string; onPress: () => void };
}) {
  const animated = useAnimatedStyle(() => {
    const z = zoom.value;
    const x = settling ? settle.x.value : rect.x;
    const y = settling ? settle.y.value : rect.y;
    const w = settling ? settle.w.value : rect.w;
    const h = settling ? settle.h.value : rect.h;
    const ox = outset?.x ?? 0;
    const oy = outset?.y ?? 0;
    // As its box is (see boxAround): whole.
    const wide = outset ? Math.ceil(w - 1e-6) : w;
    const high = outset ? Math.ceil(h - 1e-6) : h;
    return {
      width: (wide + 2 * ox) * z + 2 * BORDER_WIDTH,
      height: (high + oy + (outset?.under ?? 0)) * z + 2 * BORDER_WIDTH,
      transform: [
        { translateX: (x - ox) * z + tx.value - BORDER_WIDTH },
        { translateY: (y - oy) * z + ty.value - BORDER_WIDTH },
      ],
    };
  });

  // Around a section's box: under the bar, which is over the top of it.
  const boxed = outset !== undefined;
  const clear = useAnimatedStyle(() => ({
    top: Spacing.two + (boxed ? BAR_LAP * zoom.value : 0),
  }));

  return (
    <Animated.View style={[styles.chrome, animated]} pointerEvents="box-none">
      {action && (
        <Animated.View style={[styles.corner, clear]}>
          <Tap
            onPress={action.onPress}
            hover={false}
            focusable={false}
            tabIndex={-1}
            hitSlop={Spacing.one}
            style={styles.action}
          >
            <ThemedText
              type="small"
              numberOfLines={1}
              style={styles.actionLabel}
            >
              {action.label}
            </ThemedText>
          </Tap>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chrome: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: BORDER_WIDTH,
    borderColor: AccentColor,
    // Above every item (item zIndex = insertion order counter).
    zIndex: 1_000_000,
  },
  // Inside the border: Android gives no touches to what sticks out.
  corner: {
    position: 'absolute',
    left: Spacing.two,
  },
  action: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.one,
    backgroundColor: AccentColor,
  },
  actionLabel: {
    color: OnAccentColor,
  },
});
