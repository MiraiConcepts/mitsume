/* eslint-disable react-hooks/refs --
 * As in canvas-view: the gestures' callbacks read a ref (where the button is,
 * for its menu). They run on events, not in render, which the rule can't see.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ArchiveIcon,
  LeafIcon,
  PlusIcon,
  SettingsIcon,
} from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { IconColors } from '@/constants/leaf-colors';
import { AccentColor, Spacing, theme } from '@/constants/theme';
import { webCursor } from '@/utils/web-cursor';
import { iconLabel } from '@/notes/leaf-icon-name';

import type { LeafMeta } from '@/notes/types';

const BUTTON = 48;
const ICON = 28;
const GAP = Spacing.one;
/** One rail slot: a button plus the gap below it. */
export const STEP = BUTTON + GAP;
/** Distinguishes a drag from a click. */
const DRAG_MIN_DISTANCE = 4;

/**
 * The foot's own shade, in place of a line: deeper than the rail, so that it
 * is neither the leaves above it nor the page beside it.
 */
const FOOT = '#0D0C11';

/** How wide the rail is, before any safe-area inset. */
export const RAIL = 56;

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));

export type Page = 'archive' | 'settings';

const PAGES = [
  { name: 'archive', label: 'Archive', Icon: ArchiveIcon },
  { name: 'settings', label: 'Settings', Icon: SettingsIcon },
] as const;

/**
 * The rail on the far left: an icon per leaf (the open one in the accent
 * color, with a bar at the rail's edge). At its foot, in another shade and always
 * there: + to add a leaf via the icon picker, the archive and the settings.
 * Leaves that are scrolled out of sight under the foot go under its shadow.
 * A press on the open leaf, or a right-click (a long press on Android) on any,
 * opens its menu. With a mouse, drag one up or down to reorder.
 */
export function LeafBar({
  leaves,
  activeId,
  adding,
  onSelect,
  onAdd,
  menuId,
  onMenu,
  onMove,
  page,
  onPage,
}: {
  leaves: LeafMeta[];
  /** Null while the settings are open instead. */
  activeId: string | null;
  /** The icon picker is open. */
  adding: boolean;
  onSelect: (id: string) => void;
  /** Hears how far down the window the + is, for the picker to go beside. */
  onAdd: (at: number) => void;
  /** The leaf whose menu is open. */
  menuId: string | null;
  /** Hears how far down the window the leaf is, for its menu to go beside. */
  onMenu: (id: string, at: number) => void;
  onMove: (id: string, toIndex: number) => void;
  /** What is open in place of a leaf. */
  page: Page | null;
  onPage: (page: Page) => void;
}) {
  const insets = useSafeAreaInsets();
  const plus = useRef<View>(null);
  // The leaf being dragged and how far. Ephemeral — only the drop is written
  // to the doc, so peers see one move, not every pixel of it.
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);
  // How far the leaves are from the end of their scroll: more are below.
  const scroll = useRef({ offset: 0, view: 0, all: 0 });
  const [more, setMore] = useState(false);
  const scrolled = (next: Partial<typeof scroll.current>) => {
    Object.assign(scroll.current, next);
    const { offset, view, all } = scroll.current;
    setMore(all - view - offset > 1);
  };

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
    <ThemedView type="frame" style={{ width: RAIL + insets.left }}>
      <ScrollView
        contentContainerStyle={[
          styles.list,
          {
            paddingTop: Spacing.three + insets.top,
            paddingLeft: insets.left,
          },
        ]}
        showsVerticalScrollIndicator={false}
        style={styles.leaves}
        scrollEventThrottle={32}
        onScroll={(e) => scrolled({ offset: e.nativeEvent.contentOffset.y })}
        onLayout={(e) => scrolled({ view: e.nativeEvent.layout.height })}
        onContentSizeChange={(_width, height) => scrolled({ all: height })}
      >
        {leaves.map((leaf, index) => (
          <LeafButton
            key={leaf.id}
            leaf={leaf}
            label={`Leaf ${index + 1} of ${leaves.length}, ${iconLabel(leaf.icon)}`}
            active={leaf.id === activeId}
            dragging={leaf.id === drag?.id}
            offset={offsetAt(index)}
            onSelect={onSelect}
            menu={leaf.id === menuId}
            onMenu={onMenu}
            onDrag={onDrag}
            onDrop={onDrop}
            onCancel={onCancel}
          />
        ))}
      </ScrollView>
      <View
        style={[
          styles.foot,
          more && styles.over,
          {
            marginLeft: insets.left,
            paddingBottom: Spacing.one + insets.bottom,
            backgroundColor: FOOT,
          },
        ]}
      >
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
            color={adding ? AccentColor : IconColors.green}
          />
        </Tap>
        {PAGES.map(({ name, label, Icon }) => (
          <Tap
            key={name}
            accessibilityLabel={label}
            aria-selected={page === name}
            onPress={() => onPage(name)}
            style={styles.button}
          >
            {page === name && <View style={styles.open} />}
            <Icon size={ICON} />
          </Tap>
        ))}
      </View>
    </ThemedView>
  );
}

function LeafButton({
  leaf,
  label,
  active,
  dragging,
  offset,
  menu,
  onSelect,
  onMenu,
  onDrag,
  onDrop,
  onCancel,
}: {
  leaf: LeafMeta;
  label: string;
  active: boolean;
  dragging: boolean;
  offset: number;
  /** Its menu is open. */
  menu: boolean;
  onSelect: (id: string) => void;
  onMenu: (id: string, at: number) => void;
  onDrag: (id: string, dy: number) => void;
  onDrop: (id: string, dy: number) => void;
  onCancel: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { id } = leaf;
  const button = useRef<View>(null);
  const openMenu = useCallback(
    () => button.current?.measureInWindow((_x, y) => onMenu(id, y)),
    [id, onMenu]
  );
  // Gestures must stay referentially stable while one runs (a recreated
  // gesture detaches mid-drag), so the callbacks they close over are stable
  // too — the rail's drag state changes every move, these don't.
  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_, success) => {
        if (!success) return;
        if (active) openMenu();
        else onSelect(id);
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
      .onStart(openMenu);
    return Gesture.Race(drag, hold, tap);
  }, [id, active, onSelect, openMenu, onDrag, onDrop, onCancel]);

  // Right-click is a DOM event RN's types don't list; RN Web forwards it.
  const contextMenu =
    Platform.OS === 'web'
      ? {
          onContextMenu: (e: { preventDefault: () => void }) => {
            e.preventDefault();
            openMenu();
          },
        }
      : {};

  return (
    <GestureDetector gesture={gesture}>
      <View
        ref={button}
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
            backgroundColor:
              hovered || menu ? theme.backgroundSelected : 'transparent',
            transform: [{ translateY: offset }],
          },
          dragging && styles.dragging,
        ]}
        collapsable={false}
      >
        {active && <View style={styles.open} />}
        <LeafIcon name={leaf.icon} size={ICON} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  leaves: {
    flex: 1,
  },
  foot: {
    alignItems: 'center',
    gap: GAP,
    paddingTop: Spacing.two,
    // Over the leaves, for its shadow to fall on them.
    zIndex: 1,
  },
  over: {
    boxShadow: '0 -10px 12px rgba(0, 0, 0, 0.45)',
  },
  list: {
    alignItems: 'center',
    gap: GAP,
    // Clear of the line over the foot.
    paddingBottom: Spacing.two,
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
