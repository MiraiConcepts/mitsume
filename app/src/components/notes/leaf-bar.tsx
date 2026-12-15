import { useCallback, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddIcon, LeafIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { webCursor } from '@/utils/web-cursor';

import type { LeafMeta } from '@/notes/types';

const GAP = Spacing.two;
/** Distinguishes a drag from a click. */
const DRAG_MIN_DISTANCE = 4;

/** The rail's measures: slimmer where the screen is narrow (a phone). */
const SIZES = {
  wide: { rail: 56, button: 40, icon: 22 },
  compact: { rail: 44, button: 32, icon: 18 },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];

/** How wide the rail is, before any safe-area inset. */
export const railWidth = (compact: boolean): number =>
  SIZES[compact ? 'compact' : 'wide'].rail;

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));

/**
 * The rail on the far left: one circular icon per leaf (the open one filled
 * with the accent color), plus + at the end to add a leaf via the icon picker.
 * Right-click a leaf (long-press on Android) to delete it; drag one up or down
 * with the mouse to reorder (web only — long-press is delete on Android).
 * `compact` is the slimmer rail of a narrow screen.
 */
export function LeafBar({
  leaves,
  activeId,
  compact,
  onSelect,
  onAdd,
  onDelete,
  onMove,
}: {
  leaves: LeafMeta[];
  activeId: string;
  compact: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onMove: (id: string, toIndex: number) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const size = SIZES[compact ? 'compact' : 'wide'];
  /** One rail slot: a button plus the gap below it. */
  const step = size.button + GAP;
  // The leaf being dragged and how far. Ephemeral — only the drop is written
  // to the doc, so peers see one move, not every pixel of it.
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);

  const targetIndex = useCallback(
    (id: string, dy: number) => {
      const from = leaves.findIndex((leaf) => leaf.id === id);
      return clamp(from + Math.round(dy / step), 0, leaves.length - 1);
    },
    [leaves, step]
  );
  const onDrag = useCallback((id: string, dy: number) => {
    setDrag({ id, dy });
  }, []);
  const onDrop = useCallback(
    (id: string, dy: number) => {
      setDrag(null);
      const from = leaves.findIndex((leaf) => leaf.id === id);
      const to = targetIndex(id, dy);
      if (to !== from) onMove(id, to);
    },
    [leaves, targetIndex, onMove]
  );
  const onCancel = useCallback(() => setDrag(null), []);

  // Mid-drag the list keeps its order (moving DOM nodes would drop the
  // pointer); the dragged button follows the pointer and the ones it passes
  // shift a slot to make room.
  const from = drag ? leaves.findIndex((leaf) => leaf.id === drag.id) : -1;
  const to = drag ? targetIndex(drag.id, drag.dy) : -1;
  const offsetAt = (index: number): number => {
    if (!drag) return 0;
    if (index === from) return drag.dy;
    if (from < to && index > from && index <= to) return -step;
    if (to < from && index >= to && index < from) return step;
    return 0;
  };

  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.bar,
        { width: size.rail + insets.left, borderRightColor: theme.border },
      ]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.list,
          {
            paddingTop: Spacing.three + insets.top,
            paddingBottom: Spacing.three + insets.bottom,
            paddingLeft: insets.left,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {leaves.map((leaf, index) => (
          <LeafButton
            key={leaf.id}
            leaf={leaf}
            label={`Leaf ${index + 1} of ${leaves.length}, ${leaf.icon}`}
            size={size}
            active={leaf.id === activeId}
            dragging={leaf.id === drag?.id}
            offset={offsetAt(index)}
            onSelect={onSelect}
            onDelete={onDelete}
            onDrag={onDrag}
            onDrop={onDrop}
            onCancel={onCancel}
          />
        ))}
        <Tap
          accessibilityLabel="New leaf"
          onPress={onAdd}
          // A slim rail's buttons are small for a finger.
          hitSlop={compact ? Spacing.two : 0}
          style={[
            styles.button,
            circle(size.button),
            { borderColor: theme.backgroundSelected },
          ]}
        >
          <AddIcon size={size.icon} color={theme.textSecondary} />
        </Tap>
      </ScrollView>
    </ThemedView>
  );
}

const circle = (size: number) => ({
  width: size,
  height: size,
  // Circular per the rail's reference design (an intentional exception
  // to the app's 4px radius convention).
  borderRadius: size / 2,
});

function LeafButton({
  leaf,
  label,
  size,
  active,
  dragging,
  offset,
  onSelect,
  onDelete,
  onDrag,
  onDrop,
  onCancel,
}: {
  leaf: LeafMeta;
  label: string;
  size: Size;
  active: boolean;
  dragging: boolean;
  offset: number;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onDrag: (id: string, dy: number) => void;
  onDrop: (id: string, dy: number) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const { id } = leaf;
  // Gestures must stay referentially stable while one runs (a recreated
  // gesture detaches mid-drag), so the callbacks they close over are stable
  // too — the rail's drag state changes every move, these don't.
  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_, success) => {
        if (success) onSelect(id);
      });
    const start = { y: 0 };
    // Distance from where the pointer went DOWN: RNGH's translation on web
    // counts from where the pan activated, which drops the activation slop
    // (and all of a coarse pointer jump).
    const drag = Gesture.Pan()
      .enabled(Platform.OS === 'web')
      .minDistance(DRAG_MIN_DISTANCE)
      .runOnJS(true)
      .onBegin((e) => {
        start.y = e.absoluteY;
      })
      .onUpdate((e) => onDrag(id, e.absoluteY - start.y))
      .onEnd((e) => onDrop(id, e.absoluteY - start.y))
      .onFinalize((_, success) => {
        if (!success) onCancel();
      });
    const hold = Gesture.LongPress()
      .enabled(Platform.OS !== 'web')
      .runOnJS(true)
      .onStart(() => onDelete(id));
    return Gesture.Race(drag, hold, tap);
  }, [id, onSelect, onDelete, onDrag, onDrop, onCancel]);

  // Right-click is a DOM event RN's types don't list; RN Web forwards it.
  const contextMenu =
    Platform.OS === 'web'
      ? {
          onContextMenu: (e: { preventDefault: () => void }) => {
            e.preventDefault();
            onDelete(id);
          },
        }
      : {};

  return (
    <GestureDetector gesture={gesture}>
      <View
        {...contextMenu}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        // Small for a finger on the slim rail; the gaps are free to take.
        hitSlop={GAP / 2}
        style={[
          styles.button,
          circle(size.button),
          webCursor(dragging ? 'grabbing' : 'pointer'),
          {
            backgroundColor: active
              ? AccentColor
              : hovered
                ? theme.backgroundSelected
                : 'transparent',
            borderColor: active ? AccentColor : theme.backgroundSelected,
            transform: [{ translateY: offset }],
          },
          dragging && styles.dragging,
        ]}
        collapsable={false}
      >
        <LeafIcon
          name={leaf.icon}
          size={size.icon}
          color={active ? OnAccentColor : theme.textSecondary}
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  list: {
    alignItems: 'center',
    gap: GAP,
  },
  button: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragging: {
    zIndex: 1,
    opacity: 0.85,
  },
});
