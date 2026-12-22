import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, StyleSheet, TextInput, View } from 'react-native';

import { FileIcon, LeafIcon, SearchIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, FontFamily, Spacing, theme } from '@/constants/theme';
import { findIn, wordsOf } from '@/notes/search';
import { isFileItem, isTextItem } from '@/notes/types';
import { isComposing } from '@/utils/keys';

import type { Room } from './rail-popover';
import type { Found } from '@/notes/search';
import type { NotesStore } from '@/notes/store';
import type { TextStyle } from 'react-native';

/** More than this is not listed: type more to narrow it down. */
const MOST = 200;
const FIELD = 48;
/** In the middle of a wide window. */
const LARGE = { height: 56, fontSize: 18 };

type Hit = { leafId: string; id: string; file: boolean; found: Found };
type Row =
  | { kind: 'leaf'; key: string; icon: string }
  | ({ kind: 'hit'; key: string } & Hit);

/** Every leaf's notes and file names with all the words, in the rail's order. */
function search(store: NotesStore, query: string): Row[] {
  const words = wordsOf(query);
  const rows: Row[] = [];
  let hits = 0;
  for (const leaf of store.listLeaves()) {
    const head: Row = { kind: 'leaf', key: leaf.id, icon: leaf.icon };
    let listed = false;
    const titles = store.sectionTitles(leaf.id);
    const titled = new Set<string>();
    for (const id of store.noteRows(leaf.id).flatMap((row) => row.ids)) {
      const item = store.getItem(leaf.id, id);
      if (!item) continue;
      const file = isFileItem(item);
      const text = isTextItem(item) ? item.text : file ? item.name : null;
      // A section's title is looked through as a line over its first note.
      const title = titles.get(id);
      const lines: [string, Found][] = [];
      if (title && !titled.has(title.head)) {
        titled.add(title.head);
        const [found] = findIn(title.title, words);
        if (found) lines.push([`${id}:title`, found]);
      }
      if (text !== null)
        for (const [index, found] of findIn(text, words).entries())
          lines.push([`${id}:${index}`, found]);
      for (const [key, found] of lines) {
        if (hits === MOST) return rows;
        if (!listed) rows.push(head);
        listed = true;
        hits += 1;
        rows.push({
          kind: 'hit',
          key,
          leafId: leaf.id,
          id,
          file,
          found,
        });
      }
    }
  }
  return rows;
}

/**
 * The search, in a card (beside the rail's magnifier on a narrow screen, over
 * the middle of a wide one): what you type is looked
 * for in every leaf, and the lines found are listed under the icon of the
 * leaf each is in. Pressing one opens that leaf at it. With a keyboard the
 * up and down keys walk the lines, and Enter opens the one they are on: the
 * first, until they have moved.
 */
