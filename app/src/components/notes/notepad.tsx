import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';
import { useYSnapshot } from '@/notes/use-y-snapshot';

import { usePasteImages } from './use-paste';

import type { NotesStore } from '@/notes/store';
import type {
  CanvasItems,
  ImageItem,
  IngestedImage,
  TextItem,
} from '@/notes/types';
import type {
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
  TextStyle,
} from 'react-native';

/** Where the caret should go once the field it belongs to has rendered. */
type Focus = { id: string; caret: number };

/** Within this many px of the end counts as reading the latest note. */
const AT_END_SLOP = 24;
/** How long a spotlit note stays highlighted. */
const SPOTLIGHT_MS = 1600;
/** Room left above a spotlit note when it scrolls into view. */
const SPOTLIGHT_OFFSET = 96;

/** A note to bring into view and highlight; a new `at` repeats it. */
export type Spotlight = { id: string; at: number };

/**
 * A leaf's notes: its chunks in notes order, each one a card on the canvas
 * too. Text chunks are plain fields, image chunks show the picture, and a
 * thin line separates them. Laid out like a chat: the newest chunk sits at
 * the bottom, the stack is pinned there with the free space above it, and
 * the pane keeps the latest chunk in view unless you've scrolled up. Typing `---` on its own line splits a chunk;
 * Backspace at the start of one merges it into the text chunk above. Mount
 * with key={leafId} — a fresh instance per leaf, like the canvas.
 */
