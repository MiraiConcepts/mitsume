import { Platform, StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/tap';
import { Spacing, theme } from '@/constants/theme';
import { showBoxes, taskLines } from '@/notes/text-edit';
import { useSettings } from '@/settings/settings';

import { TaskMark } from './task-mark';

import type { StyleProp, TextStyle } from 'react-native';

const SIZE = 18;

/**
 * Over a note's field: a box to tick in each place the field leaves blank for
 * one (see showBoxes). The text is laid out once more, unseen and line by
 * line, so that every box is on its line in the same frame as the typing that
 * moved it, however the lines above it wrap.
 */
export function TaskBoxes({
  text,
  style,
  size = SIZE,
  background,
  onToggle,
}: {
  text: string;
  /** The field's own, so that the lines wrap alike. */
  style: StyleProp<TextStyle>;
  size?: number;
  /** What the note is on, to fade what is done into. */
  background: string;
  onToggle: (line: number) => void;
}) {
  const { textSecondary } = theme;
  const { crossOut } = useSettings();
  const lines = taskLines(text);
  if (lines.length === 0) return null;
  return (
    <View style={styles.over}>
      {lines.map(({ line, task }, index) => (
        <View key={index} style={styles.line}>
          <Text {...unseen} style={[style, styles.unseen]}>
            {/* An empty line is as tall as any. */}
            {showBoxes(line) || ' '}
          </Text>
          {task?.checked && crossOut && (
            <View style={styles.done}>
              <View style={[styles.fade, { backgroundColor: background }]} />
              <Text {...unseen} style={[style, { color: textSecondary }]}>
                {showBoxes(line).slice(0, line.length - task.label.length)}
                <Text style={styles.crossed}>{task.label}</Text>
              </Text>
            </View>
          )}
          {task && (
            <View style={styles.marker}>
              {task.indent !== '' && (
                <Text {...unseen} style={[style, styles.unseen]}>
                  {task.indent}
                </Text>
              )}
              <Tap
                accessibilityRole="checkbox"
                accessibilityLabel={task.label || 'Task'}
                accessibilityState={{ checked: task.checked }}
                aria-checked={task.checked}
                hover={false}
                // The caret stays in the note.
                focusable={false}
                {...keepFocus}
                onPress={() => onToggle(index)}
                hitSlop={{ left: Spacing.three, right: Spacing.one }}
                style={styles.box}
              >
                <Text {...unseen} style={[style, styles.unseen, styles.slot]}>
                  {' '}
                </Text>
                <TaskMark checked={task.checked} size={size} />
              </Tap>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

/** Only there for its size. */
const unseen = {
  'aria-hidden': true,
  accessible: false,
  importantForAccessibility: 'no',
  // As the field breaks its lines.
  textBreakStrategy: 'simple',
} as const;

const keepFocus = Platform.select({
  web: {
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  },
});

const styles = StyleSheet.create({
  over: {
    ...StyleSheet.absoluteFill,
    pointerEvents: 'box-none',
  },
  line: {
    pointerEvents: 'box-none',
  },
  unseen: {
    // Android draws text colored transparent in black.
    opacity: 0,
    pointerEvents: 'none',
    userSelect: 'none',
  },
  // Over the field's own words, which can't be struck through there.
  done: {
    ...StyleSheet.absoluteFill,
    pointerEvents: 'none',
    userSelect: 'none',
  },
  // Not all the way, or it would hide the caret and what is selected.
  fade: {
    ...StyleSheet.absoluteFill,
    opacity: 0.6,
  },
  crossed: {
    textDecorationLine: 'line-through',
  },
  marker: {
    position: 'absolute',
    top: 0,
    left: 0,
    flexDirection: 'row',
    pointerEvents: 'box-none',
  },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  // As tall as a line, and no wider than nothing.
  slot: {
    width: 0,
  },
});
