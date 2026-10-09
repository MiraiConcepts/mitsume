import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/**
 * Discreet zoom readout in the canvas corner: − / current % / +, and Fit
 * while the camera is pinned (it goes back to fitting the cards). Tapping
 * the percentage goes back to 100% (HOME_ZOOM).
 */
export function ZoomControl({
  percent,
  onStep,
  onReset,
  onFit,
}: {
  percent: number;
  /** direction: +1 zoom in, −1 zoom out (parent zooms at viewport center). */
  onStep: (direction: 1 | -1) => void;
  onReset: () => void;
  /** Present only while pinned. */
  onFit?: () => void;
}) {
  return (
    <ThemedView type="backgroundElement" style={styles.container}>
      <ZoomButton label="−" onPress={() => onStep(-1)} />
      <Pressable
        onPress={onReset}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.percent}
        >
          {percent}%
        </ThemedText>
      </Pressable>
      <ZoomButton label="+" onPress={() => onStep(1)} />
      {onFit && <ZoomButton label="Fit" onPress={onFit} />}
    </ThemedView>
  );
}

function ZoomButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <ThemedText type="small" themeColor="textSecondary" style={styles.button}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: Spacing.three,
    right: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.one,
    // Over everything on the canvas, selection chrome included (1_000_000):
    // cards pass under it, never across it.
    zIndex: 1_000_001,
  },
  button: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  percent: {
    minWidth: 48,
    textAlign: 'center',
    paddingVertical: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
});
