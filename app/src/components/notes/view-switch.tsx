import { StyleSheet, View } from 'react-native';

import { Tap } from '@/components/tap';
import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { LeafView } from '@/notes/viewport-memory';

const VIEWS = [
  { view: 'notes', label: 'Notes' },
  { view: 'canvas', label: 'Canvas' },
] as const;

/**
 * Notes or canvas: which half of the open leaf a narrow screen shows. The
 * one that's showing is filled with the accent color.
 */
export function ViewSwitch({
  view: current,
  onView,
}: {
  view: LeafView;
  onView: (view: LeafView) => void;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: theme.backgroundSelected }]}
    >
      {VIEWS.map(({ view, label }) => {
        const on = view === current;
        return (
          <Tap
            key={view}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: on }}
            onPress={() => onView(view)}
            hover={false}
            // The track is slim; the bar around it is free to take.
            hitSlop={{ top: Spacing.two, bottom: Spacing.two }}
            style={[styles.half, on && styles.on]}
          >
            <ViewGlyph
              view={view}
              color={on ? OnAccentColor : theme.textSecondary}
            />
          </Tap>
        );
      })}
    </View>
  );
}

/** Three lines for notes, a 2×2 grid for the canvas. */
function ViewGlyph({ view, color }: { view: LeafView; color: string }) {
  return view === 'notes' ? (
    <View style={styles.lines}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.line, { backgroundColor: color }]} />
      ))}
    </View>
  ) : (
    <View style={styles.grid}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.cell, { backgroundColor: color }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: Spacing.half,
    padding: Spacing.half,
    borderRadius: Spacing.one + Spacing.half,
  },
  half: {
    width: 44,
    height: 32,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  on: {
    backgroundColor: AccentColor,
  },
  lines: {
    gap: 3,
  },
  line: {
    width: 16,
    height: 2,
    borderRadius: 1,
  },
  grid: {
    width: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  cell: {
    width: 6,
    height: 6,
    borderRadius: 1,
  },
});
