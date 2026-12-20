import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { webCursor } from '@/utils/web-cursor';

import type { Corner, Rect, Side } from '@/notes/canvas-math';
import type { SettleRect } from './settle';
import type { SharedValue } from 'react-native-reanimated';
import type { ViewStyle } from 'react-native';

/** Screen pixels — the chrome is positioned in screen space, so these are
 * naturally zoom-independent. */
const HANDLE_SIZE = 12;
/** Extra touch target around each handle (fingers need ~2× a mouse). */
const HANDLE_HIT_SLOP = 10;
const BORDER_WIDTH = 2;
/** A side's handle: a short bar, and how far from the side you can grab it. */
const GRIP_WIDTH = 6;
const GRIP_HEIGHT = 28;
const GRAB_OUT = 10;
/** Little, as what is at the edge of a note (a task's box) is to be pressed. */
const GRAB_IN = 4;

const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];
const SIDES: Side[] = ['w', 'e'];

/**
 * Selection border + corner resize handles, positioned in SCREEN space
 * (translate = world·zoom + t; width = w·zoom) as a SIBLING of the items —
 * nested GestureDetectors don't orchestrate on web, and screen space keeps
 * Android hit-testing honest. Border/handles are unscaled, so they stay
 * screen-constant at every zoom. Handlers must be referentially stable.
 */
export function SelectionChrome({
  rect,
  outset,
  settling,
  settle,
  tx,
  ty,
  zoom,
  onBegin,
  onResizeBy,
  onStretchBy,
  onFit,
  onEnd,
  onCancel,
  action,
}: {
  rect: Rect;
  /** Drawn this much larger: around its section's box, when alone in it. */
  outset?: { x: number; y: number; dot: number };
  settling: boolean;
  settle: SettleRect;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  onBegin: () => void;
  onResizeBy: (corner: Corner, changeX: number) => void;
  onEnd: () => void;
  onCancel: () => void;
  /** A side was dragged, for a card that can change its width alone. */
  onStretchBy?: (side: Side, changeX: number) => void;
  /** A side was double-clicked: make it as wide as its words. */
  onFit: () => void;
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
    // As its box is (see boxAround): made up to the next dot.
    const dot = outset?.dot;
    const wide = dot ? Math.ceil(w / dot) * dot : w;
    const high = dot ? Math.ceil(h / dot) * dot : h;
    return {
      width: (wide + 2 * ox) * z + 2 * BORDER_WIDTH,
      height: (high + 2 * oy) * z + 2 * BORDER_WIDTH,
      transform: [
        { translateX: (x - ox) * z + tx.value - BORDER_WIDTH },
        { translateY: (y - oy) * z + ty.value - BORDER_WIDTH },
      ],
    };
  });

  return (
    <Animated.View style={[styles.chrome, animated]} pointerEvents="box-none">
      {onStretchBy &&
        SIDES.map((side) => (
          <SideHandle
            key={side}
            side={side}
            onBegin={onBegin}
            onStretchBy={onStretchBy}
            onFit={onFit}
            onEnd={onEnd}
            onCancel={onCancel}
          />
        ))}
      {CORNERS.map((corner) => (
        <CornerHandle
          key={corner}
          corner={corner}
          onBegin={onBegin}
          onResizeBy={onResizeBy}
          onEnd={onEnd}
          onCancel={onCancel}
        />
      ))}
      {action && (
        <Tap
          onPress={action.onPress}
          hover={false}
          focusable={false}
          hitSlop={Spacing.one}
          style={styles.action}
        >
          <ThemedText type="small" numberOfLines={1} style={styles.actionLabel}>
            {action.label}
          </ThemedText>
        </Tap>
      )}
    </Animated.View>
  );
}

/** All along a side, with a bar halfway to show that it's there. */
function SideHandle({
  side,
  onBegin,
  onStretchBy,
  onFit,
  onEnd,
  onCancel,
}: {
  side: Side;
  onBegin: () => void;
  onStretchBy: (side: Side, changeX: number) => void;
  onFit: () => void;
  onEnd: () => void;
  onCancel: () => void;
}) {
  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(1)
      .hitSlop({ horizontal: HANDLE_HIT_SLOP })
      .runOnJS(true)
      .onBegin(onBegin)
      .onChange((e) => onStretchBy(side, e.changeX))
      .onEnd(onEnd)
      .onFinalize(onCancel);
    const twice = Gesture.Tap()
      .numberOfTaps(2)
      .hitSlop({ horizontal: HANDLE_HIT_SLOP })
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (success) onFit();
      });
    return Gesture.Simultaneous(pan, twice);
  }, [side, onBegin, onStretchBy, onFit, onEnd, onCancel]);
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[
          styles.side,
          side === 'w' ? styles.west : styles.east,
          webCursor('ew-resize'),
        ]}
        collapsable={false}
      >
        <View style={styles.grip} />
      </View>
    </GestureDetector>
  );
}

function CornerHandle({
  corner,
  onBegin,
  onResizeBy,
  onEnd,
  onCancel,
}: {
  corner: Corner;
  onBegin: () => void;
  onResizeBy: (corner: Corner, changeX: number) => void;
  onEnd: () => void;
  onCancel: () => void;
}) {
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(1)
        .hitSlop(HANDLE_HIT_SLOP)
        .runOnJS(true)
        .onBegin(onBegin)
        .onChange((e) => onResizeBy(corner, e.changeX))
        .onEnd(onEnd)
        .onFinalize(onCancel),
    [corner, onBegin, onResizeBy, onEnd, onCancel]
  );

  const half = HANDLE_SIZE / 2;
  // Corner-anchored (left/right/top/bottom) so positions never depend on the
  // animated width/height.
  const position: ViewStyle = {
    ...(corner === 'nw' || corner === 'sw'
      ? { left: -half }
      : { right: -half }),
    ...(corner === 'nw' || corner === 'ne'
      ? { top: -half }
      : { bottom: -half }),
  };
  const cursor =
    corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize';

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.handle, position, webCursor(cursor)]}
        collapsable={false}
      />
    </GestureDetector>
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
  handle: {
    position: 'absolute',
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    backgroundColor: AccentColor,
  },
  side: {
    position: 'absolute',
    top: HANDLE_SIZE / 2,
    bottom: HANDLE_SIZE / 2,
    width: GRAB_OUT + GRAB_IN,
    justifyContent: 'center',
  },
  // The bar is centred on the border, as the corners are.
  west: {
    left: -GRAB_OUT,
    alignItems: 'flex-end',
    paddingRight: GRAB_IN - GRIP_WIDTH / 2,
  },
  east: {
    right: -GRAB_OUT,
    alignItems: 'flex-start',
    paddingLeft: GRAB_IN - GRIP_WIDTH / 2,
  },
  grip: {
    width: GRIP_WIDTH,
    height: GRIP_HEIGHT,
    maxHeight: '50%',
    borderRadius: GRIP_WIDTH / 2,
    backgroundColor: AccentColor,
    pointerEvents: 'none',
  },
  // Inside the border: Android gives no touches to what sticks out.
  action: {
    position: 'absolute',
    top: Spacing.two,
    left: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.one,
    backgroundColor: AccentColor,
  },
  actionLabel: {
    color: OnAccentColor,
  },
});
