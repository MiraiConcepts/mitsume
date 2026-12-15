import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { AccentColor, Fonts, OnAccentColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { parseMarkdown } from '@/notes/markdown';

import type { Block, Inline } from '@/notes/markdown';
import type { TextStyle, ViewStyle } from 'react-native';

const HEADING_SCALE = { 1: 1.5, 2: 1.3, 3: 1.15 } as const;

/**
 * A text card's note, formatted: headings, task boxes, bullet and numbered
 * lists, bold / italic / code. Every line keeps its own row, so the card is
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
  const theme = useTheme();
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const base: TextStyle = {
    color: theme.text,
    fontFamily: Fonts.sans,
    fontSize,
    lineHeight,
  };
  const marker: TextStyle = { ...base, color: theme.textSecondary };
  const codeStyle: TextStyle = {
    fontFamily: Fonts.mono,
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
          span.bold && styles.bold,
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
              styles.bold,
              { fontSize: size, lineHeight: size * (lineHeight / fontSize) },
            ]}
          >
            {spans(block.inline)}
          </Text>
        );
      }
      case 'task':
        return (
          <View key={block.line} style={[styles.row, indentFor(block.indent)]}>
            <TaskBox
              checked={block.checked}
              size={fontSize * 0.8}
              rowHeight={lineHeight}
              border={theme.textSecondary}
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
  border,
  onPress,
}: {
  checked: boolean;
  size: number;
  rowHeight: number;
  border: string;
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
      <View
        role="checkbox"
        aria-checked={checked}
        style={[
          styles.box,
          webPointer,
          {
            width: size,
            height: size,
            borderColor: checked ? AccentColor : border,
            backgroundColor: checked ? AccentColor : 'transparent',
          },
        ]}
      >
        {checked && (
          <Text
            style={{
              color: OnAccentColor,
              fontSize: size * 0.8,
              lineHeight: size,
              fontWeight: 700,
            }}
          >
            ✓
          </Text>
        )}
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
  },
  bold: {
    fontFamily: Fonts.bold,
  },
  italic: {
    fontStyle: 'italic',
  },
  link: {
    textDecorationLine: 'underline',
    ...(webPointer as TextStyle),
  },
  boxSlot: {
    justifyContent: 'center',
  },
  box: {
    borderWidth: 1.5,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
