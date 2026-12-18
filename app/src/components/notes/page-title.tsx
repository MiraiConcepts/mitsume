import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AccentColor, bold } from '@/constants/theme';

import type { ReactNode } from 'react';

/** What a page in place of the open leaf is, at its top. */
export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <ThemedText
      accessibilityRole="header"
      style={[styles.title, bold(AccentColor)]}
    >
      {children}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 32,
    lineHeight: 40,
    color: AccentColor,
  },
});
