import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BreakIcon, CheckboxIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { VersionBadge } from '@/components/version-badge';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { SHORTCUT_LABELS, useShortcuts } from './use-shortcuts';

import type { EditorHub } from './editor-hub';
import type { ReactNode } from 'react';

/**
 * The legend across the foot of the window: what you can do to the note
 * you're typing in, and the keys for it. Pressing one does it too, as a phone
 * has no such keys.
 */
export function ShortcutBar({ hub }: { hub: EditorHub }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  useShortcuts(hub);
  // The keyboard covers the navigation bar, so there is nothing to clear.
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', () => setKeyboard(true)),
      Keyboard.addListener('keyboardDidHide', () => setKeyboard(false)),
    ];
    return () => subs.forEach((sub) => sub?.remove());
  }, []);

  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.bar,
        {
          borderTopColor: theme.backgroundSelected,
          paddingBottom: Spacing.two + (keyboard ? 0 : insets.bottom),
          paddingLeft: Spacing.three + insets.left,
          paddingRight: Spacing.two + insets.right,
        },
      ]}
    >
      <Entry
        label="Checkbox"
        keys={SHORTCUT_LABELS.box}
        onPress={() => hub.press(hub.toggleBox)}
      >
        <CheckboxIcon size={20} color={theme.textSecondary} />
      </Entry>
      <Entry
        label="New card"
        keys={SHORTCUT_LABELS.break}
        onPress={() => hub.press(hub.insertBreak)}
      >
        <BreakIcon size={20} color={theme.textSecondary} />
      </Entry>
      <View style={styles.space} />
      <VersionBadge />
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
  keys: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      focusable={false}
      hitSlop={Spacing.two}
      {...keepFocus}
      style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
    >
      {children}
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedView type="backgroundSelected" style={styles.keys}>
        <ThemedText type="small">{keys}</ThemedText>
      </ThemedView>
    </Pressable>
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
    gap: Spacing.four,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
  },
  pressed: {
    opacity: 0.5,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  keys: {
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  space: {
    flex: 1,
  },
});
