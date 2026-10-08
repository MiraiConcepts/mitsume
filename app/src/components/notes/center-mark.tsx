import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { CENTER_SLOT } from '@/notes/canvas-math';

import type { SharedValue } from 'react-native-reanimated';

/**
 * The app mark in the canvas's centre slot, which new text cards ring
 * around (see placeInRings). Not an item: it isn't in the doc, can't be
 * selected or dragged, and lets every gesture through to the canvas.
 */
export function CenterMark({
  tx,
  ty,
  zoom,
}: {
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
}) {
  const animated = useAnimatedStyle(() => {
    const z = zoom.value;
    return {
      transform: [
        { translateX: CENTER_SLOT.x * z + tx.value },
        { translateY: CENTER_SLOT.y * z + ty.value },
        { scale: z },
      ],
    };
  });
  return (
    <Animated.View style={[styles.tile, animated]}>
      <Image
        source={require('@/assets/images/mark.png')}
        style={styles.glyph}
        contentFit="contain"
        tintColor={OnAccentColor}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: CENTER_SLOT.w,
    height: CENTER_SLOT.h,
    transformOrigin: 'top left',
    borderRadius: Spacing.one,
    backgroundColor: AccentColor,
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  glyph: {
    width: '70%',
    height: '70%',
  },
});
