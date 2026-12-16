import { StyleSheet, View } from 'react-native';

import { CanvasIcon, NotesIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { LeafView } from '@/notes/viewport-memory';

const VIEWS = [
  { view: 'notes', label: 'Notes', Icon: NotesIcon },
  { view: 'canvas', label: 'Canvas', Icon: CanvasIcon },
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
      {VIEWS.map(({ view, label, Icon }) => {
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
            <Icon size={20} color={on ? OnAccentColor : theme.textSecondary} />
          </Tap>
        );
      })}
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
});
