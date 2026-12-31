import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { GripIcon, TimerIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, OnAccentColor, Spacing, theme } from '@/constants/theme';
import { HOME_ZOOM } from '@/notes/canvas-math';
import { BOX_PAD } from '@/notes/section-boxes';
import { webCursor } from '@/utils/web-cursor';

import { CARD_ROUND } from './section-box';

import type { Rect } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

/**
 * How far a section's bar stands over its card, in the canvas's own measure:
 * it fits in the room between sections (see BOX_GAP), as one card's own bar
 * does in the room between cards.
 */
export const BAR_RISE = 32;
/** So many px on screen at 100%, in the canvas's own measure. */
const atHome = (px: number): number => px / HOME_ZOOM;
/** How tall it is: the rest is over the empty top of its card. */
const BAR = atHome(28);
/** How much of its card's top it covers. */
export const BAR_LAP = BAR - BAR_RISE;
const OWN_BAR = 16;
/** Room over it, and a little under, to take hold of. */
const OVER = 10;
const UNDER = 2;
/** Kept clear of the title for the days, when there are any. */
const DAYS = 80;
/** The dots at its end, which say that it can be dragged. */
const GRIP = atHome(18);
const OWN_GRIP = 16;

/**
 * The bar along the top of a card, joined to it: what you take hold of to
 * move it. Nothing else on a card moves it, so pressing its words or dragging
 * across them is never a move by mistake. As large as its card looks at every
 * zoom, in the accent color, and the same whether pointed at or held: it
 * does not stir. Under a mouse it has the cursor for moving a thing: the canvas around it has the hand that pans. In screen
 * space, like the selection's handles (see SelectionChrome).
 */
export function CardBar({
  id,
  rect,
  own = false,
  under = false,
  title,
  days,
  fade = 1,
  tx,
  ty,
  zoom,
  onBegin,
  onMoveBy,
  onEnd,
  onCancel,
}: {
  id: string;
  /** What it is the top of, in the canvas's own measure. */
  rect: Rect;
  /** One card's among several in its section, not the section's. */
  own?: boolean;
  /** Another section is in your hand, and goes over this one. */
  under?: boolean;
  /** Its section's title, if it has one, said at its start. */
  title?: string;
  /** In a temporal leaf: the days its section has left, said at its end. */
  days?: number;
  /** And how much of it is left to see (see SectionBox). */
  fade?: number;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  onBegin: (id: string) => void;
  onMoveBy: (changeX: number, changeY: number) => void;
  onEnd: () => void;
  onCancel: () => void;
}) {
  const gesture = useMemo(() => {
    // From where the pointer went down, not from where the drag was known to
    // be one: what it moved before that would be lost, and the card left
    // that far behind it (as in the rail: see LeafButton).
    const from = { x: 0, y: 0 };
    const told = { x: 0, y: 0 };
    return Gesture.Pan()
      .minDistance(1)
      .runOnJS(true)
      .onBegin((e) => {
        from.x = e.absoluteX;
        from.y = e.absoluteY;
        told.x = 0;
        told.y = 0;
        onBegin(id);
      })
      .onChange((e) => {
        const x = e.absoluteX - from.x;
        const y = e.absoluteY - from.y;
        onMoveBy(x - told.x, y - told.y);
        told.x = x;
        told.y = y;
      })
      .onEnd(onEnd)
      .onFinalize(onCancel);
  }, [id, onBegin, onMoveBy, onEnd, onCancel]);
  const tall = own ? OWN_BAR : BAR;
  const rise = own ? OWN_BAR : BAR_RISE;
  const placed = useAnimatedStyle(() => {
    const z = zoom.value;
    return {
      width: rect.w * z,
      height: tall * z + OVER + UNDER,
      transform: [
        { translateX: rect.x * z + tx.value },
        { translateY: (rect.y - rise) * z + ty.value - OVER },
      ],
    };
  });
  const drawn = useAnimatedStyle(() => ({ height: tall * zoom.value }));
  // The title is as large as the bar looks, right over the words of its card
  // as in the notes, and stops short of its end.
  const named = useAnimatedStyle(() => ({
    opacity: tall * zoom.value < 16 ? 0 : 1,
    left: BOX_PAD.x * zoom.value,
    transform: [{ scale: zoom.value }],
  }));
  // So are the days and the dots, at its end. Too thin a bar has no room.
  const ended = useAnimatedStyle(() => ({
    opacity: tall * zoom.value < (own ? 8 : 16) ? 0 : 1,
    right: (own ? Spacing.two : Spacing.three) * zoom.value,
    transform: [{ scale: zoom.value }],
  }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID={own ? 'own-clip' : 'card-clip'}
        accessibilityRole="button"
        // Taken hold of, not pressed: the keys have no use for it.
        focusable={false}
        tabIndex={-1}
        accessibilityLabel="Move"
        style={[styles.hold, under && styles.under, webCursor('move'), placed]}
        collapsable={false}
      >
        <Animated.View style={[styles.back, drawn]}>
          <View style={[styles.bar, { opacity: fade }]}>
            {title !== undefined && (
              <Animated.View
                style={[
                  styles.named,
                  {
                    width: Math.max(
                      0,
                      rect.w -
                        BOX_PAD.x -
                        Spacing.three -
                        GRIP -
                        Spacing.two -
                        (days === undefined ? 0 : DAYS)
                    ),
                  },
                  named,
                ]}
              >
                <ThemedText numberOfLines={1} style={styles.days}>
                  {title}
                </ThemedText>
              </Animated.View>
            )}
            <Animated.View style={[styles.end, ended]}>
              {days !== undefined && (
                <View
                  accessibilityLabel={`${days} ${days === 1 ? 'day' : 'days'} left`}
                  style={styles.timer}
                >
                  <TimerIcon size={GRIP} color={OnAccentColor} />
                  <ThemedText style={styles.days}>{days}</ThemedText>
                </View>
              )}
              <GripIcon size={own ? OWN_GRIP : GRIP} color={OnAccentColor} />
            </Animated.View>
          </View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  hold: {
    position: 'absolute',
    left: 0,
    top: 0,
    paddingTop: OVER,
    // Over the cards and the selection's handles: under only what floats
    // over the canvas.
    zIndex: 1_000_001,
  },
  under: {
    zIndex: 0,
  },
  // Joined to the card under it: no edge and no round corners there.
  // The page's own color under it, as under its card (see SectionBox).
  back: {
    borderTopLeftRadius: CARD_ROUND,
    borderTopRightRadius: CARD_ROUND,
    backgroundColor: theme.background,
    overflow: 'hidden',
  },
  bar: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AccentColor,
  },
  end: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    transformOrigin: 'right center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    pointerEvents: 'none',
  },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  named: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    transformOrigin: 'left center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  days: {
    fontSize: atHome(14),
    lineHeight: atHome(18),
    // Its box is as tall as the bar looks, before the text is scaled to it:
    // made to fit in that, the letters lost their feet.
    flexShrink: 0,
    fontWeight: '600',
    color: OnAccentColor,
  },
});
