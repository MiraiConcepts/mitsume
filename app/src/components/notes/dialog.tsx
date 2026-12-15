import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScrimColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { ReactNode } from 'react';

/**
 * The app's dialog: a titled card over a dimmed screen, with what it asks
 * below. Pressing beside it, Esc, or Android's back closes it.
 */
export function Dialog({
  title,
  message,
  onClose,
  children,
}: {
  title: string;
  message: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen}>
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          // Keyboard focus belongs to what the dialog offers.
          focusable={false}
          style={styles.scrim}
        />
        <ThemedView
          type="backgroundElement"
          accessibilityRole="alert"
          style={[styles.card, { borderColor: theme.border }]}
        >
          <ThemedText type="default" style={styles.title}>
            {title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {message}
          </ThemedText>
          {children}
        </ThemedView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.three,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: ScrimColor,
  },
  card: {
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    width: '100%',
    maxWidth: 360,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  title: {
    fontWeight: 700,
  },
});
