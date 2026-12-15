import { useEffect, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { AlertIcon, CheckIcon, TrashIcon, UndoIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, Colors, DangerColor, Spacing } from '@/constants/theme';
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
/** The dotted top edge. */
const DOTTED = 2;

const ICONS = { check: CheckIcon, alert: AlertIcon, trash: TrashIcon };

/**
 * Where toasts appear: the right of the view it's put in, at the bottom or
 * the top. Mount it
 * once, last, so it lies over everything, and show one with `showToast`.
 * The look and the timing are hitome's (components/snack-bar there).
 */
export function ToastHost({
  bottom,
  top,
  left = 0,
  right,
}: {
  bottom?: number;
  top?: number;
  left?: number;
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
    <View style={[styles.host, { bottom, top, left, paddingRight: right }]}>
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
      <View style={styles.top}>
        <DashedLine weight={DOTTED} dash={DOTTED} color={RULE_STRONG} />
      </View>
      <View style={styles.body}>
        <Icon
          size={ICON_SIZE}
          color={toast.icon === 'trash' ? DangerColor : AccentColor}
        />
        <ThemedText type="small" style={styles.message} numberOfLines={2}>
          {toast.message}
        </ThemedText>
      </View>
      {action && (
        <>
          <View style={styles.rule}>
            {/* Out of the flow: a drawing has a height of its own (150 px on
                the web), which would stretch the bar. */}
            <View style={StyleSheet.absoluteFill}>
              <DashedLine vertical weight={1} dash={3} color={RULE} />
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              dismissToast();
              action.onPress();
            }}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <UndoIcon size={ICON_SIZE} color={AccentColor} />
          </Pressable>
        </>
      )}
    </Animated.View>
  );
}

/** Drawn, because Android only dashes a border that goes all the way round. */
function DashedLine({
  vertical = false,
  weight,
  dash,
  color,
}: {
  vertical?: boolean;
  weight: number;
  dash: number;
  color: string;
}) {
  const mid = weight / 2;
  return (
    <Svg width={vertical ? weight : '100%'} height={vertical ? '100%' : weight}>
      <Line
        x1={vertical ? mid : 0}
        y1={vertical ? 0 : mid}
        x2={vertical ? mid : '100%'}
        y2={vertical ? '100%' : mid}
        stroke={color}
        strokeWidth={weight}
        strokeDasharray={`${dash} ${dash}`}
      />
    </Svg>
  );
}

/** The toast is dark in both schemes, and so are its lines. */
const RULE = '#3F4249';
const RULE_STRONG = '#5C6068';

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'flex-end',
    paddingLeft: Spacing.three,
    pointerEvents: 'box-none',
  },
  bar: {
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingTop: DOTTED,
    backgroundColor: Colors.dark.backgroundSelected,
  },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: DOTTED,
    pointerEvents: 'none',
  },
  body: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three - Spacing.one,
  },
  message: {
    color: Colors.dark.text,
    flexShrink: 1,
  },
  rule: {
    width: 1,
    pointerEvents: 'none',
  },
  action: {
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
