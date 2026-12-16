import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LeafIcon, PlusIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { AccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { webCursor } from '@/utils/web-cursor';

import type { LeafMeta } from '@/notes/types';

const BUTTON = 48;
const ICON = 28;
const GAP = Spacing.one;
/** One rail slot: a button plus the gap below it. */
const STEP = BUTTON + GAP;
/** Distinguishes a drag from a click. */
const DRAG_MIN_DISTANCE = 4;

/** How wide the rail is, before any safe-area inset. */
export const RAIL = 56;

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));

/**
 * The rail on the far left: an icon per leaf (the open one in the accent
 * color, with a bar at the rail's edge), and + at the end to add a leaf via
 * the icon picker.
 * Right-click a leaf (long-press on Android) to delete it; drag one up or down
 * with the mouse to reorder (web only — long-press is delete on Android).
 */
export function LeafBar({
  leaves,
  activeId,
  adding,
  onSelect,
  onAdd,
  onDelete,
  onMove,
}: {
  leaves: LeafMeta[];
  activeId: string;
  /** The icon picker is open. */
  adding: boolean;
  onSelect: (id: string) => void;
  /** Hears how far down the window the + is, for the picker to go beside. */
  onAdd: (at: number) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, toIndex: number) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const plus = useRef<View>(null);
  // The leaf being dragged and how far. Ephemeral — only the drop is written
  // to the doc, so peers see one move, not every pixel of it.
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);

  const targetIndex = useCallback(
    (id: string, dy: number) => {
      const from = leaves.findIndex((leaf) => leaf.id === id);
      return clamp(from + Math.round(dy / STEP), 0, leaves.length - 1);
    },
    [leaves]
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
    if (from < to && index > from && index <= to) return -STEP;
    if (to < from && index >= to && index < from) return STEP;
    return 0;
  };

  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.bar,
        { width: RAIL + insets.left, borderRightColor: theme.border },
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
          ref={plus}
          onPress={() => plus.current?.measureInWindow((_x, y) => onAdd(y))}
          style={[
            styles.button,
            adding && { backgroundColor: theme.backgroundSelected },
          ]}
        >
          <PlusIcon
            size={ICON}
            color={adding ? AccentColor : theme.textSecondary}
          />
        </Tap>
      </ScrollView>
    </ThemedView>
  );
}

function LeafButton({
  leaf,
  label,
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
        aria-selected={active}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        style={[
          styles.button,
          webCursor(dragging ? 'grabbing' : 'pointer'),
          {
            backgroundColor: hovered ? theme.backgroundSelected : 'transparent',
            transform: [{ translateY: offset }],
          },
          dragging && styles.dragging,
        ]}
        collapsable={false}
      >
        {active && <View style={styles.open} />}
        <LeafIcon
          name={leaf.icon}
          size={ICON}
          color={active ? AccentColor : theme.textSecondary}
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
    width: BUTTON,
    height: BUTTON,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  open: {
    position: 'absolute',
    left: -(RAIL - BUTTON) / 2,
    top: Spacing.two,
    bottom: Spacing.two,
    width: 3,
    backgroundColor: AccentColor,
  },
  dragging: {
    zIndex: 1,
    opacity: 0.85,
  },
});
