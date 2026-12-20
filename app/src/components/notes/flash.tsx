import { useEffect } from 'react';
import { StyleSheet } from 'react-native';

import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { IconColors } from '@/constants/leaf-colors';
import { AccentColor, Spacing } from '@/constants/theme';
import { useFlash } from '@/utils/flash';

import type { StyleProp, ViewStyle } from 'react-native';

const STRONGEST = 0.45;
const IN_MS = 70;
const OUT_MS = 420;

/**
 * Over a photo, a note or a card: lit for a moment when something was done
 * to it (see flash), in the accent for done and red for can't.
 */
export function Flash({
  id,
  style,
}: {
  id: string;
  style?: StyleProp<ViewStyle>;
}) {
  const mark = useFlash(id);
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (!mark) return;
    opacity.value = withSequence(
      withTiming(STRONGEST, { duration: IN_MS }),
      withTiming(0, { duration: OUT_MS })
    );
  }, [mark, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (!mark) return null;
  return (
    <Animated.View
      style={[
        styles.flash,
        {
          backgroundColor: mark.kind === 'no' ? IconColors.red : AccentColor,
        },
        style,
        animated,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  flash: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: 'none',
    borderRadius: Spacing.one,
  },
});
