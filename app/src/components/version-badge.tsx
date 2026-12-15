import Constants from 'expo-constants';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';

/**
 * Build identifier at the right end of the shortcut bar (web + native).
 * `dev` marks debug builds so a phone with both variants installed is
 * unambiguous about which one is on screen.
 */
export function VersionBadge() {
  const version = Constants.expoConfig?.version ?? '?';
  return (
    <ThemedText
      themeColor="textSecondary"
      numberOfLines={1}
      style={styles.label}
    >
      v{version}
      {__DEV__ ? ' dev' : ''}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 10,
    lineHeight: 14,
    opacity: 0.55,
  },
});
