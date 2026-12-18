import { useLayoutEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/tap';
import { AccentColor, Spacing, bold, theme } from '@/constants/theme';
import { HEADING_SCALE, lettersWidth } from '@/notes/fit-text';
import { placesIn } from '@/notes/note-look';
import { useSettings } from '@/settings/settings';

import { HeadingCaret } from './heading-caret';
import { TaskMark } from './task-mark';
import { useHeadingPress } from './use-heading-press';

import type { noteLook } from '@/notes/note-look';
import type { Selection } from '@/notes/text-edit';
import type { RefObject } from 'react';
import type { StyleProp, TextInput, TextStyle } from 'react-native';

const SIZE = 18;
/** At the end of a line, for the caret. */
const CARET_ROOM = 4;
/** Markdown's own signs: to be found, not to be read. */
const MARK = '#6E6C7A';

/** The field's own words, when they are drawn here: they only take the caret. */
export const undrawn = Platform.select<TextStyle>({
  web: { color: 'transparent', caretColor: theme.text } as TextStyle,
  // Android draws text that is fully transparent in black.
  default: { color: '#F4F4F602' },
});

/** With the undrawn words, while a heading's caret is drawn here. */
export const noCaret = Platform.select<TextStyle>({
  web: { caretColor: 'transparent' } as TextStyle,
});

/**
 * Over a note's field: its Markdown formatted as you type, and a box to tick
 * in each place the field leaves blank for one (see showBoxes). The text is
 * laid out once more, line by line, so that all of it is on its line in the
 * same frame as the typing that moved it, however the lines above it wrap.
 * Every letter is as wide as in the field, so that its caret is where it looks
 * to be, but for a heading's: that is large, and has a caret of its own. Its
 * line is no higher, and it is small when it would go over the end of it or is
 * part of a selection, which the field draws.
 */
export function NoteLook({
  look: { drawn, lines },
  field,
  caret,
  onOwnCaret,
  style,
  size = SIZE,
  margin = false,
  onToggle,
}: {
  look: ReturnType<typeof noteLook>;
  field: RefObject<TextInput | null>;
  /** The caret or the selection, if you are in the note. */
  caret: Selection | null;
  /** Whether the caret is drawn here, for the field to hide its own. */
  onOwnCaret: (own: boolean) => void;
  /** The field's own, so that the lines wrap alike. */
  style: StyleProp<TextStyle>;
  size?: number;
  /** There is room left of the text, for the bar along a quote. */
  margin?: boolean;
  onToggle: (line: number) => void;
}) {
  const { crossOut } = useSettings();
  const [width, setWidth] = useState(0);
  const { fontSize = 0, lineHeight = 0 } = StyleSheet.flatten(style);
  const texts = lines.map(({ runs }) => runs.map((run) => run.text).join(''));
  /** A heading's letters where they are large: if it has room for that. */
  const largeAt = (index: number): number | null => {
    const { kind, level } = lines[index] ?? {};
    if (kind !== 'heading') return null;
    const large = fontSize * HEADING_SCALE[level];
    return lettersWidth(texts[index]) * large < width - CARET_ROOM
      ? large
      : null;
  };
  const here = placesIn(texts, caret);
  const owner = here.findIndex(
    (at, index) => typeof at === 'number' && largeAt(index) !== null
  );
  const own = owner >= 0;
  useLayoutEffect(() => onOwnCaret(own), [own, onOwnCaret]);
  useHeadingPress(field, (line, x) => {
    const letter = largeAt(line);
    if (letter === null) return null;
    const text = texts[line];
    // After its sign, which is blank: the nearest gap between two letters.
    let best = Math.min(lines[line].level + 1, text.length);
    for (let i = best; i <= text.length; i++) {
      const off = (n: number) =>
        Math.abs(lettersWidth(text.slice(0, n)) * letter - x);
      if (off(i) < off(best)) best = i;
    }
    return best;
  });
  if (lines.length === 0) return null;
  return (
    <View
      style={styles.over}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {lines.map(({ kind, level, task, runs }, index) => {
        const done = Boolean(task?.checked && crossOut);
        const color = done
          ? theme.textSecondary
          : kind === 'heading'
            ? AccentColor
            : // Its sign is blank: without a bar this is what tells it.
              kind === 'quote' && !margin
              ? theme.textSecondary
              : theme.text;
        const at = here[index];
        const large = at === 'selected' ? null : largeAt(index);
        return (
          <View key={index} style={styles.line}>
            {kind === 'quote' && margin && (
              <View
                style={[
                  styles.bar,
                  // One bar along quotes that follow each other.
                  lines[index - 1]?.kind === 'quote' && styles.barOn,
                  lines[index + 1]?.kind === 'quote' && styles.barBefore,
                ]}
              />
            )}
            <Text
              {...unseen}
              style={[
                style,
                styles.words,
                drawn ? { color } : styles.unseen,
                large !== null && { fontSize: large },
              ]}
            >
              {/* An empty line is as tall as any. */}
              {runs.length === 0
                ? ' '
                : runs.map((run, i) => (
                    <Text
                      key={i}
                      style={[
                        run.bold && bold(run.link ? theme.link : color),
                        run.italic && styles.italic,
                        run.code && styles.code,
                        run.link && styles.link,
                        // First is the box's own place, which is blank.
                        done && i > 0 && styles.crossed,
                        run.mark && styles.mark,
                      ]}
                    >
                      {run.text}
                    </Text>
                  ))}
            </Text>
            {kind === 'heading' && margin && at !== null && (
              <Text {...unseen} style={[style, styles.signs]}>
                {'#'.repeat(level)}
              </Text>
            )}
            {index === owner && large !== null && typeof at === 'number' && (
              <HeadingCaret
                key={`${at} ${texts[index]}`}
                x={lettersWidth(texts[index].slice(0, at)) * large}
                height={1.2 * large}
                line={lineHeight}
              />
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
        );
      })}
    </View>
  );
}

/** The field says it already. */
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
  // Presses go through to the field.
  words: {
    pointerEvents: 'none',
    userSelect: 'none',
  },
  bar: {
    position: 'absolute',
    left: -(Spacing.two + Spacing.one),
    top: Spacing.half,
    bottom: Spacing.half,
    width: 3,
    backgroundColor: AccentColor,
    pointerEvents: 'none',
  },
  barOn: {
    top: 0,
  },
  barBefore: {
    bottom: 0,
  },
  // In the margin, where they move nothing: what you are writing is a heading.
  signs: {
    position: 'absolute',
    right: '100%',
    marginRight: Spacing.one,
    color: MARK,
    fontSize: 11,
    pointerEvents: 'none',
    userSelect: 'none',
  },
  mark: {
    color: MARK,
  },
  italic: {
    // Android has none for our font, and would take the phone's own.
    fontStyle: Platform.OS === 'android' ? 'normal' : 'italic',
  },
  code: {
    backgroundColor: theme.backgroundSelected,
  },
  link: {
    color: theme.link,
    textDecorationLine: 'underline',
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
