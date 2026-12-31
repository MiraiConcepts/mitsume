import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TimerIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import {
  AccentColor,
  AccentTint,
  FontFamily,
  Spacing,
  theme,
} from '@/constants/theme';
import { soleLink } from '@/notes/links';
import { askAt, askEntered, askOf, withoutAsk } from '@/notes/picture-ask';
import { toggleTask } from '@/notes/markdown';
import {
  breakAt,
  diffEdit,
  rebase,
  removeBlankHead,
  textStart,
} from '@/notes/text-edit';
import { isFileItem, isTextItem } from '@/notes/types';
import { useSettings } from '@/settings/settings';
import { isComposing, letterOf } from '@/utils/keys';
import { webCursor } from '@/utils/web-cursor';
import { fadeOf, useTimeLeft } from '@/notes/use-time-left';
import { useYSnapshot } from '@/notes/use-y-snapshot';

import { applyEdit, canUndoIn, restartField } from './apply-edit';
import { useEditorHub } from './editor-hub';
import { caretOf, focusField, setCaret } from './field-caret';
import {
  blurField,
  caretLine,
  indexAt,
  readsLeft,
  reveal,
  windowFocused,
} from './field-lines';
import { SelectedEdge } from './selected-edge';
import { openOrSay } from './file-card';
import { NoteInput } from './note-input';
import { hasEditor } from '../../../modules/mitsume-editor';
import { PhotoGallery } from './photo-gallery';
import { createRowKeys } from './row-keys';
import { Flash } from './flash';
import {
  HEAD,
  HEAD_PAD,
  HEAD_UNDER,
  SECTION_LINE,
  SectionHead,
} from './section-head';
import { SectionTools, TOOLS_SPACE } from './section-tools';
import { TaskBoxes } from './task-boxes';
import { useBlockKeys } from './use-block-keys';
import { usePhotoSpot } from './use-photo-spot';
import { usePasteLinks } from './use-paste-link';
import { wroteNote } from './use-undo-last';

import type { PlacePhotos } from './use-paste';
import type { LeafUndo } from '@/notes/leaf-undo';
import type { AddedLinks, Broken, Joined, NotesStore } from '@/notes/store';
import type {
  CanvasItem,
  CanvasItems,
  ImageItem,
  TextItem,
} from '@/notes/types';
import type {
  NativeSyntheticEvent,
  TextInput,
  TextInputKeyPressEventData,
  TextStyle,
  ViewStyle,
} from 'react-native';

/** Where the caret should go once the field it belongs to has rendered. */
type Focus = {
  id: string;
  caret: number | { line: 'first' | 'last'; x: number };
};

/** In place of an id: the empty field after the last chunk. */
const TAIL = 'tail';
const EMPTY: TextItem = {
  id: TAIL,
  kind: 'text',
  text: '',
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  z: 0,
};

/** A chunk the caret steps onto as a whole: a photo, or only a link. */
const isBlock = (item: CanvasItem): boolean =>
  !isTextItem(item) || soleLink(item.text) !== null;

const isBlank = (item: CanvasItem): boolean =>
  isTextItem(item) && item.text.trim() === '';

/** Between chunks of one section. */
const GAP = Spacing.two + Spacing.one;
/** The line beside the canvas. */
export const DIVIDER = 2;
/** The line between two sections: lighter than what divides the views. */
/** Within this many px of the end counts as reading the latest note. */
const AT_END_SLOP = 24;
/** How long a spotlit note stays highlighted. */
const SPOTLIGHT_MS = 1600;
/** Longer than a click takes, from press to release. */
const DROP_DRAFT_MS = 300;
/** Room left above a spotlit note when it scrolls into view. */
const SPOTLIGHT_OFFSET = 96;
/** The farthest the notes glide to a note, rather than jump. */
const GLIDE_MOST = 1500;

/** A note to bring into view and highlight; a new `at` repeats it. */
export type Spotlight = {
  id: string;
  at: number;
  /** All of its section, rather than just the note. */
  section?: boolean;
};

/**
 * A leaf's notes: its chunks in notes order, each one a card on the canvas
 * too. Text chunks are plain fields, links cards, and photos a gallery. They
 * make one section until you put a break in, which is a thin line. Laid out
 * like a chat: the newest chunk sits at the bottom, the stack is pinned there with
 * the free space above it, and the pane keeps the latest chunk in view unless
 * you've scrolled up. Typing `---` on its own line is a break; Backspace
 * right after one takes it away, and at the start of any other text chunk
 * merges it into the one above. On web the
 * keyboard walks the whole page (see onKeyPress). Mounted afresh per leaf
 * (see OpenLeaf's key).
 */
