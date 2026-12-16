import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import type { Ref } from 'react';
import type { PressableProps, StyleProp, View, ViewStyle } from 'react-native';

/**
 * The app's button: a Pressable that answers the pointer the same way
 * everywhere. It dims while pressed and, under a mouse, takes a tint
 * (`hover={false}` for one that is already filled with a color).
 */
export function Tap({
  style,
  hover = true,
  ...rest
}: Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  hover?: boolean;
  ref?: Ref<View>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={(state) => [
        style,
        // RN Web adds `hovered`; RN's own types don't know it.
        hover &&
          (state as { hovered?: boolean }).hovered && {
            backgroundColor: theme.backgroundSelected,
          },
        state.pressed && styles.pressed,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
});
