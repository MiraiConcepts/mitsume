import { StyleSheet, View } from 'react-native';

import { LeafIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { LeafIconBodies } from '@/constants/icon-paths';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Dialog } from './dialog';

import type { LeafIconName } from '@/constants/icon-paths';

const ICONS = Object.keys(LeafIconBodies) as LeafIconName[];
const CELL_SIZE = 48;
const ICON_SIZE = 24;

/**
 * "New leaf" dialog: pick an icon from the curated Basil set and the
 * leaf is created immediately.
 */
export function IconPicker({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (icon: LeafIconName) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  if (!visible) return null;
  return (
    <Dialog title="New leaf" message="Pick an icon for it." onClose={onClose}>
      <View style={styles.grid}>
        {ICONS.map((name) => (
          <Tap
            key={name}
            accessibilityLabel={name}
            onPress={() => onPick(name)}
            style={[styles.cell, { borderColor: theme.backgroundSelected }]}
          >
            <LeafIcon name={name} size={ICON_SIZE} color={theme.text} />
          </Tap>
        ))}
      </View>
      <Tap onPress={onClose} style={styles.cancel}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          Cancel
        </ThemedText>
      </Tap>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  // Circular, as the leaf will be in the rail.
  cell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderRadius: CELL_SIZE / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
  },
});
