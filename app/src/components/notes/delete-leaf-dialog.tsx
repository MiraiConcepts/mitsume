import { StyleSheet, View } from 'react-native';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { DangerColor, OnAccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Dialog } from './dialog';

/**
 * "Delete this leaf?" confirm. Deleting a leaf can't be undone (its notepad,
 * images and their stored bytes all go), so it always asks first.
 */
export function DeleteLeafDialog({
  visible,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  if (!visible) return null;
  return (
    <Dialog
      title="Delete this leaf?"
      message="Its notes and images go too. This can’t be undone."
      onClose={onClose}
    >
      <View style={styles.actions}>
        <Tap
          onPress={onClose}
          style={[styles.button, { borderColor: theme.border }]}
        >
          <ThemedText type="smallBold" themeColor="textSecondary">
            Cancel
          </ThemedText>
        </Tap>
        <Tap
          onPress={onConfirm}
          hover={false}
          style={[styles.button, styles.danger]}
        >
          <ThemedText type="smallBold" style={styles.onDanger}>
            Delete
          </ThemedText>
        </Tap>
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    paddingTop: Spacing.three,
  },
  button: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
  danger: {
    backgroundColor: DangerColor,
    borderColor: DangerColor,
  },
  // Dark ink, as on the accent: the palette's red is too light for white.
  onDanger: {
    color: OnAccentColor,
  },
});
