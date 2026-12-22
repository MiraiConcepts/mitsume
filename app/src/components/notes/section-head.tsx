import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AccentColor, FontFamily, Spacing, theme } from '@/constants/theme';
import { isComposing } from '@/utils/keys';
import { webCursor } from '@/utils/web-cursor';

import type { TextStyle } from 'react-native';

/** How tall the line's row is: room for a title beside it. */
export const HEAD = 32;
/** How thick the line itself is. */
export const SECTION_LINE = 2;
/** The room over and under the row, so the line is where it always was. */
export const HEAD_PAD = Spacing.three + SECTION_LINE / 2 - HEAD / 2;
/** Under the row, the same. */
export const HEAD_UNDER = HEAD_PAD;

/**
 * The line a section starts with, and its title if it has one, before the
 * line, which is that much shorter. Pressing the line or the title is how a
 * title is given or changed: it is written right there. Enter or leaving it
 * keeps what was written, Escape does not, and an empty one takes it away.
 */
export function SectionHead({
  title,
  top,
  fade,
  onTitle,
  onWrite,
  onDone,
}: {
  title: string | undefined;
  /** The first section's: there is no break before it. */
  top: boolean;
  /** How much of it is left to see, in a temporal leaf. */
  fade: number;
  onTitle: (title: string) => void;
  /** Its field opens. */
  onWrite: () => void;
  /** Enter or Esc was pressed in it: the caret is to go somewhere. */
  onDone: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const [written, setWritten] = useState('');
  // What to keep once the field is left; null when there is nothing to.
  const unsaved = useRef<string | null>(null);
  const keep = useRef(() => {});
  useEffect(() => {
    keep.current = () => {
      const next = unsaved.current;
      unsaved.current = null;
      if (next !== null && next.trim() !== (title ?? '')) onTitle(next);
    };
  });
  // On Android going to another leaf takes the field away without a blur.
  useEffect(() => () => keep.current(), []);
  const write = () => {
    setWritten(title ?? '');
    setWriting(true);
    onWrite();
  };
  const done = () => {
    setWriting(false);
    keep.current();
  };
  return (
    <View style={[styles.head, { opacity: fade }]}>
      {writing ? (
        // As wide as what is written: the words under the field, unseen,
        // give it its width, so the line starts right after them.
        <View style={styles.named}>
          <ThemedText numberOfLines={1} style={[styles.title, styles.unseen]}>
            {/* Spaces that are kept: one at the end has its width too. */}
            {written.replace(/ /g, '\u00A0') || 'Title'}
          </ThemedText>
          <TextInput
            testID="section-title-field"
            accessibilityLabel="Section title"
            value={written}
            onChangeText={(next) => {
              setWritten(next);
              unsaved.current = next;
            }}
            onBlur={done}
            onSubmitEditing={onDone}
            onKeyPress={(e) => {
              const { key } = e.nativeEvent;
              if (key !== 'Escape' || isComposing(e.nativeEvent)) return;
              unsaved.current = null;
              setWriting(false);
              onDone();
            }}
            placeholder="Title"
            placeholderTextColor={theme.textSecondary}
            selectionColor={AccentColor}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            autoFocus
            maxLength={80}
            style={[styles.title, styles.field, { color: AccentColor }]}
          />
        </View>
      ) : (
        title !== undefined && (
          <Pressable
            testID="section-title"
            accessibilityRole="button"
            accessibilityLabel={`Section title: ${title}`}
            focusable={false}
            tabIndex={-1}
            onPress={write}
            style={[styles.named, webCursor('text')]}
          >
            <ThemedText
              numberOfLines={1}
              style={[styles.title, { color: AccentColor }]}
            >
              {title}
            </ThemedText>
          </Pressable>
        )
      )}
      <Pressable
        accessibilityLabel="Give the section a title"
        focusable={false}
        tabIndex={-1}
        onPress={write}
        style={[styles.hit, webCursor('text')]}
      >
        <View testID={top ? 'top-line' : 'section-line'} style={styles.line} />
      </Pressable>
    </View>
  );
}

const webField = Platform.select({
  web: { outlineStyle: 'none' } as unknown as TextStyle,
});

const styles = StyleSheet.create({
  head: {
    height: HEAD,
    marginBottom: HEAD_UNDER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  named: {
    flexShrink: 1,
    maxWidth: '70%',
    height: HEAD,
    justifyContent: 'center',
  },
  title: {
    fontFamily: FontFamily,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
  },
  unseen: {
    opacity: 0,
    // A little more than the words, for the caret after them.
    paddingRight: Spacing.two,
  },
  field: {
    ...StyleSheet.absoluteFill,
    padding: 0,
    ...webField,
  },
  // All of the row's height to press, around so thin a line.
  hit: {
    flex: 1,
    height: HEAD,
    justifyContent: 'center',
  },
  line: {
    height: SECTION_LINE,
    // The accent, faded into the page, as the canvas's dots are.
    backgroundColor: theme.dot,
    pointerEvents: 'none',
  },
});
