import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MinusIcon, PlusIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { ReactNode } from 'react';

const HEIGHT = 36;
const ICON = 20;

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
  /** Present while pinned (or always, where the canvas doesn't auto-fit). */
  onFit?: () => void;
}) {
  const theme = useTheme();
  // Clear of Android's navigation bar (the app draws edge to edge).
  const insets = useSafeAreaInsets();
  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.container,
        {
          borderColor: theme.border,
          bottom: Spacing.three + insets.bottom,
          right: Spacing.three + insets.right,
        },
      ]}
    >
      <ZoomButton label="Zoom out" onPress={() => onStep(-1)}>
        <MinusIcon size={ICON} color={theme.textSecondary} />
      </ZoomButton>
      <ZoomButton label={`${percent}%, back to 100%`} onPress={onReset}>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.percent}
        >
          {percent}%
        </ThemedText>
      </ZoomButton>
      <ZoomButton label="Zoom in" onPress={() => onStep(1)}>
        <PlusIcon size={ICON} color={theme.textSecondary} />
      </ZoomButton>
      {onFit && (
        <ZoomButton label="Fit all cards" onPress={onFit}>
          <ThemedText
            type="small"
            themeColor="textSecondary"
            style={styles.fit}
          >
            Fit
          </ThemedText>
        </ZoomButton>
      )}
    </ThemedView>
  );
}

function ZoomButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tap
      accessibilityLabel={label}
      onPress={onPress}
      // The pill is slim for a finger; the canvas around it is free to take.
      hitSlop={{ top: Spacing.two, bottom: Spacing.two }}
      style={styles.button}
    >
      {children}
    </Tap>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    // Over everything on the canvas, selection chrome included (1_000_000):
    // cards pass under it, never across it.
    zIndex: 1_000_001,
  },
  button: {
    minWidth: HEIGHT + Spacing.one,
    height: HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  percent: {
    minWidth: 48,
    textAlign: 'center',
    // Digits of one width, so the pill doesn't twitch as you zoom.
    fontVariant: ['tabular-nums'],
  },
  fit: {
    paddingHorizontal: Spacing.two,
  },
});
