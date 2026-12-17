import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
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
import { ACTION_KEYS, SHORTCUT_LABELS, useShortcuts } from './use-shortcuts';
import { ViewSwitch } from './view-switch';

import type { EditorHub } from './editor-hub';
import type { PhotoAction } from './photo-actions';
import type { LeafView } from './view-switch';
import type { ReactNode } from 'react';

/**
 * The bar across the foot of the window: what you can do to the note you're
 * typing in, or to the photo you selected. On a wide screen it is a legend, each with the keys for it. On a
 * narrow one (`switcher` given) they are buttons, as a phone has no such
 * keys (nor a way to paste photos, so it has buttons for those too), beside
 * the switch between the leaf's notes and its canvas.
 */
export function ShortcutBar({
  hub,
  keyboard,
  switcher,
  actions,
}: {
  hub: EditorHub;
  /** The on-screen keyboard is up: it covers the navigation bar, so there is
   * nothing below the bar to clear. */
  keyboard: boolean;
  switcher?: { view: LeafView; onView: (view: LeafView) => void };
  /** For the photo or file that is selected, in place of the rest. */
  actions: PhotoAction[] | null;
}) {
  const insets = useSafeAreaInsets();
  useShortcuts(hub);
  const compact = switcher !== undefined;

  const entries = actions ? (
    actions.map(({ label, keys, Icon, onPress }) => (
      <Entry
        key={label}
        label={label}
        keys={compact ? undefined : ACTION_KEYS[keys]}
        onPress={onPress}
      >
        <Icon size={compact ? 24 : 20} color={theme.textSecondary} />
      </Entry>
    ))
  ) : (
    <>
      <Entry
        label="Checkbox"
        keys={compact ? undefined : SHORTCUT_LABELS.box}
        onPress={() => hub.press(hub.toggleBox)}
      >
        <CheckboxIcon size={compact ? 24 : 20} color={theme.textSecondary} />
      </Entry>
      <Entry
        label="New card"
        keys={compact ? undefined : SHORTCUT_LABELS.break}
        onPress={() => hub.press(hub.insertBreak)}
      >
        <BreakIcon size={compact ? 24 : 20} color={theme.textSecondary} />
      </Entry>
    </>
  );
  return (
    <ThemedView
      type="frame"
      style={[
        styles.bar,
        compact && styles.compact,
        {
          paddingBottom: Spacing.two + (keyboard ? 0 : insets.bottom),
          paddingLeft: Spacing.three + insets.left,
          paddingRight: Spacing.two + insets.right,
        },
      ]}
    >
      {switcher ? (
        <>
          <ViewSwitch {...switcher} />
          <View style={styles.space} />
          {!actions && (
            <>
              <Entry
                label="Take a photo"
                onPress={() => void attach('camera', hub)}
              >
                <CameraIcon color={theme.textSecondary} />
              </Entry>
              <Entry
                label="Add photos"
                onPress={() => void attach('photos', hub)}
              >
                <PhotoIcon color={theme.textSecondary} />
              </Entry>
              <Entry
                label="Attach files"
                onPress={() => void attach('files', hub)}
              >
                <AttachIcon color={theme.textSecondary} />
              </Entry>
            </>
          )}
          {entries}
        </>
      ) : (
        <>
          {entries}
          <View style={styles.space} />
        </>
      )}
    </ThemedView>
  );
}

function Entry({
  label,
  keys,
  onPress,
  children,
}: {
  label: string;
  /** The keys for it; without them it is just its icon, as a button. */
  keys?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tap
      accessibilityLabel={label}
      onPress={onPress}
      focusable={false}
      // Side by side, they would reach into each other.
      hitSlop={{ top: Spacing.two, bottom: Spacing.two }}
      {...keepFocus}
      style={keys ? styles.entry : styles.iconEntry}
    >
      {children}
      {keys && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {label}
          </ThemedText>
          <ThemedView type="backgroundSelected" style={styles.keys}>
            <ThemedText type="small">{keys}</ThemedText>
          </ThemedView>
        </>
      )}
    </Tap>
  );
}

/** On web a press takes the caret out of the note, unless it's told not to. */
const keepFocus = Platform.select({
  web: {
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  },
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },
  compact: {
    gap: Spacing.two,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Spacing.one,
    paddingVertical: Spacing.half,
    paddingHorizontal: Spacing.one,
  },
  iconEntry: {
    width: 40,
    height: 36,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keys: {
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  space: {
    flex: 1,
  },
});
