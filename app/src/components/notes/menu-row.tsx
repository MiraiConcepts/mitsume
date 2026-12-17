import { StyleSheet, View } from 'react-native';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { Spacing, theme } from '@/constants/theme';

import type { ArchiveIcon } from '@/components/icons';

export const MENU_WIDTH = 216;
export const MENU_ROW = 48;

/** One thing to do, in a menu. */
export function MenuRow({
  label,
  Icon,
  onPress,
  off = false,
}: {
  label: string;
  Icon: typeof ArchiveIcon;
  onPress: () => void;
  off?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={off}
      style={[styles.row, off && styles.off]}
    >
      <Icon color={theme.textSecondary} />
      <ThemedText>{label}</ThemedText>
    </Tap>
  );
}

export function MenuLine() {
  return <View style={[styles.line, { backgroundColor: theme.border }]} />;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    height: MENU_ROW,
    paddingHorizontal: Spacing.three,
  },
  off: {
    opacity: 0.35,
  },
  line: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.one,
  },
});
