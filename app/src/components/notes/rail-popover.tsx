import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import { useDismiss } from '@/hooks/use-dismiss';
import { useModalFocus } from '@/hooks/use-modal-focus';

import { RAIL } from './leaf-bar';

import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

/** Between it and the rail, and the least to the edges. */
const GAP = Spacing.two;

/** The most room there is for what a popover holds. */
export type Room = { width: number; height: number };

/**
 * A card beside the button in the rail that opened it. A press anywhere else,
 * Esc or Android's back closes it. It fills what it is put in, which starts
 * at the window's top left.
 */
export function RailPopover({
  at,
  dim = false,
  onClose,
  children,
}: {
  /** How far down the button is. */
  at: number;
  /** All else goes dark behind it: it is about more than the rail. */
  dim?: boolean;
  onClose: () => void;
  children: (room: Room) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [area, setArea] = useState<Room | null>(null);
  const [height, setHeight] = useState<number | null>(null);

  const modal = useRef<View>(null);
  useDismiss(onClose);
  useModalFocus(modal);

  const left = RAIL + insets.left + GAP;
  const highest = insets.top + GAP;
  // Clear of the navigation bar too, and then some: a card that touches the
  // foot of the screen looks cut off.
  const lowest = insets.bottom + Spacing.three;
  const border = 2 * StyleSheet.hairlineWidth;
  return (
    <View
      ref={modal}
      style={styles.over}
      onLayout={(e) => setArea(e.nativeEvent.layout)}
      accessibilityViewIsModal
      // The notes' own keys stay out of it.
      aria-modal
    >
      <Pressable
        accessibilityLabel="Close"
        onPress={onClose}
        focusable={false}
        tabIndex={-1}
        style={[StyleSheet.absoluteFill, dim && styles.dim]}
      />
      {area && (
        <ThemedView
          type="backgroundElement"
          onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
          style={[
            styles.card,
            {
              borderColor: theme.border,
              left,
              // Level with the button, unless that is too far down.
              top: Math.max(
                highest,
                Math.min(at, area.height - (height ?? 0) - lowest)
              ),
              // Its place depends on how tall it is.
              opacity: height === null ? 0 : 1,
            },
          ]}
        >
          {children({
            width: area.width - left - insets.right - GAP - border,
            height: area.height - highest - lowest - border,
          })}
        </ThemedView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  over: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
  },
  // Dark, and on web out of focus too (native has no such blur).
  dim: {
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    ...Platform.select({
      web: { backdropFilter: 'blur(6px)' } as unknown as ViewStyle,
    }),
  },
  card: {
    position: 'absolute',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
  },
});
