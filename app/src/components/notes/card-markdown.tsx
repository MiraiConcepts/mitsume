import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import {
  AccentColor,
  FontFamily,
  Spacing,
  bold,
  theme,
} from '@/constants/theme';
import { HEADING_SCALE, TASK_BOX, TASK_GAP } from '@/notes/fit-text';
import { parseMarkdown } from '@/notes/markdown';

import { TaskMark } from './task-mark';

import type { Block, Inline } from '@/notes/markdown';
import type { TextStyle, ViewStyle } from 'react-native';

/**
 * A text card's note, formatted: headings, task boxes, bullet and numbered
 * lists, quotes, bold / italic / code. Every line keeps its own row, so the card is
 * as tall as the note has lines and a blank line still reads as a gap.
 * Tapping a task box calls `onToggle` with that line, and a link `onOpen`
 * with its address.
 */
export function CardMarkdown({
  text,
  fontSize,
  lineHeight,
  onToggle,
  onOpen,
}: {
  text: string;
  fontSize: number;
  lineHeight: number;
  onToggle?: (line: number) => void;
  onOpen?: (url: string) => void;
}) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const base: TextStyle = {
    color: theme.text,
    fontFamily: FontFamily,
    fontSize,
    lineHeight,
  };
  const marker: TextStyle = { ...base, color: theme.textSecondary };
  const codeStyle: TextStyle = {
    backgroundColor: theme.background,
  };
  const indentFor = (indent: number): ViewStyle => ({
    paddingLeft: indent * fontSize,
  });

  const spans = (inline: Inline[]) =>
    inline.map((span, i) => (
      <Text
        key={i}
        {...(span.link !== undefined && {
          role: 'link' as const,
          onPress: () => onOpen?.(span.link!),
        })}
        style={[
          span.bold && bold(span.link === undefined ? theme.text : theme.link),
          span.italic && styles.italic,
          span.code && codeStyle,
          span.link !== undefined && [{ color: theme.link }, styles.link],
        ]}
      >
        {span.text}
      </Text>
    ));

  const row = (block: Block) => {
    switch (block.kind) {
      case 'blank':
        return <View key={block.line} style={{ height: lineHeight }} />;
      case 'heading': {
        const size = fontSize * HEADING_SCALE[block.level];
        return (
          <Text
            key={block.line}
            style={[
              base,
              // As in the notes: a heading is in the accent.
              bold(AccentColor),
              {
                color: AccentColor,
                fontSize: size,
                lineHeight: size * (lineHeight / fontSize),
              },
            ]}
          >
            {spans(block.inline)}
          </Text>
        );
      }
      case 'task':
        return (
          <View
            key={block.line}
            style={[
              styles.row,
              indentFor(block.indent),
              { gap: fontSize * TASK_GAP },
            ]}
          >
            <TaskBox
              checked={block.checked}
              size={fontSize * TASK_BOX}
              rowHeight={lineHeight}
              onPress={onToggle && (() => onToggle(block.line))}
            />
            <Text
              style={[
                base,
                styles.fill,
                block.checked && {
                  color: theme.textSecondary,
                  textDecorationLine: 'line-through',
                },
              ]}
            >
              {spans(block.inline)}
            </Text>
          </View>
        );
      case 'bullet':
      case 'ordered':
        return (
          <View key={block.line} style={[styles.row, indentFor(block.indent)]}>
            <Text style={[marker, { minWidth: fontSize }]}>
              {block.kind === 'bullet' ? '•' : block.marker}
            </Text>
            <Text style={[base, styles.fill]}>{spans(block.inline)}</Text>
          </View>
        );
      case 'quote':
        return (
          <View key={block.line} style={[styles.row, styles.quote]}>
            <Text style={[base, styles.fill]}>
              {block.inline.length > 0 ? spans(block.inline) : ' '}
            </Text>
          </View>
        );
      case 'paragraph':
        return (
          <Text key={block.line} style={base}>
            {spans(block.inline)}
          </Text>
        );
    }
  };

  return <View>{blocks.map(row)}</View>;
}

function TaskBox({
  checked,
  size,
  rowHeight,
  onPress,
}: {
  checked: boolean;
  size: number;
  rowHeight: number;
  onPress?: () => void;
}) {
  // Its own detector, so a tap ticks the box without waiting on the card's
  // drag (a drag that starts here still moves the card).
  const tap = useMemo(
    () =>
      Gesture.Tap()
        .enabled(Boolean(onPress))
        .runOnJS(true)
        .onEnd((_e, success) => {
          if (success) onPress?.();
        }),
    [onPress]
  );
  const box = (
    <View style={[styles.boxSlot, { height: rowHeight }]}>
      <View role="checkbox" aria-checked={checked}>
        <TaskMark checked={checked} size={size} />
      </View>
    </View>
  );
  return onPress ? <GestureDetector gesture={tap}>{box}</GestureDetector> : box;
}

const webPointer = Platform.select({
  web: { cursor: 'pointer' } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  fill: {
    flex: 1,
    // So that a word longer than the line is broken, not cut off.
    minWidth: 0,
  },
  quote: {
    borderLeftWidth: 3,
    borderLeftColor: AccentColor,
    paddingLeft: Spacing.two + Spacing.one,
  },
  italic: {
    // Android has none for our font, and would take the phone's own.
    fontStyle: Platform.OS === 'android' ? 'normal' : 'italic',
  },
  link: {
    textDecorationLine: 'underline',
    ...(webPointer as TextStyle),
  },
  boxSlot: {
    justifyContent: 'center',
  },
});
