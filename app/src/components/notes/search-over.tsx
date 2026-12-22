import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import { useDismiss } from '@/hooks/use-dismiss';
import { useModalFocus } from '@/hooks/use-modal-focus';

import type { Room } from './rail-popover';
import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

const WIDTH = 600;
/** How far down the window its top is, as a part of the window's height. */
const DOWN = 0.18;

/**
 * A card over the middle of a wide window, a little above its center, with
 * all else gone dark behind it: where the search is on a computer. A press
 * anywhere else or Esc closes it. It fills what it is put in.
 */
export function SearchOver({
  onClose,
  children,
}: {
  onClose: () => void;
  children: (room: Room) => ReactNode;
}) {
  const [area, setArea] = useState<Room | null>(null);
  const modal = useRef<View>(null);
  useDismiss(onClose);
  useModalFocus(modal);
  const top = area ? Math.round(area.height * DOWN) : 0;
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
        style={[StyleSheet.absoluteFill, styles.dim]}
      />
      {area && (
        <ThemedView
          type="backgroundElement"
          style={[styles.card, { top, borderColor: theme.border }]}
        >
          {children({
            width: Math.min(WIDTH, area.width - 2 * Spacing.four),
            // As much again is left under it as there is over it.
            height: area.height - 2 * top,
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
    alignItems: 'center',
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