export function Notepad({
  leafId,
  store,
  selectedId,
  keysHere,
  selectedSection,
  onSelect,
  onEnter,
  onArchive,
  onStep,
  onUndo,
  undo,
  photosAfter,
  onFindPictures,
  onAddLinks,
  onCopySection,
  onCopyPhoto,
  onArchiveSection,
  onShowPhoto,
  photosOnCanvas,
  spotlight,
  hidden = false,
}: {
  leafId: string;
  store: NotesStore;
  /** The selected card, shared with the canvas; a block shows it here too. */
  selectedId: string | null;
  /** It was selected here, not on the canvas, so the keys are the notes'. */
  keysHere: boolean;
  /** The chunks of a whole section, when that is selected instead. */
  selectedSection: string[] | null;
  onSelect: (id: string | null) => void;
  /** The caret is in this note now (null: on the empty page). */
  onEnter: (id: string | null) => void;
  onArchive: (id: string) => void;
  /** Does something to the notes that the undo key takes back as one step. */
  onStep: (run: () => void) => void;
  /** Takes back the last thing archived or added; says whether there was one. */
  onUndo: () => boolean;
  /** Keeps what can be undone in the notes while the leaf is closed. */
  undo: LeafUndo;
  /** Places photos pasted into the notes after this chunk (null = the top). */
  photosAfter: (id: string | null) => PlacePhotos;
  /** A line asked for pictures of something: the one picked goes to `place`. */
  onFindPictures: (words: string, place: PlacePhotos) => void;
  /** Makes each pasted link a chunk of its own (see addLinks in the store). */
  onAddLinks: (id: string | null, caret: number, links: string[]) => AddedLinks;
  /** With the ids of all its chunks. */
  onCopySection: (ids: string[]) => void;
  /** A photo held down: onto the clipboard. */
  onCopyPhoto: (photo: ImageItem) => void;
  onArchiveSection: (ids: string[]) => void;
  /** Goes to a photo on the canvas. */
  onShowPhoto: (id: string) => void;
  /** That shows it on the canvas beside the notes. */
  photosOnCanvas: boolean;
  /** Its card was double-clicked: scroll to the note and highlight it. */
  spotlight?: Spotlight | null;
  /** Behind the canvas, on a phone: kept, but not typed in. */
  hidden?: boolean;
}) {
  // Pad the column rather than inset the pane, so the text clears Android's
  // status bar and gesture pill. Zero on web, where the page owns its chrome.
  const insets = useSafeAreaInsets();

  // Both snapshots are change signals; the store keeps the one ordering rule.
  const items = useYSnapshot<CanvasItems>(store.itemsMapFor(leafId));
  const list = useYSnapshot<string[]>(store.chunkListFor(leafId));
  // In a temporal leaf: what each section has left.
  const times = useTimeLeft(store, leafId, items);
  const titles = useMemo(
    () => store.sectionTitles(leafId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- both say when
    [store, leafId, items, list]
  );
  // Photos that follow each other are one row, which goes by its first one.
  const { chunks, starts, photosOf, rowOf } = useMemo(
    () => {
      const chunks: CanvasItem[] = [];
      const starts = new Set<string>();
      const photosOf = new Map<string, ImageItem[]>();
      const rowOf = new Map<string, string>();
      for (const row of store.noteRows(leafId)) {
        const all = row.ids.map((id) => items[id]).filter(Boolean);
        const [head] = all;
        if (!head) continue;
        chunks.push(head);
        if (row.starts) starts.add(head.id);
        for (const { id } of all) rowOf.set(id, head.id);
        if (!isTextItem(head)) photosOf.set(head.id, all as ImageItem[]);
      }
      return { chunks, starts, photosOf, rowOf };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- list IS a change signal
    [store, leafId, items, list]
  );
  const last = chunks.at(-1);
  /** What to put a new chunk after, for it to follow this row. */
  const endOf = (id: string): string => photosOf.get(id)?.at(-1)?.id ?? id;
  // Somewhere to type after an image or a link, and the whole page when empty.
  const tail = !last || isBlock(last);

  const fields = useRef(new Map<string, TextInput>());
  const tailField = useRef<TextInput>(null);
  const scroller = useRef<ScrollView>(null);
  // Following the latest chunk: true until you scroll away from the end.
  const atEnd = useRef(true);
  const scrollTop = useRef(0);
  const pendingFocus = useRef<Focus | null>(null);
  // The chunk an image pasted into the notes goes after: the focused one,
  // or (from the tail field) the last; undefined when no field is focused.
  const pasteAfter = useRef<string | null | undefined>(undefined);
  // Native has no DOM caret to read, so it is tracked from selection events.
  const carets = useRef(new Map<string, { start: number; end: number }>());
  // Rows, and each photo, for bringing one into sight.
  const rows = useRef(new Map<string, View>());
  const photoViews = useRef(new Map<string, View>());
  // The column the caret keeps while the up and down keys cross chunks.
  const goalX = useRef<number | null>(null);
  // Each chunk's top within the scroll content, for scrolling to it.
  const tops = useRef(new Map<string, number>());
  // On web a row says when it changes size, not when it moves, as it does when
  // something is added above it or under a short page: asked there instead.
  const rowTop = (id: string): number | undefined => {
    const row =
      Platform.OS === 'web'
        ? (rows.current.get(id) as unknown as HTMLElement | undefined)
        : undefined;
    return row?.offsetTop ?? tops.current.get(id);
  };
  // The spotlight fades once its time is up; a new one lights again.
  const [faded, setFaded] = useState<number | null>(null);
  const spotlit = spotlight ? (rowOf.get(spotlight.id) ?? null) : null;
  const lit =
    !spotlight || !spotlit || spotlight.at === faded
      ? []
      : spotlight.section
        ? store.sectionOf(leafId, spotlit).filter((id) => rowOf.get(id) === id)
        : [spotlit];

  // The row to scroll to, kept until it has been laid out.
  const wanted = useRef<string | null>(null);
  const scrollToWanted = () => {
    if (wanted.current === null) return;
    const top = rowTop(wanted.current);
    if (top === undefined) return;
    wanted.current = null;
    // Reading back through the notes now: don't snap to the end.
    atEnd.current = false;
    const y = Math.max(0, top - SPOTLIGHT_OFFSET);
    // Far off it goes at once: a long glide can be cut short on the way.
    const near = Math.abs(y - scrollTop.current) < GLIDE_MOST;
    scroller.current?.scrollTo({ y, animated: near });
  };
  useEffect(() => {
    if (!spotlight || spotlit === null) return;
    wanted.current = spotlit;
    scrollToWanted();
    const timer = setTimeout(() => setFaded(spotlight.at), SPOTLIGHT_MS);
    return () => clearTimeout(timer);
    // scrollToWanted only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotlight, spotlit]);

  // Gone behind the canvas: the caret isn't left in a note you can't see,
  // where the strip's buttons would still reach it.
  useEffect(() => {
    if (!hidden) return;
    for (const field of [tailField.current, ...fields.current.values()])
      if (field?.isFocused()) field.blur();
  }, [hidden]);

  // Puts the caret where it's due, once the field for it is there.
  const applyFocus = () => {
    const focus = pendingFocus.current;
    const field =
      focus &&
      (focus.id === TAIL ? tailField.current : fields.current.get(focus.id));
    if (!focus || !field) return;
    pendingFocus.current = null;
    focusField(field);
    if (focus.id === TAIL) return;
    const { caret } = focus;
    setCaret(
      field,
      typeof caret === 'number'
        ? caret
        : (indexAt(field, caret.line, caret.x) ?? 0)
    );
  };
  useEffect(applyFocus);

  const [rowKeys] = useState(createRowKeys);
  /** The focused field is this chunk's from now on. */
  const enter = (id: string) => {
    pasteAfter.current = id;
    onEnter(id);
  };
  const textOf = (id: string): string => {
    const item = store.getItem(leafId, id);
    return item && isTextItem(item) ? item.text : '';
  };
  // The last break typed, for the undo key to take back.
  const broken = useRef<Broken | null>(undo.broken);
  // Likewise the last two notes joined.
  const joined = useRef<Joined | null>(undo.joined);
  useEffect(
    () => () => undo.keepBreaks(joined.current, broken.current),
    [undo]
  );
  /** Joins a note to the one above; the caret goes where they meet. */
  const join = (id: string) => {
    const done = store.mergeChunkUp(leafId, id);
    if (!done) return;
    joined.current = done.joined;
    wroteNote();
    pendingFocus.current = { id: done.id, caret: done.caret };
  };
  /** Lets you pick a picture to go where the note has `/words`. */
  const findPictures = (id: string, words: string) =>
    onFindPictures(words, (images) => {
      const text = textOf(id);
      const left = withoutAsk(text, words);
      const field = fields.current.get(id);
      if (left && field)
        applyEdit(
          field,
          text,
          { text: left.text, start: left.at, end: left.at },
          (next) => {
            wroteNote();
            store.typeChunk(leafId, id, next);
          }
        );
      photosAfter(id)(images);
    });
  // The block selected only as the blank line over it went: the same key once
  // more is not meant for it, and doesn't archive it.
  const cleared = useRef<string | null>(null);
  useEffect(() => {
    if (selectedId !== cleared.current) cleared.current = null;
  }, [selectedId]);
  // The note that a `---` typed just now has opened.
  const opened = useRef<string | null>(null);
  /** `base` is what the field had before, if that can be behind the note. */
  const onChange = (id: string, typed: string, base?: string) => {
    const old = textOf(id);
    const next = base === undefined ? typed : rebase(base, typed, old);
    wroteNote();
    // A divider asked for again in a section with nothing in it yet takes
    // that section back: the same as Backspace there.
    if (
      old.trim() === '' &&
      next === breakAt('', { start: 0, end: 0 }) &&
      starts.has(id)
    ) {
      const prev = chunks[chunks.findIndex((c) => c.id === id) - 1];
      if (prev && isBlock(prev)) store.removeBreak(leafId, id);
      else if (prev) join(id);
      if (prev) return;
    }
    const split = store.typeChunk(leafId, id, next);
    if (!split) {
      // Android's field has Enter in it by now; on web see onKeyPress.
      if (Platform.OS === 'web') return;
      const { index, removed, inserted } = diffEdit(old, next);
      const words =
        removed === 0 && inserted === '\n' ? askEntered(next, index) : null;
      if (words) findPictures(id, words);
      return;
    }
    // It has a break now, so it was no line to write on that you didn't use.
    if (draft.current === id) draft.current = null;
    // The field goes on with what came after the break.
    const after = textOf(split);
    const web = Platform.OS === 'web';
    if (web) restartField(fields.current.get(id), after);
    // One paste can hold several: those are not taken back.
    const order = store.chunkOrder(leafId);
    broken.current =
      order[order.indexOf(split) - 1] === id
        ? { from: id, to: split, was: old, before: textOf(id), after }
        : null;
    const before = (text: string) =>
      text.endsWith(after) ? text.slice(0, text.length - after.length) : '';
    // On web the field has let go of it by now (see restartField).
    rowKeys.handOver(id, split, web ? [] : [before(old), before(next)]);
    enter(split);
    if (!web) {
      // At the end of the notes it can end up just where the old row was.
      tops.current.set(split, tops.current.get(id) ?? 0);
    }
    // It has the focus; with nothing in it the caret can't be elsewhere, and
    // moving it could cross what is being typed.
    const { index, removed, inserted } = diffEdit(old, next);
    const behind = next.length - index - inserted.length;
    if (after)
      pendingFocus.current = {
        id: split,
        // After all that was pasted, or where the break was typed.
        caret: Math.max(0, after.length - behind),
      };
    // By its last dash, that is, and not by the key for one.
    opened.current = removed === 0 && inserted === '-' ? split : null;
  };
  const onFieldChange = (key: string, raw: string, rawBase?: string) => {
    const { id, text } = rowKeys.read(key, raw);
    if (id === null) return onTailChange(text);
    // Without what is still in front of it there, as the text is.
    const front = raw.slice(0, raw.length - text.length);
    const base = rawBase?.startsWith(front)
      ? rawBase.slice(front.length)
      : undefined;
    onChange(id, text, base);
  };

  const focusNote = (id: string, caret: Focus['caret'] = 0) => {
    pendingFocus.current = { id, caret };
    applyFocus();
  };
  const selectBlock = (id: string) => {
    blurField();
    onSelect(id);
    reveal(photoViews.current.get(id) ?? rows.current.get(id));
  };

  /**
   * Goes to the chunk at `index`, coming from below or above: into the text
   * of one, at the column `x` when moving by lines, or selecting a block.
   * Past the last one is the tail, if there is one. Says whether it went.
   */
  const goTo = (
    index: number,
    from: 'below' | 'above',
    x: number | null
  ): boolean => {
    const item = chunks[index];
    if (!item) {
      if (index !== chunks.length || !tail) return false;
      focusNote(TAIL);
    } else if (isBlock(item))
      selectBlock(from === 'below' ? endOf(item.id) : item.id);
    else if (x !== null)
      focusNote(item.id, { line: from === 'below' ? 'last' : 'first', x });
    else
      focusNote(item.id, from === 'below' ? (item as TextItem).text.length : 0);
    return true;
  };

  // Deleting a section leaves you at the start of the next, or at the end.
  const section = useRef<{ id: string; index: number } | null>(null);
  useEffect(() => {
    const was = section.current;
    const [id] = selectedSection ?? [];
    section.current = id
      ? { id, index: chunks.findIndex((c) => c.id === id) }
      : null;
    if (!was || id || rowOf.has(was.id)) return;
    if (was.index < chunks.length) goTo(was.index, 'above', null);
    else if (!goTo(chunks.length, 'above', null))
      goTo(chunks.length - 1, 'below', null);
  });

  // A blank note made to have somewhere to type; it goes again if you don't.
  const draft = useRef<string | null>(null);
  /** A new line of writing right under a block. */
  const writeBelow = (index: number) => {
    if (index === chunks.length - 1) return focusNote(TAIL);
    const id = store.insertTextChunk(leafId, endOf(chunks[index].id), '');
    draft.current = id;
    focusNote(id);
  };
  const dropDraft = (id: string) => {
    if (draft.current !== id || !windowFocused()) return;
    // Not yet: the press that took the caret away is still going on, and the
    // rows moving up under it would make it miss.
    setTimeout(() => {
      if (draft.current !== id || fields.current.get(id)?.isFocused()) return;
      draft.current = null;
      store.dropBlankChunk(leafId, id);
    }, DROP_DRAFT_MS);
  };

  /**
   * A press on the empty space of a row puts the caret in its section: in the
   * row's own text, or around photos and links in the nearest text below
   * them, else above, else on a new line under them.
   */
  const enterSection = (index: number) => {
    if (!chunks[index]) return focusNote(TAIL);
    const isText = (i: number) => chunks[i] && !isBlock(chunks[i]);
    const lengthOf = (i: number) => (chunks[i] as TextItem).text.length;
    if (isText(index)) return focusNote(chunks[index].id, lengthOf(index));
    let below = index + 1;
    while (chunks[below] && !starts.has(chunks[below].id)) {
      if (isText(below)) return focusNote(chunks[below].id);
      below += 1;
    }
    if (!chunks[below]) return focusNote(TAIL);
    for (let i = index; i > 0 && !starts.has(chunks[i].id); i -= 1)
      if (isText(i - 1)) return focusNote(chunks[i - 1].id, lengthOf(i - 1));
    writeBelow(below - 1);
  };

  /**
   * Keys that leave a field, or take in its neighbours: the notes read as one
   * page, so the caret walks on from one chunk to the next, and an image or a
   * link is stepped onto as a whole. Backspace never eats into one: it is
   * selected first, and goes on the next press. `id` is null for the tail.
   */
  const onKeyPress = (
    id: string | null,
    e: NativeSyntheticEvent<TextInputKeyPressEventData>
  ) => {
    const { key } = e.nativeEvent;
    const keys = e.nativeEvent as unknown as Partial<KeyboardEvent>;
    const caret =
      caretOf(e.target) ?? (id === null ? null : carets.current.get(id));
    const column = goalX.current;
    goalX.current = null;
    const justOpened = id !== null && opened.current === id;
    opened.current = null;
    // The break was there with the third dash. Enter is only the habit of
    // ending its line, which would leave a blank one.
    if (
      justOpened &&
      Platform.OS === 'web' &&
      key === 'Enter' &&
      caret?.start === 0 &&
      caret.end === 0 &&
      !(keys.shiftKey || keys.metaKey || keys.ctrlKey || keys.altKey)
    )
      return e.preventDefault();
    const undoes =
      Platform.OS === 'web' &&
      letterOf({ key, code: keys.code }) === 'z' &&
      (keys.metaKey || keys.ctrlKey) &&
      !keys.shiftKey &&
      !keys.altKey;
    // Nothing was written since two notes were joined, or it is undone.
    if (undoes && joined.current?.from === id) {
      const { card } = joined.current;
      if (store.unmerge(leafId, joined.current)) {
        joined.current = null;
        pendingFocus.current = { id: card.id, caret: 0 };
        return e.preventDefault();
      }
    }
    // The field's own undo first; with nothing left in it, the break it
    // started with.
    if (undoes && broken.current?.to === id && !canUndoIn(e.target)) {
      const { from, was, after } = broken.current;
      if (store.unbreak(leafId, broken.current))
        pendingFocus.current = { id: from, caret: was.length - after.length };
      broken.current = null;
      return e.preventDefault();
    }
    // Nor any typing: then what was archived before it.
    if (undoes && !canUndoIn(e.target) && onUndo()) return e.preventDefault();
    if (!caret || caret.start !== caret.end || isComposing(keys)) return;
    if (
      Platform.OS === 'web' &&
      id !== null &&
      key === 'Enter' &&
      !(keys.shiftKey || keys.metaKey || keys.ctrlKey || keys.altKey)
    ) {
      const words = askAt(textOf(id), caret.start);
      if (words) {
        findPictures(id, words);
        return e.preventDefault();
      }
    }
    const index =
      id === null ? chunks.length : chunks.findIndex((c) => c.id === id);
    const item = chunks[index];
    const prev = chunks[index - 1];
    const next = chunks[index + 1];
    const text = item && isTextItem(item) ? item.text : '';
    const inLink = item !== undefined && isBlock(item);
    const atStart = caret.start === 0;
    // A blank line that starts a section with more in it goes by itself first,
    // and the break only with the next press. Not one the break has just made:
    // there the key takes back the break.
    const blankHead =
      item !== undefined &&
      text === '' &&
      !justOpened &&
      starts.has(item.id) &&
      next !== undefined &&
      !starts.has(next.id);
    const dropHead = (): boolean => {
      onStep(() => store.dropBlankChunk(leafId, item.id));
      if (isBlock(next)) cleared.current = next.id;
      return goTo(index + 1, 'above', null);
    };
    // The same for one with more text under it, where no text above takes it
    // in: it goes before the break or the block above is touched.
    const dropBlankLine = (): boolean => {
      if (id === null || justOpened || (prev && !isBlock(prev))) return false;
      const field = fields.current.get(id);
      const left = removeBlankHead(text, caret.start);
      if (!field || !left) return false;
      applyEdit(field, text, left, (now) => onChange(id, now));
      return true;
    };

    if (Platform.OS !== 'web') {
      // No way to select a block there: only text joins text.
      if (key !== 'Backspace' || !atStart || !id) return;
      if (dropBlankLine()) return;
      if (blankHead) {
        onStep(() => store.dropBlankChunk(leafId, id));
        if (!isBlock(next)) goTo(index + 1, 'above', null);
      } else if (starts.has(id) && (inLink || isBlock(prev)))
        onStep(() => store.removeBreak(leafId, id));
      else if (!inLink && prev && !isBlock(prev)) join(id);
      return;
    }

    const plain =
      !keys.shiftKey && !keys.metaKey && !keys.ctrlKey && !keys.altKey;
    const atEnd = caret.start === text.length;
    const act = (): boolean => {
      if (key === 'Backspace') {
        if (!atStart) return false;
        if (blankHead) return dropHead();
        if (dropBlankLine()) return true;
        // The break above goes first, where there is no text to join.
        if (item && starts.has(item.id) && (inLink || isBlock(prev))) {
          // A blank line at the very end is there anyway after a block.
          const atEndOfAll = text === '' && !next;
          onStep(() => {
            store.removeBreak(leafId, item.id);
            if (atEndOfAll) store.dropBlankChunk(leafId, item.id);
          });
          if (atEndOfAll) focusNote(TAIL);
          return true;
        }
        if (inLink) return (selectBlock(item.id), true);
        if (prev && isBlock(prev)) {
          if (id) store.dropBlankChunk(leafId, id);
          selectBlock(endOf(prev.id));
          return true;
        }
        if (!id) return false;
        if (prev) {
          join(id);
          return true;
        }
        // A blank line above everything: there is nothing to join it to.
        if (text !== '' || !next) return false;
        store.dropBlankChunk(leafId, id);
        return goTo(index + 1, 'above', null);
      }
      if (!plain) return false;
      switch (key) {
        case 'Delete':
          if (!atEnd || !id || !next) return false;
          if (isBlock(next) && starts.has(next.id)) {
            onStep(() => store.removeBreak(leafId, next.id));
          } else if (isBlock(next)) {
            if (text === '') {
              cleared.current = next.id;
              onStep(() => store.dropBlankChunk(leafId, id));
            }
            selectBlock(next.id);
          } else if (!inLink) {
            join(next.id);
            pendingFocus.current = { id, caret: text.length };
          }
          return true;
        case 'ArrowLeft':
        case 'ArrowRight':
          // Hebrew and Arabic go on to the left.
          return (key === 'ArrowRight') !== readsLeft(e.target)
            ? atEnd && goTo(index + 1, 'above', null)
            : caret.start <= textStart(text) && goTo(index - 1, 'below', null);
        case 'ArrowUp':
        case 'ArrowDown': {
          const line = caretLine(e.target);
          const up = key === 'ArrowUp';
          if (!line || !(up ? line.first : line.last)) return false;
          const x = column ?? line.x;
          if (!goTo(up ? index - 1 : index + 1, up ? 'below' : 'above', x))
            return false;
          goalX.current = x;
          return true;
        }
        case 'Enter':
          // Another line in a link's note would turn its card back into text.
          if (!inLink || !atEnd) return false;
          writeBelow(index);
          return true;
        case 'Escape':
          if (inLink) selectBlock(item.id);
          return inLink;
        default:
          return false;
      }
    };
    if (act()) e.preventDefault();
  };

  const selectedIndex = chunks.findIndex(
    (c) => selectedId !== null && c.id === rowOf.get(selectedId)
  );
  const selectedRow = chunks[selectedIndex];
  // Photos are selected one by one, along their gallery.
  const gallery = selectedRow ? (photosOf.get(selectedRow.id) ?? []) : [];
  const photoIndex = gallery.findIndex((photo) => photo.id === selectedId);
  const selectedBlock = photoIndex < 0 ? selectedRow : gallery[photoIndex];
  // Archives the selected block, and leaves you next to where it was.
  const archiveBlock = () => {
    const prev = chunks[selectedIndex - 1];
    const next = chunks[selectedIndex + 1];
    const beside = gallery[photoIndex - 1] ?? gallery[photoIndex + 1];
    onArchive(selectedBlock.id);
    if (beside) selectBlock(beside.id);
    else if (prev && !isBlock(prev))
      focusNote(prev.id, (prev as TextItem).text.length);
    else if (!next) focusNote(TAIL);
    else if (isBlock(next)) selectBlock(next.id);
    else focusNote(next.id);
  };
  /**
   * A break right under the selected block: what is under it in its section,
   * the rest of a gallery too, is one of its own then. With nothing there it
   * is a new section, to write in.
   */
  const breakBelow = () => {
    const photo = photoIndex < 0 ? undefined : gallery[photoIndex + 1];
    const next = chunks[selectedIndex + 1];
    if (photo) return onStep(() => store.addBreak(leafId, photo.id));
    if (next && !starts.has(next.id)) {
      onStep(() => store.addBreak(leafId, next.id));
      goTo(selectedIndex + 1, 'above', null);
      return;
    }
    let made = '';
    onStep(() => {
      made = store.insertTextChunk(leafId, selectedBlock.id, '');
      store.splitChunk(leafId, made, '', '');
    });
    focusNote(made);
  };
  // The dashes typed with a block selected: three are a break under it.
  const dashes = useRef({ id: '', count: 0 });
  useBlockKeys(
    keysHere && selectedBlock !== undefined && isBlock(selectedBlock),
    (e) => {
      const link = isTextItem(selectedBlock)
        ? soleLink(selectedBlock.text)
        : null;
      const mod = e.metaKey || e.ctrlKey;
      // The key for a break, as in a note: here it goes under the block.
      if (e.key === 'Enter' && mod && !isTextItem(selectedBlock)) {
        if (!e.repeat && !e.altKey && !e.shiftKey) breakBelow();
        return true;
      }
      if (e.key === 'Enter' && mod) {
        if (link && !e.repeat) void Linking.openURL(link);
        return link !== null;
      }
      if (mod || e.altKey || e.shiftKey) return false;
      const spared = cleared.current === selectedBlock.id;
      if (!e.repeat) cleared.current = null;
      const { id: dashed, count } = dashes.current;
      dashes.current = { id: '', count: 0 };
      if (e.key === '-') {
        const { id } = selectedBlock;
        const now = (dashed === id ? count : 0) + (e.repeat ? 0 : 1);
        if (now < 3) dashes.current = { id, count: now };
        else breakBelow();
        return true;
      }
      switch (e.key) {
        case 'ArrowUp':
          goTo(selectedIndex - 1, 'below', goalX.current);
          return true;
        case 'ArrowDown':
          goTo(selectedIndex + 1, 'above', goalX.current);
          return true;
        case 'ArrowLeft': {
          const photo = gallery[photoIndex - 1];
          if (photo) selectBlock(photo.id);
          else goTo(selectedIndex - 1, 'below', null);
          return true;
        }
        case 'ArrowRight': {
          const photo = gallery[photoIndex + 1];
          if (photo) selectBlock(photo.id);
          else goTo(selectedIndex + 1, 'above', null);
          return true;
        }
        case 'Enter':
          if (isTextItem(selectedBlock))
            focusNote(selectedBlock.id, selectedBlock.text.length);
          else writeBelow(selectedIndex);
          return true;
        case 'Backspace':
        case 'Delete':
          // Holding the key down to clear text must stop at a card.
          if (e.repeat) return true;
          if (!spared) archiveBlock();
          else if (e.key === 'Backspace' && starts.has(selectedRow.id)) {
            const prev = chunks[selectedIndex - 1];
            onStep(() => store.removeBreak(leafId, selectedRow.id));
            if (prev && !isBlock(prev))
              focusNote(prev.id, (prev as TextItem).text.length);
            else onSelect(null);
          }
          return true;
        case 'Escape':
          onSelect(null);
          return true;
        default:
          return false;
      }
    }
  );

  const onTailChange = (next: string) => {
    const id = store.insertTextChunk(leafId, last ? endOf(last.id) : null, '');
    rowKeys.becomes(id);
    // Its row stays put, so it won't be laid out anew.
    tops.current.set(id, tops.current.get(TAIL) ?? 0);
    enter(id);
    // It is that note's now, also before it is drawn as such.
    if (tailField.current) fields.current.set(id, tailField.current);
    onChange(id, next);
  };

  usePhotoSpot(
    useCallback(
      () =>
        pasteAfter.current === undefined
          ? null
          : photosAfter(pasteAfter.current),
      [photosAfter]
    ),
    'text'
  );

  // Links pasted on a line of their own are previews right away, with no need
  // for a break; within a line they're part of the text.
  usePasteLinks((links, field) => {
    const inTail = field === (tailField.current as unknown);
    const item = chunks.find(
      ({ id }) => fields.current.get(id) === (field as unknown)
    );
    const { selectionStart: caret, selectionEnd, value } = field;
    if (caret !== selectionEnd || !(inTail || (item && isTextItem(item))))
      return false;
    const alone =
      /(^|\n)[ \t]*$/.test(value.slice(0, caret)) &&
      /^[ \t]*(\n|$)/.test(value.slice(caret));
    const afterLink =
      item !== undefined && isBlock(item) && caret === value.length;
    if (!alone && !afterLink) return false;
    const after = item?.id ?? (last ? endOf(last.id) : null);
    const added = onAddLinks(after, caret, links);
    const atTheEnd = !item || item.id === last?.id;
    pendingFocus.current = added.rest
      ? { id: added.rest, caret: 0 }
      : atTheEnd
        ? { id: TAIL, caret: 0 }
        : { id: added.last, caret: links.at(-1)!.length };
    return true;
  });

  // Clicking the free space above the notes carries on at their end.
  const focusEnd = () => {
    const field = tail ? tailField.current : fields.current.get(last.id);
    if (!field) return;
    focusField(field);
    if (!tail && isTextItem(last)) setCaret(field, last.text.length);
  };

  const hub = useEditorHub();
  useEffect(() => hub.startWith(focusEnd));

  /** How far into its row a chunk starts, below the line or the gap. */
  const topOf = (id: string, index: number) =>
    starts.has(id)
      ? HEAD_PAD + HEAD + HEAD_UNDER
      : index > 0
        ? GAP
        : chunks.length > 0
          ? HEAD + HEAD_UNDER
          : 0;

  const headOf = (index: number): string => {
    let head = Math.min(index, chunks.length - 1);
    while (head > 0 && !starts.has(chunks[head].id)) head -= 1;
    return chunks[head].id;
  };

  // The empty field is drawn as one more text row, so that it can turn into
  // one (see createRowKeys).
  const empty = tail ? EMPTY : null;
  const shown = empty ? [...chunks, empty] : chunks;

  /** The section that ends with this row, unless there's nothing in it. */
  const endedBy = (index: number): string | null => {
    const next = shown[index + 1];
    if (next && !starts.has(next.id)) return null;
    const head = headOf(index);
    const from = shown.findIndex(({ id }) => id === head);
    return shown.slice(from, index + 1).every(isBlank) ? null : head;
  };

  const size = TEXT_SIZES[useSettings().textSize];
  const textStyle: TextStyle[] = [
    styles.text,
    { color: theme.text, fontSize: size.font },
    { lineHeight: size.line, minHeight: size.line },
  ];

  return (
    <ThemedView style={styles.root}>
      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } =
            e.nativeEvent;
          scrollTop.current = contentOffset.y;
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
          tabIndex={-1}
        />
        {shown.map((item, index) => {
          const key =
            item === empty ? rowKeys.tailKey(last?.id) : rowKeys.keyOf(item.id);
          const ended = last ? endedBy(index) : null;
          // A section with nothing in it has no buttons yet: their room is
          // kept, so that the first thing typed doesn't push it all up.
          const next = shown[index + 1];
          const bare = !ended && (!next || starts.has(next.id));
          const time = times?.get(item.id);
          const first = index === 0 || starts.has(item.id);
          const fade = fadeOf(time);
          // A section with nothing in it is never cleared: no days to say.
          let foot = index + 1;
          while (shown[foot] && !starts.has(shown[foot].id)) foot += 1;
          const timed =
            time && first && !shown.slice(index, foot).every(isBlank);
          return (
            <View
              key={key}
              ref={(row) => {
                if (row) rows.current.set(item.id, row);
                else rows.current.delete(item.id);
              }}
              // Its own stacking layer, so the highlight can sit behind the text.
              // What fades is what is in it: never its buttons.
              style={styles.chunk}
              onLayout={(e) => {
                tops.current.set(item.id, e.nativeEvent.layout.y);
                if (wanted.current === item.id) scrollToWanted();
              }}
            >
              {/* Behind the rest of the row, for presses beside it. */}
              <Pressable
                onPress={() => enterSection(index)}
                focusable={false}
                tabIndex={-1}
                style={styles.behind}
              />
              {starts.has(item.id) ? (
                <>
                  {/* Above the line is still the section before it. */}
                  <Pressable
                    onPress={() => enterSection(index - 1)}
                    focusable={false}
                    tabIndex={-1}
                    style={styles.aboveLine}
                  />
                </>
              ) : (
                index > 0 && <View style={styles.gap} />
              )}
              {/* Every section has its line, the first one too: where its
                  title is, and is given. Not a leaf with nothing in it. */}
              {first && item !== empty && (
                <SectionHead
                  title={titles.get(item.id)?.title}
                  top={index === 0}
                  fade={fade}
                  // Else Backspace would take what is still selected.
                  onWrite={() => onSelect(null)}
                  onDone={() => {
                    // On Android the keyboard goes, as after any field.
                    if (Platform.OS !== 'web') return;
                    if (isBlock(item)) enterSection(index);
                    else focusNote(item.id, textStart((item as TextItem).text));
                  }}
                  onTitle={(title) => {
                    // Kept as the leaf closes, which can be as it goes.
                    if (store.leaves.has(leafId))
                      store.setSectionTitle(leafId, item.id, title);
                  }}
                />
              )}
              {timed && (
                <View
                  accessibilityLabel={`${time.days} ${time.days === 1 ? 'day' : 'days'} left`}
                  style={[
                    styles.timer,
                    { backgroundColor: theme.background },
                    index === 0 && styles.timerAtTop,
                    // Something to read, not to press: the presses for the
                    // row behind it stop here.
                    webCursor('default'),
                  ]}
                >
                  <View style={[styles.timerFaded, { opacity: fade }]}>
                    <TimerIcon size={20} color={AccentColor} />
                    <ThemedText style={styles.timerDays}>
                      {time.days}
                    </ThemedText>
                  </View>
                </View>
              )}
              {lit.includes(item.id) && (
                <View
                  style={[
                    styles.lit,
                    {
                      backgroundColor: theme.backgroundSelected,
                      // Below the divider, when there is one.
                      top: topOf(item.id, index) - Spacing.one,
                    },
                    // One piece with the rows around it.
                    item.id !== lit[0] && styles.litOn,
                    item.id !== lit.at(-1) && styles.litBefore,
                  ]}
                />
              )}
              {item !== empty && isTextItem(item) && (
                <Flash
                  id={item.id}
                  style={[
                    styles.lit,
                    { top: topOf(item.id, index) - Spacing.one },
                  ]}
                />
              )}
              {selectedSection?.includes(item.id) && (
                <View
                  style={[
                    styles.lit,
                    styles.all,
                    { top: topOf(item.id, index) - Spacing.one },
                  ]}
                />
              )}
              <View style={{ opacity: fade }}>
                {isTextItem(item) ? (
                  <TextChunk
                    item={item}
                    undo={undo}
                    noteId={item === empty ? null : item.id}
                    selected={item.id === selectedId}
                    style={textStyle}
                    size={size}
                    placeholder={
                      item === shown.at(-1) ? 'Start typing…' : undefined
                    }
                    // Web opens an empty leaf with the caret ready. On Android the
                    // same prop throws the keyboard up before you have asked for it.
                    autoFocus={Platform.OS === 'web' && !last}
                    placeholderColor={theme.textSecondary}
                    register={(field) => {
                      if (item === empty) tailField.current = field;
                      else if (field) fields.current.set(item.id, field);
                      else fields.current.delete(item.id);
                    }}
                    // This field's key as it was drawn: it may be another's by now.
                    onChange={(next, base) => onFieldChange(key, next, base)}
                    onKeyPress={(e) =>
                      onKeyPress(item === empty ? null : item.id, e)
                    }
                    onCaret={(caret) => carets.current.set(item.id, caret)}
                    onFocus={() => {
                      pasteAfter.current =
                        item !== empty ? item.id : last ? endOf(last.id) : null;
                      onEnter(pasteAfter.current);
                    }}
                    onBlur={() => {
                      pasteAfter.current = undefined;
                      dropDraft(item.id);
                    }}
                  />
                ) : (
                  <PhotoGallery
                    photos={photosOf.get(item.id) ?? [item]}
                    selectedId={selectedId}
                    onCanvas={photosOnCanvas}
                    onPress={(id) => {
                      selectBlock(id);
                      const pressed = items[id];
                      if (pressed && isFileItem(pressed)) openOrSay(pressed);
                      else onShowPhoto(id);
                    }}
                    onHold={onCopyPhoto}
                    register={(id, view) => {
                      if (view) photoViews.current.set(id, view);
                      else photoViews.current.delete(id);
                    }}
                  />
                )}
              </View>
              {bare && <View style={styles.bare} />}
              {ended && (
                <SectionTools
                  onMove={
                    store.isLastSection(leafId, ended)
                      ? undefined
                      : () => store.sectionToEnd(leafId, ended)
                  }
                  onCopy={() => onCopySection(store.sectionOf(leafId, ended))}
                  onArchive={() =>
                    onArchiveSection(store.sectionOf(leafId, ended))
                  }
                />
              )}
            </View>
          );
        })}
      </ScrollView>
    </ThemedView>
  );
}

function TextChunk({
  item,
  undo,
  noteId,
  selected,
  style,
  size,
  placeholder,
  placeholderColor,
  autoFocus,
  register,
  onChange,
  onKeyPress,
  onCaret,
  onFocus,
  onBlur,
}: {
  item: TextItem;
  undo: LeafUndo;
  /** Null for the line that is no note yet. */
  noteId: string | null;
  selected: boolean;
  style: TextStyle[];
  size: TextSize;
  placeholder: string | undefined;
  placeholderColor: string;
  autoFocus: boolean;
  register: (field: TextInput | null) => void;
  onChange: (next: string, base?: string) => void;
  onKeyPress: (e: NativeSyntheticEvent<TextInputKeyPressEventData>) => void;
  onCaret: (caret: { start: number; end: number }) => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  const link = useMemo(() => soleLink(item.text), [item.text]);
  const asks = useMemo(
    () => item.text.split('\n').map(askOf).find(Boolean),
    [item.text]
  );
  const field = useRef<TextInput>(null);
  const { fontScale } = useWindowDimensions();
  // Android gives an empty last line the font's own height, less than the line
  // height. With whole lines kept for the text, the note doesn't grow, and push
  // the rest up, once something is typed there.
  const [lines, setLines] = useState(1);
  const { text } = item;
  const toggle = (line: number) => {
    const next = toggleTask(item.text, line);
    const input = field.current;
    const now = input?.isFocused() ? caretOf(input) : null;
    // On web a new value would send the caret to the end; on Android the text
    // keeps its length, and the caret its place.
    if (input && now)
      applyEdit(input, item.text, { text: next, ...now }, onChange);
    else onChange(next);
  };
  return (
    // A link is a link here, with no card: its preview is the canvas's.
    <View>
      <View style={styles.field}>
        <NoteInput
          ref={(input) => {
            field.current = input;
            register(input);
          }}
          value={text}
          onChangeText={onChange}
          onKeyPress={onKeyPress}
          onCaret={onCaret}
          native={hasEditor}
          margin
          undo={undo}
          noteId={noteId}
          onFocus={onFocus}
          onBlur={onBlur}
          multiline
          // As TaskBoxes lays it out.
          textBreakStrategy="simple"
          onContentSizeChange={
            Platform.OS === 'android'
              ? (e) =>
                  setLines(
                    linesIn(e.nativeEvent.contentSize.height / fontScale, size)
                  )
              : undefined
          }
          // For Android. Its placeholder doesn't get the line height, so at the
          // top it would sit higher than the text that replaces it. A short line
          // fills its field, so there it looks the same either way, and not
          // switching at the first letter is what keeps that from flickering.
          textAlignVertical={SHORT_LINE.test(item.text) ? 'center' : 'top'}
          placeholder={placeholder}
          placeholderTextColor={placeholderColor}
          autoFocus={autoFocus}
          style={[...style, { minHeight: lines * size.line * fontScale }]}
        />
        {!hasEditor && (
          <TaskBoxes
            size={size.box}
            background={theme.background}
            text={text}
            style={style}
            onToggle={toggle}
          />
        )}
      </View>
      {asks && (
        <ThemedText type="small" themeColor="textSecondary">
          Enter to find pictures of “{asks}”
        </ThemedText>
      )}
      {link && selected ? <SelectedEdge /> : null}
    </View>
  );
}

// RN Web renders a multiline TextInput as a <textarea>: drop the focus ring
// (the fields are borderless page text) and size each one to its content —
// field-sizing isn't in the RN style types, hence the cast. Native multiline
// fields already grow with their text.
const webText = Platform.select({
  web: { outlineStyle: 'none', fieldSizing: 'content' } as unknown as TextStyle,
});

/** The notes' text, and the box of a task in it, by what is set. */
const TEXT_SIZES = {
  small: { font: 14, line: 23, box: 16 },
  medium: { font: 16, line: 26, box: 18 },
  large: { font: 20, line: 33, box: 22 },
} as const;
type TextSize = (typeof TEXT_SIZES)[keyof typeof TEXT_SIZES];
/** The lines in text this tall, the last of which may be a short one. A bit
 * over a whole line is only rounding. */
const linesIn = (height: number, { line }: TextSize): number =>
  Math.max(1, Math.ceil(height / line - 0.2));

/** Text too short to wrap onto a second line, even in a narrow window. */
const SHORT_LINE = /^.{0,20}$/;

/** Over the space around the notes, as a press there puts the caret in them. */
const textCursor = Platform.select({
  web: { cursor: 'text' } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  bare: {
    height: TOOLS_SPACE,
  },
  root: {
    flex: 1,
  },
  column: {
    paddingLeft: Spacing.four,
    flexGrow: 1,
  },
  text: {
    fontFamily: FontFamily,
    padding: 0,
    ...webText,
  },
  grow: {
    flexGrow: 1,
  },
  field: {
    pointerEvents: 'box-none',
  },
  gap: {
    height: GAP,
    pointerEvents: 'none',
  },
  behind: {
    ...StyleSheet.absoluteFill,
    // The page's margins too.
    left: -Spacing.four,
    right: -Spacing.four,
    ...textCursor,
  },
  aboveLine: {
    height: HEAD_PAD,
    marginHorizontal: -Spacing.four,
    ...textCursor,
  },
  chunk: {
    zIndex: 0,
  },
  // At the end of its section's line, which stops for it.
  timer: {
    position: 'absolute',
    right: 0,
    top: Spacing.three + SECTION_LINE / 2 - 12,
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingLeft: Spacing.two,
  },
  timerFaded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  timerDays: {
    color: AccentColor,
  },
  timerAtTop: {
    top: HEAD / 2 - 12,
  },
  // Over what it covers, as photos and cards would hide it otherwise.
  all: {
    zIndex: 1,
    backgroundColor: AccentTint,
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
  litOn: {
    top: -Spacing.one,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  litBefore: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
});
