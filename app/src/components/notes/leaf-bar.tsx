/* eslint-disable react-hooks/refs --
 * As in canvas-view: the gestures' callbacks read a ref (where the button is,
 * for its menu). They run on events, not in render, which the rule can't see.
 */
import { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ArchiveIcon,
  LeafIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { IconColors } from '@/constants/leaf-colors';
import { AccentColor, Spacing, theme } from '@/constants/theme';
import { webCursor } from '@/utils/web-cursor';
import { iconLabel } from '@/notes/leaf-icon-name';
import { RAIL_BUTTON, RAIL_GAP, RAIL_STEP, dropAt } from '@/notes/rail-drag';

import type { LeafMeta } from '@/notes/types';

/** The rail's one margin: beside a button, between two, and at each line. */
const GAP = RAIL_GAP;
const BUTTON = RAIL_BUTTON;
const ICON = 28;
/** One rail slot: a button plus the gap below it. */
export const STEP = RAIL_STEP;
/** Distinguishes a drag from a click. */
const DRAG_MIN_DISTANCE = 4;

/** How wide the rail is, before any safe-area inset. */
export const RAIL = 56;

export type Page = 'archive' | 'settings';

const PAGES = [
  { name: 'archive', label: 'Archive', Icon: ArchiveIcon },
  { name: 'settings', label: 'Settings', Icon: SettingsIcon },
] as const;

/**
 * The rail on the far left: at its head, over a line, the search (where
 * `onSearch` is given: a wide screen has it in the bar at the foot); then an
 * icon per leaf (the open one in the accent color, with a bar at the rail's
 * edge), the pinned ones first and a line under
 * them. At its foot, under a line and always
 * there: + to add a leaf via the icon picker, the archive and the settings.
 * A press on the open leaf, or a right-click (a long press on Android) on any,
 * opens its menu. With a mouse, drag one up or down to reorder, over the line
 * to pin it and under it to let it go.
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
  searching,
  onSearch,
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
  onMove: (id: string, toIndex: number, pinned: boolean) => void;
  /** What is open in place of a leaf. */
  page: Page | null;
  onPage: (page: Page) => void;
  /** The search is open, beside its button. */
  searching: boolean;
  onSearch?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const plus = useRef<View>(null);
  // The leaf being dragged and how far. Ephemeral — only the drop is written
  // to the doc, so peers see one move, not every pixel of it.
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);

  const onDrag = useCallback((id: string, dy: number) => {
    setDrag({ id, dy });
  }, []);
  const onDrop = useCallback(
    (id: string, dy: number) => {
      setDrag(null);
      const from = leaves.findIndex((leaf) => leaf.id === id);
      // Archived meanwhile, on another device.
      if (from < 0) return;
      const { index, pinned } = dropAt(leaves, from, dy);
      if (index !== from || pinned !== leaves[from].pinned)
        onMove(id, index, pinned);
    },
    [leaves, onMove]
  );
  const onCancel = useCallback(() => setDrag(null), []);

  // Mid-drag the list keeps its order (moving DOM nodes would drop the
  // pointer); the dragged button follows the pointer and the ones it passes
  // shift a slot to make room.
  const from = drag ? leaves.findIndex((leaf) => leaf.id === drag.id) : -1;
  const drop = drag && from >= 0 ? dropAt(leaves, from, drag.dy) : null;
  const to = drop?.index ?? -1;
  // Over it, the line makes room too; gone from over it, it closes up.
  const lineOffset =
    drop && drop.pinned !== leaves[from].pinned
      ? drop.pinned
        ? STEP
        : -STEP
      : 0;
  const offsetAt = (index: number): number => {
    if (!drag || !drop) return 0;
    if (index === from) return drag.dy;
    if (from < to && index > from && index <= to) return -STEP;
    if (to < from && index >= to && index < from) return STEP;
    return 0;
  };

  return (
    <ThemedView type="frame" style={{ width: RAIL + insets.left }}>
      {onSearch && (
        <View
          style={[
            styles.head,
            {
              marginLeft: insets.left,
              paddingTop: GAP + insets.top,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <Tap
            accessibilityLabel="Search"
            aria-selected={searching}
            onPress={onSearch}
            style={[
              styles.button,
              searching && { backgroundColor: theme.backgroundSelected },
            ]}
          >
            <SearchIcon
              size={ICON}
              color={searching ? AccentColor : IconColors.grey}
            />
          </Tap>
        </View>
      )}
      <ScrollView
        contentContainerStyle={[
          styles.list,
          { paddingLeft: insets.left },
          // With no head over it, it is the list that clears the top edge.
          !onSearch && { paddingTop: GAP + insets.top },
        ]}
        showsVerticalScrollIndicator={false}
        style={styles.leaves}
      >
        {leaves.map((leaf, index) => (
          <Fragment key={leaf.id}>
            {index > 0 && leaves[index - 1].pinned && !leaf.pinned && (
              <View
                style={[
                  styles.line,
                  {
                    backgroundColor: theme.border,
                    transform: [{ translateY: lineOffset }],
                  },
                ]}
              />
            )}
            <LeafButton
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
          </Fragment>
        ))}
      </ScrollView>
      <View
        style={[
          styles.foot,
          {
            marginLeft: insets.left,
            paddingBottom: GAP + insets.bottom,
            borderTopColor: theme.border,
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
            color={adding ? AccentColor : IconColors.grey}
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
            {/* One shade with the + and each other: what leaves have colours. */}
            <Icon size={ICON} color={IconColors.grey} />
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
  head: {
    alignItems: 'center',
    paddingBottom: GAP,
    borderBottomWidth: 1,
  },
  foot: {
    alignItems: 'center',
    gap: GAP,
    paddingTop: GAP,
    borderTopWidth: 1,
  },
  list: {
    alignItems: 'center',
    gap: GAP,
    // Clear of the lines under the head and over the foot.
    paddingVertical: GAP,
  },
  line: {
    alignSelf: 'stretch',
    height: 1,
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
