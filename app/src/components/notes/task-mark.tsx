import { Platform, StyleSheet, Text, View } from 'react-native';

import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { ViewStyle } from 'react-native';

/** A task's box as it's drawn, ticked or not, on a card and in the notes. */
export function TaskMark({
  checked,
  size,
}: {
  checked: boolean;
  size: number;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.box,
        pointer,
        {
          width: size,
          height: size,
          borderColor: checked ? AccentColor : theme.textSecondary,
          backgroundColor: checked ? AccentColor : 'transparent',
        },
      ]}
    >
      {checked && (
        <Text
          style={{
            color: OnAccentColor,
            fontSize: size * 0.8,
            lineHeight: size,
            fontWeight: 700,
          }}
        >
          ✓
        </Text>
      )}
    </View>
  );
}

const pointer = Platform.select({
  web: { cursor: 'pointer' } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  box: {
    borderWidth: 1.5,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
