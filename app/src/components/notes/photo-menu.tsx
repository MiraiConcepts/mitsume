import { useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import { useDismiss } from '@/hooks/use-dismiss';
import { useModalFocus } from '@/hooks/use-modal-focus';

import { MENU_ROW, MENU_WIDTH, MenuRow } from './menu-row';

import type { ViewStyle } from 'react-native';
import type { PhotoAction } from './photo-actions';

/** At the pointer, over the whole window (web). Esc or a press closes it. */
export function PhotoMenu({
  x,
  y,
  actions,
  onClose,
}: {
  x: number;
  y: number;
  actions: PhotoAction[];
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const modal = useRef<View>(null);
  useDismiss(onClose);
  useModalFocus(modal);
  const tall = actions.length * MENU_ROW + 2 * Spacing.one;
  return (
    <View ref={modal} style={[styles.over, inWindow]} aria-modal>
      <Pressable
        accessibilityLabel="Close"
        onPress={onClose}
        focusable={false}
        tabIndex={-1}
        style={StyleSheet.absoluteFill}
      />
      <ThemedView
        type="backgroundElement"
        style={[
          styles.menu,
          {
            borderColor: theme.border,
            left: Math.min(x, width - MENU_WIDTH - Spacing.two),
            top: Math.min(y, height - tall - Spacing.two),
          },
        ]}
      >
        {actions.map(({ label, Icon, onPress }) => (
          <MenuRow
            key={label}
            label={label}
            Icon={Icon}
            onPress={() => {
              onClose();
              onPress();
            }}
          />
        ))}
      </ThemedView>
    </View>
  );
}

/** The pointer's place is the window's, not that of what this is put in. */
const inWindow = Platform.select({
  web: { position: 'fixed' } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  over: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
  },
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    paddingVertical: Spacing.one,
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  },
});
