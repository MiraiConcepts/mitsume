import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AddIcon,
  AttachIcon,
  BreakIcon,
  CameraIcon,
  CheckboxIcon,
  PhotoIcon,
} from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';

import { attach } from './attach';
import {
  ACTION_KEYS,
  HAS_CAMERA,
  SHORTCUT_LABELS,
  useShortcuts,
} from './use-shortcuts';
import { ViewSwitch } from './view-switch';

import type { EditorHub } from './editor-hub';
import type { PhotoAction } from './photo-actions';
import type { LeafView } from './view-switch';
import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

/**
 * The bar at the foot, beside the rail and under whatever is open: what you
 * can do to the note you're typing in, or to the photo you selected. The same
 * buttons on every screen; a wide one has room for the keys too, and a narrow
 * one (`switcher` given) has the switch between the leaf's notes and canvas.
 */
export function ShortcutBar({
  hub,
  keyboard,
  switcher,
  actions,
  onUse,
}: {
  hub: EditorHub;
  /** The on-screen keyboard is up: it covers the navigation bar, so there is
   * nothing below the bar to clear. */
  keyboard: boolean;
  switcher?: { view: LeafView; onView: (view: LeafView) => void };
  /** For the photo or file that is selected, in place of the rest. */
  actions: PhotoAction[] | null;
  /** Does it once the leaf is there to do it to: a page can be in its place. */
  onUse: (action: () => void) => void;
}) {
  const insets = useSafeAreaInsets();
  useShortcuts(hub);
  const compact = switcher !== undefined;
  // For a finger, or for a pointer.
  const size = compact ? 24 : 20;
  const gap = compact ? Spacing.two : Spacing.one;

  const entries = actions ? (
    actions.map(({ label, keys, Icon, onPress }) => (
      <Entry
        key={label}
        finger={compact}
        label={label}
        keys={compact ? undefined : ACTION_KEYS[keys]}
        onPress={onPress}
      >
        <Icon size={size} />
      </Entry>
    ))
  ) : (
    <>
      {HAS_CAMERA ? (
        <>
          <Entry
            finger={compact}
            label="Take a photo"
            onPress={() => onUse(() => void attach('camera', hub))}
          >
            <CameraIcon size={size} />
          </Entry>
          <Entry
            finger={compact}
            label="Add photos"
            onPress={() => onUse(() => void attach('photos', hub))}
          >
            <PhotoIcon size={size} />
          </Entry>
          <Entry
            finger={compact}
            label="Attach files"
            onPress={() => onUse(() => void attach('files', hub))}
          >
            <AttachIcon size={size} />
          </Entry>
        </>
      ) : (
        <Entry
          finger={compact}
          label="Add photos or files"
          onPress={() => onUse(() => void attach('files', hub))}
        >
          <AddIcon size={size} />
        </Entry>
      )}
      <Entry
        finger={compact}
        label="Checkbox"
        keys={compact ? undefined : SHORTCUT_LABELS.box}
        onPress={() => onUse(() => hub.press(hub.toggleBox))}
      >
        <CheckboxIcon size={size} />
      </Entry>
      <Entry
        finger={compact}
        label="New card"
        keys={compact ? undefined : SHORTCUT_LABELS.break}
        onPress={() => onUse(() => hub.press(hub.insertBreak))}
      >
        <BreakIcon size={size} />
      </Entry>
    </>
  );
  return (
    <ThemedView
      style={[
        styles.bar,
        compact && styles.compact,
        {
          borderTopColor: theme.border,
          paddingTop: gap,
          paddingBottom: gap + (keyboard ? 0 : insets.bottom),
          paddingLeft: Spacing.three + insets.left,
          paddingRight: Spacing.two + insets.right,
        },
      ]}
    >
      {switcher && <ViewSwitch {...switcher} />}
      <View style={styles.space} />
      <View style={[styles.entries, compact && styles.close]}>{entries}</View>
    </ThemedView>
  );
}

function Entry({
  label,
  keys,
  finger = false,
  onPress,
  children,
}: {
  label: string;
  /** The keys for it, beside its icon, if it has any. */
  keys?: string;
  /** As large as one needs. */
  finger?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Tap
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      focusable={false}
      // Side by side, they would reach into each other.
      hitSlop={{ top: Spacing.two, bottom: Spacing.two }}
      {...keepFocus}
      style={finger ? styles.finger : styles.entry}
    >
      {children}
      {keys && (
        <View style={styles.keys}>
          {keys.split(' ').map((key) => (
            <View key={key} style={styles.key}>
              <ThemedText themeColor="textSecondary" style={styles.keyText}>
                {key}
              </ThemedText>
            </View>
          ))}
        </View>
      )}
      {hovered && !finger && (
        <View style={[styles.name, oneLine]} aria-hidden>
          <ThemedText type="small">{label}</ThemedText>
        </View>
      )}
    </Tap>
  );
}

/** As wide as its words, over a button that is narrower. */
const oneLine = Platform.select({
  web: { width: 'max-content' } as unknown as ViewStyle,
});

/** On web a press takes the caret out of the note, unless it's told not to. */
const keepFocus = Platform.select({
  web: {
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  },
});

/** A step up from theme.border, which is the tint itself. */
const KEY_EDGE = '#4A4856';

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    // The page's color, not the rail's, which goes on past it to the foot.
    borderTopWidth: StyleSheet.hairlineWidth,
    // What a button is called shows over the leaf.
    zIndex: 1,
  },
  compact: {
    gap: Spacing.two,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    height: 28,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.one,
  },
  finger: {
    width: 44,
    height: 36,
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
  },
  keys: {
    flexDirection: 'row',
    gap: Spacing.half,
  },
  // Outlined, so that it is still there on the tint of a button you point at.
  key: {
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
    borderRadius: Spacing.one,
    borderWidth: 1,
    borderColor: KEY_EDGE,
    backgroundColor: theme.frame,
  },
  keyText: {
    fontSize: 12,
    lineHeight: 16,
  },
  name: {
    position: 'absolute',
    right: 0,
    bottom: '100%',
    marginBottom: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
    pointerEvents: 'none',
  },
  space: {
    flex: 1,
  },
  entries: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  // A narrow phone has little room for them beside the rail and the switch.
  close: {
    flexShrink: 1,
    gap: 0,
  },
});