export function Notepad({
  leafId,
  store,
  spotlight,
}: {
  leafId: string;
  store: NotesStore;
  /** Its card was double-clicked: scroll to the note and highlight it. */
  spotlight?: Spotlight | null;
}) {
  const theme = useTheme();
  // Pad the column rather than inset the pane, so the text clears Android's
  // status bar and gesture pill. Zero on web, where the page owns its chrome.
  const insets = useSafeAreaInsets();

  // Both snapshots are change signals; the store keeps the one ordering rule.
  const items = useYSnapshot<CanvasItems>(store.itemsMapFor(leafId));
  const list = useYSnapshot<string[]>(store.chunkListFor(leafId));
  const chunks = useMemo(
    () =>
      store
        .chunkOrder(leafId)
        .map((id) => items[id])
        .filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- list IS a change signal
    [store, leafId, items, list]
  );
  const last = chunks.at(-1);
  // Somewhere to type after an image, and the whole page when empty.
  const tail = !last || !isTextItem(last);

  const fields = useRef(new Map<string, TextInput>());
  const tailField = useRef<TextInput>(null);
  const scroller = useRef<ScrollView>(null);
  // Following the latest chunk: true until you scroll away from the end.
  const atEnd = useRef(true);
  const pendingFocus = useRef<Focus | null>(null);
  // The chunk an image pasted into the notes goes after: the focused one,
  // or (from the tail field) the last; undefined when no field is focused.
  const pasteAfter = useRef<string | null | undefined>(undefined);
  // Native has no DOM caret to read, so it is tracked from selection events.
  const carets = useRef(new Map<string, { start: number; end: number }>());
  // Each chunk's top within the scroll content, for scrolling to it.
  const tops = useRef(new Map<string, number>());
  // The spotlight fades once its time is up; a new one lights again.
  const [faded, setFaded] = useState<number | null>(null);
  const lit = spotlight && spotlight.at !== faded ? spotlight.id : null;

  useEffect(() => {
    if (!spotlight) return;
    const top = tops.current.get(spotlight.id);
    if (top !== undefined) {
      // Reading back through the notes now: don't snap to the end.
      atEnd.current = false;
      scroller.current?.scrollTo({
        y: Math.max(0, top - SPOTLIGHT_OFFSET),
        animated: true,
      });
    }
    const timer = setTimeout(() => setFaded(spotlight.at), SPOTLIGHT_MS);
    return () => clearTimeout(timer);
  }, [spotlight]);

  // After a split or merge, put the caret in the field it now belongs to.
  useEffect(() => {
    const focus = pendingFocus.current;
    const field = focus && fields.current.get(focus.id);
    if (!focus || !field) return;
    pendingFocus.current = null;
    field.focus();
    setCaret(field, focus.caret);
  });

  const onChange = (id: string, next: string) => {
    const split = store.typeChunk(leafId, id, next);
    if (split) pendingFocus.current = { id: split, caret: 0 };
  };

  const onKeyPress = (
    id: string,
    e: NativeSyntheticEvent<TextInputKeyPressEventData>
  ) => {
    if (e.nativeEvent.key !== 'Backspace') return;
    const caret = caretOf(e.target) ?? carets.current.get(id);
    if (!caret || caret.start !== 0 || caret.end !== 0) return;
    const merged = store.mergeChunkUp(leafId, id);
    if (!merged) return;
    e.preventDefault();
    pendingFocus.current = merged;
  };

  const onTailChange = (next: string) => {
    const id = store.insertTextChunk(leafId, last?.id ?? null, '');
    onChange(id, next);
    pendingFocus.current ??= { id, caret: next.length };
  };

  const lastPasted = useRef<string | null>(null);
  const onIngested = useCallback(
    (image: IngestedImage, index: number) => {
      const after = index === 0 ? pasteAfter.current : lastPasted.current;
      if (after === undefined) return;
      lastPasted.current = store.addImageChunk(leafId, after, image);
    },
    [store, leafId]
  );
  usePasteImages(onIngested, 'text');

  // Clicking the free space above the notes carries on at their end.
  const focusEnd = () => {
    const field = tail ? tailField.current : fields.current.get(last.id);
    if (!field) return;
    field.focus();
    if (!tail && isTextItem(last)) setCaret(field, last.text.length);
  };

  const textStyle: TextStyle[] = [styles.text, { color: theme.text }];

  return (
    <ThemedView style={styles.root}>
      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } =
            e.nativeEvent;
          atEnd.current =
            contentOffset.y + layoutMeasurement.height >=
            contentSize.height - AT_END_SLOP;
        }}
        scrollEventThrottle={64}
        // Opening the leaf, and every chunk added or grown while you're at
        // the end, brings the end into view.
        onContentSizeChange={() => {
          if (atEnd.current) scroller.current?.scrollToEnd({ animated: false });
        }}
        contentContainerStyle={[
          styles.column,
          {
            paddingTop: Spacing.four + insets.top,
            paddingBottom: Spacing.four + insets.bottom,
            paddingRight: Spacing.four + insets.right,
          },
        ]}
      >
        <Pressable
          style={styles.grow}
          onPress={focusEnd}
          // Keyboard focus belongs to the fields, not this filler.
          focusable={false}
        />
        {chunks.map((item, index) => (
          <View
            key={item.id}
            // Its own stacking layer, so the highlight can sit behind the text.
            style={styles.chunk}
            onLayout={(e) => tops.current.set(item.id, e.nativeEvent.layout.y)}
          >
            {index > 0 && (
              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.backgroundSelected },
                ]}
              />
            )}
            {lit === item.id && (
              <View
                style={[
                  styles.lit,
                  {
                    backgroundColor: theme.backgroundSelected,
                    // Below the divider, when there is one.
                    top:
                      index > 0
                        ? Spacing.three + 1 - Spacing.one
                        : -Spacing.one,
                  },
                ]}
              />
            )}
            {isTextItem(item) ? (
              <TextChunk
                item={item}
                style={textStyle}
                placeholder={chunks.length === 1 ? 'Start typing…' : undefined}
                placeholderColor={theme.textSecondary}
                register={(field) => {
                  if (field) fields.current.set(item.id, field);
                  else fields.current.delete(item.id);
                }}
                onChange={(next) => onChange(item.id, next)}
                onKeyPress={(e) => onKeyPress(item.id, e)}
                onCaret={(caret) => carets.current.set(item.id, caret)}
                onFocus={() => {
                  pasteAfter.current = item.id;
                }}
                onBlur={() => {
                  pasteAfter.current = undefined;
                }}
              />
            ) : (
              <ImageChunk item={item} />
            )}
          </View>
        ))}
        {tail && (
          <TextInput
            ref={tailField}
            value=""
            onChangeText={onTailChange}
            multiline
            textAlignVertical="top"
            placeholder="Start typing…"
            placeholderTextColor={theme.textSecondary}
            // Web opens an empty leaf with the caret ready. On Android the
            // same prop throws the keyboard up before you have asked for it.
            autoFocus={Platform.OS === 'web' && !last}
            onFocus={() => {
              pasteAfter.current = last?.id ?? null;
            }}
            onBlur={() => {
              pasteAfter.current = undefined;
            }}
            style={[...textStyle, last && styles.tailAfterImage]}
          />
        )}
      </ScrollView>
    </ThemedView>
  );
}

