import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { DangerColor, OnAccentColor, Spacing } from '@/constants/theme';

/** Without the status bar, which it also goes behind. */
export const STRIP = 28;

/** Across the top while the server can't be reached. */
export function OfflineStrip({ waiting }: { waiting: number }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.strip,
        { height: STRIP + insets.top, paddingTop: insets.top },
      ]}
    >
      <ThemedText type="small" numberOfLines={1} style={styles.text}>
        {waiting > 0 ? `Offline · ${waiting} waiting to upload` : 'Offline'}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    backgroundColor: DangerColor,
  },
  text: {
    color: OnAccentColor,
  },
});