export function SearchPanel({
  room,
  large = false,
  store,
  query,
  onQuery,
  onOpen,
}: {
  /** It is as wide as this, and no taller. */
  room: Room;
  /** A taller field with larger letters. */
  large?: boolean;
  store: NotesStore;
  /** Kept by whoever opens this, for the next time. */
  query: string;
  onQuery: (query: string) => void;
  onOpen: (leafId: string, id: string) => void;
}) {
  const asked = useDeferredValue(query);
  const rows = useMemo(() => search(store, asked), [store, asked]);
  const blank = asked.trim() === '';
  const hits = useMemo(() => rows.filter((row) => row.kind === 'hit'), [rows]);
  // The line the keys are on, among those found for these words.
  const [on, setOn] = useState({ asked, index: 0 });
  const index = on.asked === asked ? Math.min(on.index, hits.length - 1) : 0;
  const current = hits[index];
  const list = useRef<FlatList<Row>>(null);
  const walk = (by: number) => {
    const next = Math.max(0, Math.min(hits.length - 1, index + by));
    setOn({ asked, index: next });
    const at = rows.indexOf(hits[next]);
    // The first line's leaf is to be seen with it.
    list.current?.scrollToIndex({
      index: next === 0 ? 0 : at,
      viewPosition: next === 0 ? 0 : 0.5,
      animated: false,
    });
  };
  return (
    <View style={{ width: room.width }}>
      <View
        style={[
          styles.search,
          large && { height: LARGE.height },
          !blank && styles.over,
        ]}
      >
        <SearchIcon size={20} color={theme.textSecondary} />
        <TextInput
          accessibilityLabel="Search the notes"
          value={query}
          onChangeText={onQuery}
          onSubmitEditing={() => {
            if (current) onOpen(current.leafId, current.id);
          }}
          onKeyPress={(e) => {
            const { key } = e.nativeEvent;
            if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
            if (isComposing(e.nativeEvent)) return;
            // Not also to the ends of what is typed.
            e.preventDefault();
            if (hits.length > 0) walk(key === 'ArrowDown' ? 1 : -1);
          }}
          placeholder="Search"
          placeholderTextColor={theme.textSecondary}
          selectionColor={AccentColor}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          autoFocus
          selectTextOnFocus
          style={[styles.field, large && { fontSize: LARGE.fontSize }]}
        />
      </View>
      {!blank && (
        <FlatList
          ref={list}
          data={rows}
          extraData={current}
          // Not laid out yet, that far down: the next key gets there.
          onScrollToIndexFailed={() => {}}
          keyExtractor={(row) => row.key}
          keyboardShouldPersistTaps="handled"
          // As tall as what is found, up to the room there is.
          style={{
            maxHeight: room.height - (large ? LARGE.height : FIELD),
            flexGrow: 0,
          }}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.none}>
              Nothing found
            </ThemedText>
          }
          renderItem={({ item: row }) =>
            row.kind === 'leaf' ? (
              <View style={styles.leaf}>
                <LeafIcon name={row.icon} size={20} />
                <View
                  style={[styles.line, { backgroundColor: theme.border }]}
                />
              </View>
            ) : (
              <Tap
                onPress={() => onOpen(row.leafId, row.id)}
                style={[styles.hit, KEYS && row === current && styles.on]}
              >
                {row.file && <FileIcon size={16} color={theme.textSecondary} />}
                <Line found={row.found} />
              </Tap>
            )
          }
        />
      )}
    </View>
  );
}

/** The line, with the words that were asked for in the accent color. */
function Line({ found: { line, spans } }: { found: Found }) {
  const parts: { text: string; lit: boolean }[] = [];
  let at = 0;
  for (const [start, end] of spans) {
    if (start > at) parts.push({ text: line.slice(at, start), lit: false });
    parts.push({ text: line.slice(start, end), lit: true });
    at = end;
  }
  if (at < line.length) parts.push({ text: line.slice(at), lit: false });
  return (
    <ThemedText numberOfLines={2} style={styles.text}>
      {parts.map((part, index) =>
        part.lit ? (
          <ThemedText key={index} style={styles.lit}>
            {part.text}
          </ThemedText>
        ) : (
          part.text
        )
      )}
    </ThemedText>
  );
}

/** Where there are keys to walk the lines with, the one they are on shows. */
const KEYS = Platform.OS === 'web';

const webField = Platform.select({
  web: { outlineStyle: 'none' } as unknown as TextStyle,
});

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: FIELD,
    paddingHorizontal: Spacing.three,
  },
  // Over what was found.
  over: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  field: {
    flex: 1,
    height: '100%',
    padding: 0,
    color: theme.text,
    fontFamily: FontFamily,
    fontSize: 16,
    ...webField,
  },
  list: {
    paddingHorizontal: Spacing.two,
    paddingBottom: Spacing.two,
  },
  none: {
    padding: Spacing.two,
    paddingTop: Spacing.three,
  },
  leaf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 40,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.one,
  },
  on: {
    backgroundColor: theme.backgroundSelected,
  },
  text: {
    flex: 1,
  },
  lit: {
    color: AccentColor,
  },
});