function TextChunk({
  item,
  style,
  placeholder,
  placeholderColor,
  register,
  onChange,
  onKeyPress,
  onCaret,
  onFocus,
  onBlur,
}: {
  item: TextItem;
  style: TextStyle[];
  placeholder: string | undefined;
  placeholderColor: string;
  register: (field: TextInput | null) => void;
  onChange: (next: string) => void;
  onKeyPress: (e: NativeSyntheticEvent<TextInputKeyPressEventData>) => void;
  onCaret: (caret: { start: number; end: number }) => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  return (
    <TextInput
      ref={register}
      value={item.text}
      onChangeText={onChange}
      onKeyPress={onKeyPress}
      onSelectionChange={(e) => onCaret(e.nativeEvent.selection)}
      onFocus={onFocus}
      onBlur={onBlur}
      multiline
      // Android centers a multiline field's first line without this.
      textAlignVertical="top"
      placeholder={placeholder}
      placeholderTextColor={placeholderColor}
      style={style}
    />
  );
}

function ImageChunk({ item }: { item: ImageItem }) {
  const url = useBlobUrl(item.displayHash);
  const aspectRatio = item.displayW / item.displayH;
  return url ? (
    <Image
      source={{ uri: url }}
      style={[styles.image, { aspectRatio }]}
      contentFit="contain"
    />
  ) : (
    <View style={[styles.image, styles.placeholder, { aspectRatio }]} />
  );
}

/** The caret on web, read off the textarea (selection events lag there). */
function caretOf(target: unknown): { start: number; end: number } | null {
  const field = target as { selectionStart?: number; selectionEnd?: number };
  return typeof field?.selectionStart === 'number'
    ? { start: field.selectionStart, end: field.selectionEnd ?? 0 }
    : null;
}

function setCaret(field: TextInput, caret: number) {
  // Web hands back the textarea itself; native has setSelection.
  const target = field as unknown as {
    setSelectionRange?: (start: number, end: number) => void;
  };
  if (target.setSelectionRange) target.setSelectionRange(caret, caret);
  else field.setSelection(caret, caret);
}

// RN Web renders a multiline TextInput as a <textarea>: drop the focus ring
// (the fields are borderless page text) and size each one to its content —
// field-sizing isn't in the RN style types, hence the cast. Native multiline
// fields already grow with their text.
const webText = Platform.select({
  web: { outlineStyle: 'none', fieldSizing: 'content' } as unknown as TextStyle,
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  column: {
    paddingLeft: Spacing.four,
    flexGrow: 1,
  },
  text: {
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 24,
    minHeight: 24,
    padding: 0,
    ...webText,
  },
  grow: {
    flexGrow: 1,
  },
  tailAfterImage: {
    marginTop: Spacing.three,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.three,
  },
  image: {
    width: '100%',
    borderRadius: Spacing.one,
  },
  placeholder: {
    backgroundColor: 'rgba(128,128,128,0.15)',
  },
  chunk: {
    zIndex: 0,
  },
  lit: {
    position: 'absolute',
    zIndex: -1,
    pointerEvents: 'none',
    left: -Spacing.two,
    right: -Spacing.two,
    bottom: -Spacing.one,
    borderRadius: Spacing.one,
  },
});
