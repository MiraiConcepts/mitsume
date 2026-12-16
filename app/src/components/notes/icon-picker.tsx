import { useEffect, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LeafIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { LeafIconBodies } from '@/constants/icon-paths';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { RAIL } from './leaf-bar';

import type { LeafIconName } from '@/constants/icon-paths';

const ICONS = Object.keys(LeafIconBodies) as LeafIconName[];
const CELL = 48;
const COLUMNS = 6;
const PADDING = Spacing.two;
/** Part of a row shows at the end, so you can tell there are more. */
const ROWS = 7.6;
/** Between it and the rail, and the least to the edges. */
const GAP = Spacing.two;

/**
 * The icons for a new leaf, beside the + they came from: picking one makes
 * the leaf, and a press anywhere else, Esc or Android's back closes them. It
 * fills what it is put in, which starts at the window's top left.
 */
export function IconPicker({
  at,
  onPick,
  onClose,
}: {
  /** How far down the + is. */
  at: number;
  onPick: (icon: LeafIconName) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [area, setArea] = useState<{ width: number; height: number } | null>(
    null
  );

  useEffect(() => {
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true;
      });
      return () => back.remove();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Not also for whatever is selected underneath.
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const left = RAIL + insets.left + GAP;
  const highest = insets.top + GAP;
  const frame = 2 * (PADDING + StyleSheet.hairlineWidth);
  const place = area && {
    columns: Math.min(
      COLUMNS,
      Math.floor((area.width - left - insets.right - GAP - frame) / CELL)
    ),
    height: Math.min(ROWS * CELL + PADDING, area.height - highest - GAP),
  };

  return (
    <View
      style={styles.over}
      onLayout={(e) => setArea(e.nativeEvent.layout)}
      accessibilityViewIsModal
    >
      <Pressable
        accessibilityLabel="Close"
        onPress={onClose}
        focusable={false}
        style={StyleSheet.absoluteFill}
      />
      {area && place && (
        <ThemedView
          type="backgroundElement"
          style={[
            styles.card,
            {
              borderColor: theme.border,
              left,
              // Level with the +, unless that is too far down.
              top: Math.max(
                highest,
                Math.min(at, area.height - place.height - GAP)
              ),
              width: place.columns * CELL + frame,
              height: place.height,
            },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.grid}
            keyboardShouldPersistTaps="handled"
          >
            {ICONS.map((name) => (
              <Tap
                key={name}
                accessibilityLabel={name}
                onPress={() => onPick(name)}
                style={styles.cell}
              >
                <LeafIcon name={name} size={28} color={theme.text} />
              </Tap>
            ))}
          </ScrollView>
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
  card: {
    position: 'absolute',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: PADDING,
  },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
