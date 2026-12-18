import { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { AlertIcon, ArchiveIcon, CheckIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, theme, Spacing } from '@/constants/theme';
import {
  currentToast,
  dismissToast,
  subscribeToToast,
  type Toast,
} from '@/utils/toast';

/** Long enough that Undo is still there once the mistake sinks in. */
const ACTION_MS = 8_000;
/** Nothing to do about it: read and gone. */
const PLAIN_MS = 4_000;
const FADE_MS = 160;
const ICON_SIZE = 20;

const ICONS = { check: CheckIcon, alert: AlertIcon, archive: ArchiveIcon };

/**
 * Where toasts appear: at the bottom right of the view it's put in. Mount it
 * once, last, so it lies over everything, and show one with `showToast`.
 * The timing is hitome's (components/snack-bar there).
 */
export function ToastHost({
  bottom,
  right,
}: {
  bottom: number;
  right: number;
}) {
  const toast = useSyncExternalStore(
    subscribeToToast,
    currentToast,
    currentToast
  );
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismissToast, toast.action ? ACTION_MS : PLAIN_MS);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <View style={[styles.host, { bottom, paddingRight: right }]}>
      {toast && <ToastBar key={toast.id} toast={toast} />}
    </View>
  );
}

function ToastBar({ toast }: { toast: Toast }) {
  const Icon = ICONS[toast.icon];
  const { action } = toast;
  return (
    <Animated.View
      entering={FadeIn.duration(FADE_MS)}
      exiting={FadeOut.duration(FADE_MS)}
      style={styles.bar}
      role="status"
      aria-live="polite"
    >
      <View style={styles.body}>
        <Icon size={ICON_SIZE} />
        <ThemedText type="small" style={styles.message} numberOfLines={2}>
          {toast.message}
        </ThemedText>
      </View>
      {action && (
        <Tap
          accessibilityLabel={action.label}
          onPress={() => {
            dismissToast();
            action.onPress();
          }}
          style={styles.action}
        >
          <ThemedText type="small" style={styles.actionText}>
            {action.label}
          </ThemedText>
        </Tap>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'flex-end',
    paddingLeft: Spacing.three,
    pointerEvents: 'box-none',
  },
  // As the zoom control under it, and the menus.
  bar: {
    maxWidth: 480,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'stretch',
    overflow: 'hidden',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
    backgroundColor: theme.backgroundElement,
  },
  body: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingLeft: Spacing.three - Spacing.one,
    paddingRight: Spacing.three,
  },
  message: {
    color: theme.text,
    flexShrink: 1,
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: theme.border,
  },
  actionText: {
    color: AccentColor,
  },
});
