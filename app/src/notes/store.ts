import * as Y from 'yjs';

import { createNoteId } from '@/utils/note-id';

import {
  CENTER_SLOT,
  LINE_CARD,
  SLOT,
  enlargeCard,
  growCard,
  overlaps,
  placeBlock,
} from './canvas-math';
import { KEPT_FILE_BYTES } from './files';
import { LINK_SIZE, fitText } from './fit-text';
import { iconLabel } from './leaf-icon-name';
import { soleLink } from './links';
import {
  CARD_GAP,
  arrangeCards,
  arrangeSections,
  boxAround,
  isArranged,
  isTidy,
  makeRoom,
  placeBox,
} from './section-boxes';
import { diffEdit, findBreak } from './text-edit';
import { isTextItem } from './types';

import type { Point, Rect, Size } from './canvas-math';
import type {
  ArchivedCards,
  ArchivedLeaf,
  CanvasItem,
  ImageItem,
  IngestedImage,
  LeafMeta,
} from './types';

/**
 * Transaction origin for user-initiated item edits. UndoManagers track ONLY
 * this origin, so provider-applied updates and setup writes (leaf creation)
 * are never undoable. Matched by reference — always import this constant.
 */
export const UI_ORIGIN = Symbol('mitsume-ui');

/**
 * Transaction origin for typing in the notes and the splits/merges it causes.
 * Deliberately NOT tracked by the canvas undo: the text field keeps its own
 * undo (leaf-undo.ts has the two take turns).
 */
export const TYPING_ORIGIN = Symbol('mitsume-typing');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A temporal leaf's sections go after this many days, until you say other. */
export const TEMPORAL_DAYS = 7;

/** What a section of a temporal leaf has left (see timeLeft). */
export type TimeLeft = { days: number; left: number; gone: boolean };

export const DEFAULT_LEAF_ICON = 'book';

/**
 * A pasted link's chunk, and the one with the rest of the note it was pasted
 * into, if it came before any.
 */
export type AddedLinks = { last: string; rest: string | null };

/** A break just typed: the note it was typed in, and the two it left. */
export type Broken = {
  from: string;
  to: string;
  /** All of the note before the break. */
  was: string;
  before: string;
  after: string;
};

/** Two notes just joined: what they were, for them to be so again. */
export type Joined = {
  from: string;
  was: string;
  /** All of the one that went, and what it came right after. */
  card: CanvasItem;
  after: string;
  /** How the first reads with it. */
  now: string;
};

/** A row of the notes: one text chunk, or photos that follow each other. */
export type NoteRow = {
  ids: string[];
  /** There's a break before it, so it starts a section. */
  starts: boolean;
};

type YLeaf = Y.Map<unknown>;
type YItem = Y.Map<unknown>;
/** What a photo or file is made of. */
type ImageBlobs = Pick<
  ImageItem,
  'displayHash' | 'originalHash' | 'originalSize' | 'name'
>;

/**
 * All access to the notes doc. A leaf's notes and canvas are two views of
 * the same chunks: every chunk is a card (an item), and the notes show the
 * cards in their own order. Leaves live in a root map keyed by id; each is a
 * Y.Map { icon, createdAt, order?, items: Y.Map<itemId, Y.Map> }. Items are
 * nested maps so a move rewrites only x/y (small updates, precise undo); a
 * text item holds its body as a nested Y.Text. The notes order is a separate
 * root array per leaf (see chunkListFor). The canvas half keeps its item
 * APIs keyed by `canvasId`, which is the leaf's id.
 *
 * The root key is still 'canvases' — leaves were canvases before they gained
 * a notepad, and renaming the key would orphan every existing image.
 */
export function createNotesStore(doc: Y.Doc) {
  const leaves = doc.getMap<YLeaf>('canvases');
  /**
   * Cards out of their leaf, by the id they were put away under. Plain JSON,
   * as nobody writes in them there.
   */
  const archive = doc.getMap<ArchivedCards>('archive');
  /** What is set for every device, unlike the settings, which are one's own. */
  const prefs = doc.getMap<unknown>('prefs');

  const transactUI = (fn: () => void) => doc.transact(fn, UI_ORIGIN);

  const leafFor = (leafId: string): YLeaf => {
    const leaf = leaves.get(leafId);
    if (!leaf) throw new Error(`unknown leaf: ${leafId}`);
    return leaf;
  };

  const itemsMapFor = (canvasId: string): Y.Map<YItem> =>
    leafFor(canvasId).get('items') as Y.Map<YItem>;

  const putLeaf = (
    id: string,
    icon: string,
    createdAt: number,
    order?: number
  ) => {
    const leaf = new Y.Map<unknown>();
    leaf.set('icon', icon);
    leaf.set('createdAt', createdAt);
    if (order !== undefined) leaf.set('order', order);
    leaf.set('items', new Y.Map<YItem>());
    leaves.set(id, leaf);
  };

  /**
   * Seeds the first leaf, outside the undo origin, and only when there are no
   * leaves at all (but for archived ones) — so deleting it can't bring it back. Returns its id, or
   * null when there was no need. Every device's has its OWN id: under a shared
   * one, two devices that each wrote notes before their first sync would keep
   * only one of the two leaves, notes and all (same-key sets in a Y.Map
   * replace, they don't merge).
   */
  const ensureDefaultLeaf = (id: string = createNoteId()): string | null => {
    if (listLeaves().length > 0) return null;
    doc.transact(() => putLeaf(id, DEFAULT_LEAF_ICON, Date.now()));
    return id;
  };

  /**
   * Takes back a seeded leaf nobody wrote in, once the first sync shows there
   * were leaves elsewhere all along. Keeps it if it's the only one.
   */
  const dropBlankSeed = (leafId: string) => {
    if (leaves.has(leafId) && itemsMapFor(leafId).size === 0)
      deleteLeaf(leafId);
  };

  /**
   * Leaves in rail order. `order` is a fractional position written by
   * moveLeaf; leaves never moved fall back to createdAt, so leaves from
   * before reordering existed keep their creation order. Not archived ones.
   * The pinned ones come first, in their own order.
   */
  const listLeaves = (): LeafMeta[] =>
    Array.from(leaves.entries())
      .filter(([, leaf]) => !leaf.get('archived'))
      .map(([id, leaf]) => {
        const createdAt = leaf.get('createdAt') as number;
        return {
          id,
          icon: leaf.get('icon') as string,
          createdAt,
          order: (leaf.get('order') as number | undefined) ?? createdAt,
          pinned: leaf.get('pinned') === true,
          temporal: typeof leaf.get('temporal') === 'number',
        };
      })
      .sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          a.order - b.order ||
          (a.id < b.id ? -1 : 1)
      );

  /** Creates a leaf at the end of the rail and returns its id. Not undoable. */
  const createLeaf = (icon: string, now: number = Date.now()): string => {
    const id = createNoteId(now);
    const last = listLeaves().at(-1);
    doc.transact(() => putLeaf(id, icon, now, last ? last.order + 1 : now));
    return id;
  };

  /**
   * Moves a leaf to `toIndex` in rail order by giving it an order between its
   * new neighbours, so only the moved leaf is rewritten (two devices
   * reordering different leaves both keep their move). Not undoable. A
   * pinned leaf stays among the pinned ones, and the others under them:
   * further than that it goes to the end of its own. With `pinned` it is
   * made one of those first, or let go.
   */
  const moveLeaf = (
    leafId: string,
    toIndex: number,
    pinned = leaves.get(leafId)?.get('pinned') === true
  ) => {
    const all = listLeaves().filter((leaf) => leaf.id !== leafId);
    const others = all.filter((leaf) => leaf.pinned === pinned);
    const first = pinned ? 0 : all.length - others.length;
    const index = Math.max(0, Math.min(toIndex - first, others.length));
    const before = others[index - 1]?.order;
    const after = others[index]?.order;
    const order =
      before !== undefined && after !== undefined
        ? (before + after) / 2
        : before !== undefined
          ? before + 1
          : after !== undefined
            ? after - 1
            : 0;
    doc.transact(() => {
      const leaf = leafFor(leafId);
      if (pinned) leaf.set('pinned', true);
      else if (leaf.has('pinned')) leaf.delete('pinned');
      leaf.set('order', order);
    });
  };

  /**
   * Pins a leaf, as the last of the pinned ones, or lets it go again, as the
   * first of the others: next to the line either way. Not undoable.
   */
  const pinLeaf = (leafId: string, pinned: boolean) => {
    const others = listLeaves().filter(
      (leaf) => leaf.id !== leafId && leaf.pinned === pinned
    );
    const order = pinned ? others.at(-1)?.order : others[0]?.order;
    doc.transact(() => {
      const leaf = leafFor(leafId);
      if (pinned) leaf.set('pinned', true);
      else leaf.delete('pinned');
      if (order !== undefined) leaf.set('order', order + (pinned ? 1 : -1));
    });
  };

  /**
   * Makes a leaf temporal, or as the others again. It keeps since when: what
   * was in it by then counts from there, not from when it was written.
   */
  const setLeafTemporal = (
    leafId: string,
    temporal: boolean,
    now: number = Date.now()
  ) =>
    doc.transact(() => {
      if (temporal) leafFor(leafId).set('temporal', now);
      else leafFor(leafId).delete('temporal');
    });

  /** After how many days a temporal leaf's section goes; on every device. */
  const temporalDays = (): number => {
    const days = prefs.get('temporalDays');
    return typeof days === 'number' && days > 0 ? days : TEMPORAL_DAYS;
  };
  const setTemporalDays = (days: number) =>
    doc.transact(() => prefs.set('temporalDays', days));

  /** Gives a leaf another icon. Not undoable. */
  const setLeafIcon = (leafId: string, icon: string) =>
    doc.transact(() => leafFor(leafId).set('icon', icon));

  /** How much is in a leaf: notes with something written, photos, files. */
  const countCards = (leafId: string) => {
    const count = { notes: 0, photos: 0, files: 0 };
    for (const [id, item] of itemsMapFor(leafId)) {
      const text = textOf(leafId, id);
      if (!text) count[item.has('name') ? 'files' : 'photos'] += 1;
      else if (text.toString().trim()) count.notes += 1;
    }
    return count;
  };

  /**
   * The single notepad a leaf had before its notes became chunks — a Y.Text
   * root, emptied once migrateNotepads has moved it into a chunk. (The one
   * pre-leaf notepad at root 'notepad' is left behind unused.)
   */
  const notepadFor = (leafId: string): Y.Text =>
    doc.getText(`notepad:${leafId}`);

  /**
   * The notes order of a leaf's chunks: item ids. A root array rather than a
   * field on the leaf map, for the same reason as the old notepad — a root
   * type needs no seeding, so two devices touching it merge instead of one
   * replacing the other's. It can hold duplicates (two devices filling in
   * unlisted items at once) and ids of deleted items; chunkOrder reads past
   * both.
   */
  const chunkListFor = (leafId: string): Y.Array<string> =>
    doc.getArray<string>(`chunks:${leafId}`);

  /**
   * Item ids in notes order: the listed ones first (first occurrence wins),
   * then any item not listed — images from before the notes and canvas were
   * one — oldest first (ids are time-prefixed).
   */
  const chunkOrder = (leafId: string): string[] => {
    const items = itemsMapFor(leafId);
    const seen = new Set<string>();
    for (const id of chunkListFor(leafId).toArray())
      if (items.has(id)) seen.add(id);
    const unlisted = [...items.keys()].filter((id) => !seen.has(id)).sort();
    return [...seen, ...unlisted];
  };

  /** The items the notes show, in order: all but photos taken out of them. */
  const noteOrder = (leafId: string): string[] =>
    chunkOrder(leafId).filter(
      (id) => !itemsMapFor(leafId).get(id)?.get('hidden')
    );

  /**
   * The chunks that start a section: the ones after a break. Those made
   * before breaks were kept say nothing, so they go by what they are: text
   * after text was split off it, anything else just came next.
   */
  const sectionStarts = (leafId: string): Set<string> => {
    const starts = new Set<string>();
    let first = true;
    let afterText = false;
    for (const id of chunkOrder(leafId)) {
      const made = itemsMapFor(leafId).get(id)?.get('section');
      const text = textOf(leafId, id)?.toString();
      if (!first && (made ?? (afterText && text !== undefined))) starts.add(id);
      first = false;
      afterText = text !== undefined && soleLink(text) === null;
    }
    return starts;
  };

  /** The notes as shown: photos that follow each other share a row. */
  const noteRows = (leafId: string): NoteRow[] => {
    const starts = sectionStarts(leafId);
    const rows: NoteRow[] = [];
    let photos = false;
    // A break before a photo taken out of the notes is still there.
    let pending = false;
    for (const id of chunkOrder(leafId)) {
      pending ||= starts.has(id);
      if (itemsMapFor(leafId).get(id)?.get('hidden')) continue;
      const photo = !textOf(leafId, id);
      const row = rows.at(-1);
      if (row && photo && photos && !pending) row.ids.push(id);
      else rows.push({ ids: [id], starts: pending && row !== undefined });
      photos = photo;
      pending = false;
    }
    return rows;
  };

  /**
   * Puts a break before a chunk, also within a gallery: it and what follows
   * it in its section are one of their own, with a box to itself. The title
   * stays with what is above. One undo step.
   */
  const addBreak = (leafId: string, id: string) => {
    const was = sections(leafId).find((ids) => ids.includes(id));
    if (!was || was[0] === id) return;
    const items = itemsMapFor(leafId);
    const own = was.slice(was.indexOf(id));
    transactUI(() => {
      const tidy = isTidy(boxesOf(leafId).map(({ rect }) => rect));
      items.get(id)!.set('section', true);
      for (const each of own) {
        const title = items.get(each)!.get('title');
        if (title === undefined) continue;
        items.get(each)!.delete('title');
        items.get(was[0])!.set('title', title);
      }
      const cards = own.filter((each) => hasCard(leafId, each));
      if (tidy && cards.length > 0) placeSection(leafId, cards);
    });
  };

  /** Takes away the break before a chunk, joining the two sections. */
  const removeBreak = (leafId: string, id: string) =>
    doc.transact(
      () =>
        withRoom(leafId, () => {
          const order = chunkOrder(leafId);
          for (let i = order.indexOf(id); i >= 0; i -= 1) {
            itemsMapFor(leafId).get(order[i])!.set('section', false);
            // The section it joins has its own title, or none.
            itemsMapFor(leafId).get(order[i])!.delete('title');
            // It may belong to photos just above that the notes don't show.
            if (
              i === 0 ||
              !itemsMapFor(leafId)
                .get(order[i - 1])!
                .get('hidden')
            )
              break;
          }
        }),
      TYPING_ORIGIN
    );

  /** Deletes a chunk and its card; the rest of its section stays one. */
  const removeChunk = (leafId: string, id: string) => {
    const starts = sectionStarts(leafId);
    const order = chunkOrder(leafId);
    const next = order[order.indexOf(id) + 1];
    // Said outright: what the next one follows is about to change.
    if (next) {
      const yNext = itemsMapFor(leafId).get(next)!;
      // Its section's title stays with what is left of the section.
      const title = itemsMapFor(leafId).get(id)?.get('title');
      if (title && !starts.has(next)) yNext.set('title', title);
      yNext.set('section', starts.has(id) || starts.has(next));
    }
    itemsMapFor(leafId).delete(id);
    unlist(leafId, id);
  };

  /** Write the unlisted items into the list, so positions can be named. */
  const materialize = (leafId: string) => {
    const list = chunkListFor(leafId);
    const listed = new Set(list.toArray());
    const unlisted = chunkOrder(leafId).filter((id) => !listed.has(id));
    if (unlisted.length) list.push(unlisted);
  };

  /** Put `id` into the notes right after `afterId` (null = at the top). */
  const listAfter = (leafId: string, afterId: string | null, id: string) => {
    materialize(leafId);
    const list = chunkListFor(leafId);
    const index = afterId === null ? -1 : list.toArray().indexOf(afterId);
    list.insert(index + 1, [id]);
  };

  const unlist = (leafId: string, id: string) => {
    const list = chunkListFor(leafId);
    const ids = list.toArray();
    for (let i = ids.length - 1; i >= 0; i -= 1)
      if (ids[i] === id) list.delete(i, 1);
  };

  const rectOf = (yItem: YItem): Rect => ({
    x: yItem.get('x') as number,
    y: yItem.get('y') as number,
    w: yItem.get('w') as number,
    h: yItem.get('h') as number,
  });

  /** All the chunks of each section in order, hidden photos included. */
  const sections = (leafId: string): string[][] => {
    const starts = sectionStarts(leafId);
    const all: string[][] = [];
    for (const id of chunkOrder(leafId)) {
      if (all.length === 0 || starts.has(id)) all.push([]);
      all.at(-1)!.push(id);
    }
    return all;
  };

  /**
   * The title of each section that has one, by every chunk of it; `head` is
   * the section's first chunk. A title is kept on one chunk of its section,
   * the first when it is given.
   */
  const sectionTitles = (
    leafId: string
  ): Map<string, { title: string; head: string }> => {
    const titles = new Map<string, { title: string; head: string }>();
    const items = itemsMapFor(leafId);
    for (const ids of sections(leafId)) {
      const kept = ids
        .map((id) => items.get(id)?.get('title'))
        .find((title) => typeof title === 'string' && title.length > 0);
      if (typeof kept !== 'string') continue;
      for (const id of ids) titles.set(id, { title: kept, head: ids[0] });
    }
    return titles;
  };

  /** Gives the section chunk `id` is in a title; none, for an empty one. */
  const setSectionTitle = (leafId: string, id: string, title: string) =>
    transactUI(() => {
      const ids = sections(leafId).find((all) => all.includes(id));
      if (!ids) return;
      const items = itemsMapFor(leafId);
      const next = title.trim();
      for (const each of ids) items.get(each)?.delete('title');
      if (next) items.get(ids[0])?.set('title', next);
    });

  const rectsOf = (leafId: string, ids: readonly string[]): Rect[] =>
    ids.map((id) => rectOf(itemsMapFor(leafId).get(id)!));

  /** Whether a chunk has a card: a blank note has none until you type. */
  const hasCard = (leafId: string, id: string): boolean =>
    textOf(leafId, id)?.length !== 0;

  /** The sections that have cards: which, and the box around them. */
  const boxesOf = (leafId: string) =>
    sections(leafId).flatMap((all) => {
      const ids = all.filter((id) => hasCard(leafId, id));
      const rect = boxAround(rectsOf(leafId, ids));
      return rect ? [{ ids, rect }] : [];
    });

  const shift = (
    leafId: string,
    ids: readonly string[],
    dx: number,
    dy: number
  ) => {
    if (dx === 0 && dy === 0) return;
    for (const id of ids) {
      const yItem = itemsMapFor(leafId).get(id)!;
      yItem.set('x', (yItem.get('x') as number) + dx);
      yItem.set('y', (yItem.get('y') as number) + dy);
    }
  };

  /**
   * What arrangeCards goes by. A link is shown as a picture of its page, so it
   * goes with the photos, not the notes.
   */
  const sizedOf = (leafId: string, ids: readonly string[]) =>
    ids.map((id) => {
      const text = textOf(leafId, id);
      return {
        ...rectOf(itemsMapFor(leafId).get(id)!),
        id,
        words: text !== null && soleLink(text.toString()) === null,
      };
    });

  const putAt = (leafId: string, id: string, x: number, y: number) => {
    const yItem = itemsMapFor(leafId).get(id)!;
    if (yItem.get('x') !== x) yItem.set('x', x);
    if (yItem.get('y') !== y) yItem.set('y', y);
  };

  /** Arranges a section's cards from this top left corner on. */
  const arrangeAt = (
    leafId: string,
    ids: readonly string[],
    { x, y }: Point
  ) => {
    const rects = arrangeCards(sizedOf(leafId, ids));
    const box = boxAround(rects)!;
    ids.forEach((id, i) =>
      putAt(leafId, id, rects[i].x + x - box.x, rects[i].y + y - box.y)
    );
  };

  /**
   * Makes a change, then puts the sections it touched right: one that was
   * arranged is arranged again (unless you put a card somewhere yourself,
   * `byHand`), and the others make way for what it became (see makeRoom).
   * `change` hears whether the sections are tidy, each clear of the others.
   * Where they aren't, as on a canvas from before sections had cards, nothing
   * else is moved: that is up to Tidy. Within a transaction.
   */
  const withRoom = (
    leafId: string,
    change: (tidy: boolean) => void,
    byHand = false,
    moved = false
  ) => {
    const before = boxesOf(leafId).map((box) => ({
      ...box,
      arranged: isArranged(sizedOf(leafId, box.ids)),
    }));
    const tidy = isTidy(before.map(({ rect }) => rect));
    change(tidy);
    if (!tidy) return;
    const same = (a: Rect, b: Rect) =>
      a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
    const touched = boxesOf(leafId).flatMap(({ ids, rect }) => {
      const were = before.filter((box) =>
        box.ids.some((id) => ids.includes(id))
      );
      const [was] = were;
      const arranged = were.every((box) => box.arranged);
      const still =
        were.length === 1 &&
        was.ids.join() === ids.join() &&
        same(was.rect, rect) &&
        (!arranged || isArranged(sizedOf(leafId, ids)));
      return still ? [] : [{ ids, was, arranged: were.length > 0 && arranged }];
    });
    for (const { ids, was, arranged } of touched) {
      if (arranged && !byHand && !isArranged(sizedOf(leafId, ids)))
        arrangeAt(leafId, ids, was.rect);
      const now = boxesOf(leafId);
      const next = makeRoom(
        now.map(({ rect }) => rect),
        now.findIndex((box) => box.ids[0] === ids[0]),
        // One that grew shoves what was beside it on, the way it grew. One
        // set down somewhere else is no nearer what it left: the others go
        // the shortest way out from under it.
        moved ? null : (was?.rect ?? null),
        undefined,
        true
      );
      now.forEach((box, i) =>
        shift(leafId, box.ids, next[i].x - box.rect.x, next[i].y - box.rect.y)
      );
    }
  };

  /**
   * The cards a card has to mind: the others of its section, which has its
   * box to itself, or all of them where the sections aren't tidy.
   */
  const besides = (leafId: string, id: string, tidy: boolean): string[] =>
    (tidy
      ? sections(leafId).find((ids) => ids.includes(id))!
      : chunkOrder(leafId)
    ).filter((other) => other !== id && hasCard(leafId, other));

  /** Arranges these cards, a section's, clear of the other sections. */
  const placeSection = (leafId: string, ids: readonly string[]) => {
    const others = boxesOf(leafId)
      .filter((box) => !box.ids.some((id) => ids.includes(id)))
      .map(({ rect }) => rect);
    const box = boxAround(arrangeCards(sizedOf(leafId, ids)));
    if (!box) return;
    const middle = { x: CENTER_SLOT.x + box.x, y: CENTER_SLOT.y + box.y };
    arrangeAt(leafId, ids, others.length ? placeBox(box, others) : middle);
  };

  /**
   * Gives a new card, already in the notes, its place: with its section's.
   * Where the sections aren't tidy it may cover none of the others' either.
   */
  const placeCard = (leafId: string, id: string, tidy: boolean) => {
    const own = besides(leafId, id, true);
    if (own.length === 0 && tidy) return placeSection(leafId, [id]);
    const yItem = itemsMapFor(leafId).get(id)!;
    const { x, y } = placeBlock(
      rectOf(yItem),
      rectsOf(leafId, own),
      rectsOf(leafId, besides(leafId, id, tidy))
    );
    putAt(leafId, id, x, y);
  };

  const putTextItem = (
    leafId: string,
    id: string,
    text: string,
    section = false
  ) => {
    const yItem = new Y.Map<unknown>();
    yItem.set('id', id);
    yItem.set('kind', 'text');
    // Until it is in the notes, which say what it goes by (see placeCard).
    yItem.set('x', 0);
    yItem.set('y', 0);
    // A link's card is as high from the start, so that it's placed for good.
    // A note is as wide as its longest line wants, from a slot to two.
    const { w, h } = soleLink(text)
      ? LINK_SIZE
      : { w: text ? fitText(text).w : SLOT, h: LINE_CARD };
    yItem.set('w', w);
    yItem.set('h', h);
    yItem.set('z', nextZ(leafId));
    yItem.set('section', section);
    yItem.set('text', new Y.Text(text));
    itemsMapFor(leafId).set(id, yItem);
  };

  const textOf = (leafId: string, id: string): Y.Text | null => {
    const text = itemsMapFor(leafId).get(id)?.get('text');
    return text instanceof Y.Text ? text : null;
  };

  /**
   * Says that a chunk of a temporal leaf was written in just now: its section
   * is fresh again. Not at every letter: once an hour says as much.
   */
  const touch = (leafId: string, id: string, now: number = Date.now()) => {
    if (typeof leaves.get(leafId)?.get('temporal') !== 'number') return;
    const yItem = itemsMapFor(leafId).get(id);
    const touched = yItem?.get('touched');
    if (yItem && !(typeof touched === 'number' && now - touched < HOUR))
      yItem.set('touched', now);
  };

  /** When a chunk was made, which its id says (see createNoteId). */
  const madeAt = (id: string, now: number): number => {
    const at = parseInt(id.split('-')[0], 36);
    return at > 1e12 && at <= now ? at : 0;
  };

  /**
   * How long each chunk of a temporal leaf has left, by its section: whole
   * `days` (the last one counts as 1), and how much of its time is `left`,
   * from 1 down to 0, when it is `gone`. A section's time starts again when
   * something is written or put in it. Null for any other leaf.
   */
  const timeLeft = (
    leafId: string,
    now: number = Date.now()
  ): Map<string, TimeLeft> | null => {
    const since = leaves.get(leafId)?.get('temporal');
    if (typeof since !== 'number') return null;
    const items = itemsMapFor(leafId);
    const all = temporalDays() * DAY;
    const times = new Map<string, TimeLeft>();
    for (const ids of sections(leafId)) {
      const fresh = Math.max(
        since,
        ...ids.map((id) => {
          const touched = items.get(id)?.get('touched');
          return Math.max(
            madeAt(id, now),
            typeof touched === 'number' && touched <= now ? touched : 0
          );
        })
      );
      const rest = fresh + all - now;
      const time = {
        days: Math.max(1, Math.ceil(rest / DAY)),
        left: Math.max(0, Math.min(1, rest / all)),
        gone: rest <= 0,
      };
      for (const id of ids) times.set(id, time);
    }
    return times;
  };

  /** Rewrite a Y.Text as the smallest edit against its current body. */
  const applyText = (text: Y.Text, next: string) => {
    const { index, removed, inserted } = diffEdit(text.toString(), next);
    if (removed > 0) text.delete(index, removed);
    if (inserted) text.insert(index, inserted);
  };

  /**
   * Adds a text chunk after `afterId` (null = at the top), in its section;
   * returns its id.
   */
  const insertTextChunk = (
    leafId: string,
    afterId: string | null,
    text = ''
  ): string => {
    const id = createNoteId();
    doc.transact(
      () =>
        withRoom(leafId, (tidy) => {
          putTextItem(leafId, id, text);
          listAfter(leafId, afterId, id);
          placeCard(leafId, id, tidy);
        }),
      TYPING_ORIGIN
    );
    return id;
  };

  /** Typing in a chunk: written as the smallest edit (see `diffEdit`). */
  const setChunkText = (leafId: string, id: string, next: string) => {
    const text = textOf(leafId, id);
    if (!text || text.toString() === next) return;
    doc.transact(() => {
      touch(leafId, id);
      if (text.length > 0) {
        applyText(text, next);
        const wide = (itemsMapFor(leafId).get(id)?.get('w') as number) > SLOT;
        if (widthFor(leafId, id, next) !== null || (wide && soleLink(next)))
          withRoom(leafId, () => widen(leafId, id, next));
        return;
      }
      // It gets a card: where it was to go can have been taken since.
      withRoom(leafId, (tidy) => {
        applyText(text, next);
        widen(leafId, id, next);
        placeCard(leafId, id, tidy);
      });
    }, TYPING_ORIGIN);
  };

  /**
   * The width a note's card should grow to for these words, so that its
   * longest line (a heading, say) is on one: null when it is wide enough, or
   * when its width is yours (`sized`, or narrower than it comes). It only
   * ever grows as you write; Fit and Tidy bring it back in.
   */
  const widthFor = (leafId: string, id: string, words: string) => {
    const yItem = itemsMapFor(leafId).get(id);
    if (!yItem || yItem.get('sized') || soleLink(words)) return null;
    const w = yItem.get('w') as number;
    const want = fitText(words).w;
    return w >= SLOT && want > w ? want : null;
  };
  const widen = (leafId: string, id: string, words: string) => {
    const yItem = itemsMapFor(leafId).get(id);
    const w = widthFor(leafId, id, words);
    if (w !== null) yItem!.set('w', w);
    // Typed out, an address was widened as words: as a link it is a link's.
    else if (
      yItem &&
      soleLink(words) &&
      !yItem.get('sized') &&
      (yItem.get('w') as number) > LINK_SIZE.w
    )
      yItem.set('w', LINK_SIZE.w);
  };

  /**
   * Typing into a text chunk, from the notes or its card: the new text,
   * split at every line that is only `---` (one paste can hold several).
   * Returns the chunk the caret ends up in after a split, else null.
   */
  const typeChunk = (
    leafId: string,
    id: string,
    next: string
  ): string | null => {
    let match = findBreak(next);
    if (!match) {
      setChunkText(leafId, id, next);
      return null;
    }
    let current = id;
    let rest = next;
    while (match) {
      const before = rest.slice(0, match.from);
      rest = rest.slice(match.to);
      current = splitChunk(leafId, current, before, rest);
      match = findBreak(rest);
    }
    return current;
  };

  /**
   * A text card growing (or shrinking) to fit its text, shoving the cards
   * under it out of the way (see growCard). Follows the typing,
   * so like typing it isn't a canvas undo step.
   */
  const setCardHeight = (leafId: string, id: string, h: number) => {
    const items = itemsMapFor(leafId);
    const yItem = items.get(id);
    if (!yItem || yItem.get('h') === h) return;
    doc.transact(
      () =>
        withRoom(leafId, (tidy) => {
          const others = besides(leafId, id, tidy).map((other) => ({
            id: other,
            rect: rectOf(items.get(other)!),
          }));
          const { moves } = growCard(rectOf(yItem), h, others);
          yItem.set('h', h);
          for (const move of moves) items.get(move.id)?.set('y', move.y);
        }),
      TYPING_ORIGIN
    );
  };

  /**
   * A card that needs more room than it has, like one that turned out to be
   * a video (see enlargeCard). Follows the typing too: not an undo step.
   */
  const setCardSize = (leafId: string, id: string, size: Size) => {
    const items = itemsMapFor(leafId);
    const yItem = items.get(id);
    if (!yItem) return;
    const card = rectOf(yItem);
    if (card.w === size.w && card.h === size.h) return;
    doc.transact(
      () =>
        withRoom(leafId, (tidy) => {
          const others = rectsOf(leafId, besides(leafId, id, tidy));
          const rect = enlargeCard(card, size, others);
          for (const key of ['x', 'y', 'w', 'h'] as const)
            yItem.set(key, rect[key]);
        }),
      TYPING_ORIGIN
    );
  };

  /**
   * Splits a chunk where `---` was typed: it keeps `before`, and a new chunk
   * right after it, starting a section, gets `after`. With nothing before
   * the break the chunk itself starts the section instead, rather than leave
   * a blank one behind. Returns the id of the one that starts it.
   */
  const splitChunk = (
    leafId: string,
    id: string,
    before: string,
    after: string
  ): string => {
    const still =
      before.trim() === '' && (after === '' || chunkOrder(leafId)[0] !== id);
    const newId = still ? id : createNoteId();
    doc.transact(() => {
      const tidy = isTidy(boxesOf(leafId).map(({ rect }) => rect));
      const text = textOf(leafId, id);
      const blank = !hasCard(leafId, id);
      // Blank until now, what is before the break gets its card first.
      if (blank && !still) setChunkText(leafId, id, before);
      if (text) applyText(text, still ? after : before);
      if (still) itemsMapFor(leafId).get(id)?.set('section', true);
      else {
        putTextItem(leafId, newId, after, true);
        listAfter(leafId, id, newId);
      }
      // What follows the break goes along, to a box of its own.
      const own = sections(leafId).find((ids) => ids.includes(newId))!;
      if (tidy && own[0] === newId)
        placeSection(
          leafId,
          own.filter((each) => each === newId || hasCard(leafId, each))
        );
      else if (blank || !still) placeCard(leafId, newId, false);
    }, TYPING_ORIGIN);
    return newId;
  };

  /**
   * Backspace at the start of a text chunk: its text joins the end of the
   * text chunk above (on a new line) and its card goes. Returns that chunk
   * and the caret position where the joined text starts, and what takes it
   * back (see unmerge); or null when the chunk above is an image or there is
   * none.
   */
  const mergeChunkUp = (
    leafId: string,
    id: string
  ): { id: string; caret: number; joined: Joined } | null => {
    const order = noteOrder(leafId);
    const prevId = order[order.indexOf(id) - 1];
    const prev = prevId ? textOf(leafId, prevId) : null;
    const text = textOf(leafId, id);
    if (!prevId || !prev || !text) return null;
    const was = prev.toString();
    const body = text.toString();
    const line = was && body ? '\n' : '';
    const all = chunkOrder(leafId);
    const card = {
      ...getItem(leafId, id)!,
      section: sectionStarts(leafId).has(id),
    };
    const after = all[all.indexOf(id) - 1];
    doc.transact(
      () =>
        withRoom(leafId, (tidy) => {
          if (body) prev.insert(was.length, line + body);
          touch(leafId, prevId);
          itemsMapFor(leafId).delete(id);
          unlist(leafId, id);
          if (body && !was) placeCard(leafId, prevId, tidy);
        }),
      TYPING_ORIGIN
    );
    return {
      id: prevId,
      caret: was.length + line.length,
      joined: { from: prevId, was, card, after, now: was + line + body },
    };
  };

  /**
   * Takes back a join: two notes again, the second with its card, break and
   * title. Says whether it could: not once the text has changed.
   */
  const unmerge = (leafId: string, joined: Joined): boolean => {
    const { from, was, card, after, now } = joined;
    const text = textOf(leafId, from);
    if (
      text?.toString() !== now ||
      itemsMapFor(leafId).has(card.id) ||
      !chunkOrder(leafId).includes(after)
    )
      return false;
    doc.transact(
      () =>
        withRoom(leafId, () => {
          applyText(text, was);
          putItem(leafId, card);
          listAfter(leafId, after, card.id);
        }),
      TYPING_ORIGIN
    );
    return true;
  };

  /**
   * Takes back a break typed in a note, which then reads as it did before.
   * Says whether it could: not once either note, or the title, has changed.
   */
  const unbreak = (leafId: string, broken: Broken): boolean => {
    const { from, to, was, before, after } = broken;
    const order = noteOrder(leafId);
    if (
      from === to ||
      order[order.indexOf(to) - 1] !== from ||
      textOf(leafId, from)?.toString() !== before ||
      textOf(leafId, to)?.toString() !== after ||
      itemsMapFor(leafId).get(to)?.get('title') !== undefined
    )
      return false;
    doc.transact(() => {
      mergeChunkUp(leafId, to);
      setChunkText(leafId, from, was);
    }, TYPING_ORIGIN);
    return true;
  };

  /** Takes away a text chunk with nothing in it. Not an undo step. */
  const dropBlankChunk = (leafId: string, id: string) => {
    if (textOf(leafId, id)?.length !== 0) return;
    doc.transact(() => removeChunk(leafId, id), TYPING_ORIGIN);
  };

  /**
   * Moves each leaf's old single notepad into a first text chunk, once. The
   * chunk's id is derived from the leaf, so two devices migrating at the same
   * time write the same card instead of two.
   */
  const migrateNotepads = () => {
    for (const leafId of leaves.keys()) {
      const notepad = notepadFor(leafId);
      if (notepad.length === 0) continue;
      const id = `notepad-${leafId}`;
      doc.transact(() => {
        const made = !itemsMapFor(leafId).has(id);
        if (made) putTextItem(leafId, id, notepad.toString());
        listAfter(leafId, null, id);
        if (made) placeCard(leafId, id, false);
        notepad.delete(0, notepad.length);
      });
    }
  };

  /**
   * Deletes a leaf for good: its cards, its notes order and any old notepad.
   * Refuses the last leaf. Returns the blob hashes its images referenced, for the
   * caller to drop the ones nothing else uses (see delete-item). Not
   * undoable — the UI confirms.
   */
  const deleteLeaf = (leafId: string): string[] => {
    if (leaves.size <= 1 || !leaves.has(leafId)) return [];
    const hashes = new Set<string>();
    for (const yItem of itemsMapFor(leafId).values())
      for (const key of ['displayHash', 'originalHash']) {
        const hash = yItem.get(key);
        if (typeof hash === 'string') hashes.add(hash);
      }
    doc.transact(() => {
      leaves.delete(leafId);
      // Root types can't be removed, only emptied.
      const notepad = notepadFor(leafId);
      notepad.delete(0, notepad.length);
      const list = chunkListFor(leafId);
      list.delete(0, list.length);
    });
    return [...hashes];
  };

  const getItem = (canvasId: string, itemId: string): CanvasItem | undefined =>
    (itemsMapFor(canvasId).get(itemId)?.toJSON() as CanvasItem) ?? undefined;

  /**
   * Adds an image card. `afterId` places its chunk in the notes: after that
   * chunk (null = at the top); omitted = at the end, as for a canvas paste.
   */
  const addItem = (
    canvasId: string,
    item: ImageItem,
    afterId?: string | null
  ) =>
    transactUI(() => {
      const yItem = new Y.Map<unknown>();
      for (const [key, value] of Object.entries(item)) yItem.set(key, value);
      itemsMapFor(canvasId).set(item.id, yItem);
      if (afterId !== undefined) listAfter(canvasId, afterId, item.id);
      else {
        materialize(canvasId);
        chunkListFor(canvasId).push([item.id]);
      }
    });

  /**
   * Photos pasted together, as one undo step. A section has one gallery: they
   * join the one in the section of the note they were pasted in (`afterId`;
   * null = the top, omitted = the last one). Without one they start it, under
   * that note, or above it when it is still blank, so you go on writing
   * below. Their cards land among the section's. Returns their ids, in order.
   */
  const addPhotos = (
    leafId: string,
    afterId: string | null | undefined,
    images: readonly IngestedImage[]
  ): string[] => {
    if (images.length === 0) return [];
    const items = itemsMapFor(leafId);
    const order = chunkOrder(leafId);
    const starts = sectionStarts(leafId);
    // The note can be gone by the time its photos are ready.
    const note =
      afterId === null || (afterId && items.has(afterId))
        ? afterId
        : (noteOrder(leafId).at(-1) ?? null);
    const at = note === null ? -1 : order.indexOf(note);

    const shown = (i: number) =>
      !textOf(leafId, order[i]) && !items.get(order[i])!.get('hidden');
    const here = Math.max(at, 0);
    let from = here;
    while (from > 0 && !starts.has(order[from])) from -= 1;
    let to = here;
    while (to + 1 < order.length && !starts.has(order[to + 1])) to += 1;
    let gallery = here;
    while (gallery >= from && !(order[gallery] && shown(gallery))) gallery -= 1;
    if (gallery < from) {
      gallery = here;
      while (gallery <= to && !(order[gallery] && shown(gallery))) gallery += 1;
    }
    const joins = gallery >= from && gallery <= to && order.length > 0;
    while (joins && gallery < to && !textOf(leafId, order[gallery + 1]))
      gallery += 1;

    const blank = !joins && note !== null && textOf(leafId, note)?.length === 0;
    const last = joins ? gallery : blank ? at - 1 : at;
    const ids = images.map(() => createNoteId());
    transactUI(() => {
      withRoom(leafId, (tidy) => {
        // Blank lines at the end of the note they follow would be a gap
        // between it and them.
        const above = !blank && note ? textOf(leafId, note) : null;
        const written = above?.toString() ?? '';
        const kept = written.replace(/(\n[ \t]*)+$/, '');
        if (above && kept !== written && kept !== '') applyText(above, kept);
        images.forEach((image, i) => {
          const item: ImageItem = {
            ...image,
            x: 0,
            y: 0,
            w: SLOT,
            h: Math.max(
              1,
              Math.round((SLOT * image.displayH) / image.displayW)
            ),
            id: ids[i],
            z: nextZ(leafId),
            section: i === 0 && blank && starts.has(note),
          };
          addItem(leafId, item, i > 0 ? ids[i - 1] : (order[last] ?? null));
          if (i === 0 && blank) items.get(note)!.set('section', false);
          placeCard(leafId, ids[i], tidy);
        });
      });
    });
    return ids;
  };

  /**
   * Links pasted on a line of their own, at `caret` in the note `id` (null =
   * the top) or after a photo or another link: each a chunk of its own, to be
   * a preview, in the same section. What followed the caret follows them. One
   * undo step. Returns the last one's id, and the id of what follows if that
   * was split off.
   */
  const addLinks = (
    leafId: string,
    id: string | null,
    caret: number,
    links: readonly string[]
  ): AddedLinks => {
    const text = id === null ? null : textOf(leafId, id);
    const body = text?.toString() ?? '';
    const split = text !== null && soleLink(body) === null;
    const before = split ? body.slice(0, caret).trimEnd() : '';
    const after = split ? body.slice(caret).replace(/^[ \t]*\n/, '') : '';
    // Nothing before them: the note itself becomes the first.
    const here = split && before === '' ? id : null;
    const ids = links.map((_, i) => (i === 0 && here) || createNoteId());
    const restId = after.trim() === '' ? null : createNoteId();
    transactUI(() =>
      withRoom(leafId, (tidy) => {
        if (text && split) applyText(text, here ? links[0] : before);
        if (here) {
          // Not as large as the text was that it had.
          const yItem = itemsMapFor(leafId).get(here)!;
          const { w, h } = LINK_SIZE;
          if (!yItem.get('sized')) yItem.set('w', w);
          if (body === '') {
            yItem.set('h', h);
            placeCard(leafId, here, tidy);
          }
        }
        let prev = id;
        const add = (next: string, words: string) => {
          if (next !== here) {
            putTextItem(leafId, next, words);
            listAfter(leafId, prev, next);
            placeCard(leafId, next, tidy);
          }
          prev = next;
        };
        links.forEach((link, i) => add(ids[i], link));
        if (restId) add(restId, after);
      })
    );
    return { last: ids[ids.length - 1], rest: restId };
  };

  /** Puts a photo back in the notes, where it was. Undoable. */
  const showInNotes = (leafId: string, id: string) =>
    transactUI(() => itemsMapFor(leafId).get(id)?.delete('hidden'));

  const updateItem = (
    canvasId: string,
    itemId: string,
    patch: Partial<CanvasItem>
  ) =>
    transactUI(() => {
      const yItem = itemsMapFor(canvasId).get(itemId);
      if (!yItem) return;
      for (const [key, value] of Object.entries(patch))
        if (value !== undefined) yItem.set(key, value);
    });

  /**
   * Puts a card you dragged or resized where you let go; any it would cover
   * there make way. One undo step.
   */
  const moveCard = (leafId: string, id: string, rect: Rect) =>
    transactUI(() =>
      withRoom(
        leafId,
        (tidy) => {
          const yItem = itemsMapFor(leafId).get(id);
          if (!yItem) return;
          const was = rectOf(yItem);
          for (const key of ['x', 'y', 'w', 'h'] as const)
            if (yItem.get(key) !== rect[key]) yItem.set(key, rect[key]);
          if (!yItem.get('placed')) yItem.set('placed', true);
          if (was.w !== rect.w && !yItem.get('sized')) yItem.set('sized', true);
          const others = besides(leafId, id, tidy);
          // Resized, it pushes outwards; dropped, they go the shortest way.
          const resized = was.w !== rect.w || was.h !== rect.h;
          const [, ...next] = makeRoom(
            [rect, ...rectsOf(leafId, others)],
            0,
            resized ? was : null,
            CARD_GAP
          );
          others.forEach((other, i) =>
            putAt(leafId, other, next[i].x, next[i].y)
          );
        },
        true
      )
    );

  /** A note's card that is wider or narrower than it comes. */
  const isSized = (leafId: string, id: string): boolean => {
    const yItem = itemsMapFor(leafId).get(id);
    const text = textOf(leafId, id);
    if (!yItem || !text) return false;
    const w = yItem.get('w') as number;
    if (yItem.get('sized') === true || w < SLOT) return true;
    // Other notes are widened by themselves; a link only by the text it was.
    return soleLink(text.toString()) !== null && w !== LINK_SIZE.w;
  };
  const hasSized = (leafId: string): boolean =>
    [...itemsMapFor(leafId).keys()].some((id) => isSized(leafId, id));

  /** Gives a note's card the size that suits its words. One undo step. */
  const fitCard = (leafId: string, id: string) =>
    transactUI(() => {
      const yItem = itemsMapFor(leafId).get(id);
      const text = textOf(leafId, id);
      if (!yItem || !text) return;
      const rect = rectOf(yItem);
      const size = fitText(text.toString());
      if (size.w !== rect.w) moveCard(leafId, id, { ...rect, ...size });
      if (yItem.has('sized')) yItem.delete('sized');
    });

  /** Moves the section chunk `id` is in, all its cards. One undo step. */
  const moveSection = (leafId: string, id: string, dx: number, dy: number) =>
    transactUI(() => {
      const own = sections(leafId).find((ids) => ids.includes(id));
      if (own) withRoom(leafId, () => shift(leafId, own, dx, dy), true, true);
    });

  /**
   * Arranges every section, and all of them in even columns, in the order of
   * the notes, across as much `room` as the window has. One you put a card in somewhere yourself only moves as a
   * whole, unless it is to do `everything`: that also gives the notes you
   * made wider or narrower the size that suits them. One undo step.
   */
  const tidy = (leafId: string, everything = false, room?: number) =>
    transactUI(() => {
      const items = itemsMapFor(leafId);
      if (everything)
        for (const [id, item] of items) {
          if (isSized(leafId, id)) {
            const size = fitText(textOf(leafId, id)!.toString());
            item.set('w', size.w);
            item.set('h', size.h);
            item.delete('sized');
          }
          if (item.has('placed')) item.delete('placed');
        }
      const places = arrangeSections(
        boxesOf(leafId).map(({ ids }) => ({
          cards: sizedOf(leafId, ids),
          keep: ids.some((id) => items.get(id)?.get('placed') === true),
        })),
        room
      );
      for (const [id, { x, y }] of places) putAt(leafId, id, x, y);
    });

  /**
   * The chunks the notes show in the section `id` is in, in order; the last
   * section's without one.
   */
  const sectionOf = (leafId: string, id: string | null): string[] => {
    const rows = noteRows(leafId);
    const found = rows.findIndex(({ ids }) => id !== null && ids.includes(id));
    let from = found < 0 ? rows.length - 1 : found;
    let to = from + 1;
    while (from > 0 && !rows[from].starts) from -= 1;
    while (to < rows.length && !rows[to].starts) to += 1;
    return rows.slice(Math.max(from, 0), to).flatMap(({ ids }) => ids);
  };

  /** Where in the notes' order the section `id` is in begins and ends. */
  const sectionSpan = (leafId: string, id: string) => {
    const order = chunkOrder(leafId);
    const starts = sectionStarts(leafId);
    let from = order.indexOf(id);
    let to = from;
    while (from > 0 && !starts.has(order[from])) from -= 1;
    while (to + 1 < order.length && !starts.has(order[to + 1])) to += 1;
    return { order, from, to };
  };

  const isLastSection = (leafId: string, id: string): boolean => {
    const { order, to } = sectionSpan(leafId, id);
    return to >= order.length - 1;
  };

  /**
   * Moves the section `id` is in to the end of the notes, whole, with the
   * photos of it the notes don't show. Its cards stay where they are. One
   * undo step.
   */
  const sectionToEnd = (leafId: string, id: string) =>
    transactUI(() => {
      const { order, from, to } = sectionSpan(leafId, id);
      if (from < 0 || to >= order.length - 1) return;
      const items = itemsMapFor(leafId);
      const moved = order.slice(from, to + 1);
      // Said outright: what each follows is about to change.
      items.get(order[to + 1])!.set('section', true);
      items.get(moved[0])!.set('section', true);
      materialize(leafId);
      for (const one of moved) unlist(leafId, one);
      chunkListFor(leafId).push(moved);
    });

  /**
   * Puts these chunks and their cards in the archive as one thing, and with
   * all that the notes show of a section also the photos they don't (see
   * `hidden`). One undo step. Returns the id to find them by, or null when
   * there was nothing in them to keep.
   */
  const archiveCards = (
    leafId: string,
    ids: readonly string[],
    now: number = Date.now(),
    as: string = createNoteId(now)
  ): string | null => {
    const items = itemsMapFor(leafId);
    const starts = sectionStarts(leafId);
    const order = chunkOrder(leafId);
    const all = sections(leafId);
    const gone = all.flatMap((section) => {
      const shown = section.filter((id) => !items.get(id)!.get('hidden'));
      return shown.length > 0 && shown.every((id) => ids.includes(id))
        ? section
        : section.filter((id) => ids.includes(id));
    });
    if (gone.length === 0) return null;
    const kept = gone
      .map((id) => ({ ...getItem(leafId, id)!, section: starts.has(id) }))
      .filter((item) => !(isTextItem(item) && item.text.trim() === ''));
    // What started it can be a blank note that isn't kept.
    if (kept[0]) kept[0].section = starts.has(gone[0]);
    const stays = (id: string) => !gone.includes(id);
    const id = as;
    transactUI(() => {
      if (kept.length > 0)
        archive.set(id, {
          id,
          at: now,
          leafId,
          icon: leafFor(leafId).get('icon') as string,
          items: kept,
          after:
            order.slice(0, order.indexOf(gone[0])).filter(stays).at(-1) ?? null,
          before: order.slice(order.indexOf(gone.at(-1)!)).find(stays) ?? null,
          whole: all.every(
            (section) => section.every(stays) || !section.some(stays)
          ),
        });
      withRoom(leafId, () => gone.forEach((each) => removeChunk(leafId, each)));
    });
    return kept.length > 0 ? id : null;
  };

  const putItem = (leafId: string, item: CanvasItem) => {
    const yItem = new Y.Map<unknown>();
    for (const [key, value] of Object.entries(item))
      yItem.set(key, key === 'text' ? new Y.Text(value as string) : value);
    itemsMapFor(leafId).set(item.id, yItem);
  };

  /**
   * Takes cards out of the archive, to where they were as far as that is still
   * there; else to the end of their leaf, or of `fallbackId` when that leaf is
   * gone or archived itself. Returns the leaf they are in, or null.
   */
  const restoreCards = (id: string, fallbackId: string): string | null => {
    const entry = archive.get(id);
    if (!entry) return null;
    const home = leaves.get(entry.leafId);
    const own = home !== undefined && !home.get('archived');
    const leafId = own ? entry.leafId : fallbackId;
    if (!leaves.has(leafId)) return null;
    const items = itemsMapFor(leafId);
    const order = chunkOrder(leafId);
    const { whole, after, before } = entry;
    // Also here if another device took it out at the same moment.
    const back = entry.items
      .filter((item) => !items.has(item.id))
      .map((item) => ({ ...item }));
    const at = (chunk: string | null) =>
      own && chunk !== null ? order.indexOf(chunk) : -1;
    // It began a section that went on without it, and begins it again.
    const leads =
      !whole && back[0]?.section === true && before !== null && at(before) >= 0;
    let index = order.length;
    if (leads) index = at(before);
    else if (at(after) >= 0) index = at(after) + 1;
    else if (own && after === null) index = 0;
    else if (at(before) >= 0) index = at(before);
    doc.transact(() => {
      withRoom(leafId, (tidy) => {
        back.forEach((item, i) => {
          if (i === 0) item.section = index > 0 && (whole || leads);
          putItem(leafId, item);
          // Back in a temporal leaf, it has all its time again.
          items.get(item.id)?.delete('touched');
          touch(leafId, item.id);
          listAfter(
            leafId,
            i > 0 ? back[i - 1].id : (order[index - 1] ?? null),
            item.id
          );
        });
        const next = order[index];
        if (next && back.length > 0) {
          if (leads) items.get(next)!.set('section', false);
          if (whole) items.get(next)!.set('section', true);
        }
        const ids = back.map((item) => item.id);
        if (whole && tidy) settleSections(leafId, ids);
        else
          for (const each of ids) {
            const [rect] = rectsOf(leafId, [each]);
            const others = rectsOf(leafId, besides(leafId, each, tidy));
            if (others.some((other) => overlaps(rect, other)))
              placeCard(leafId, each, tidy);
          }
      });
      archive.delete(id);
    });
    return leafId;
  };

  /** Moves the sections of these chunks, each as it is, clear of the rest. */
  const settleSections = (leafId: string, ids: readonly string[]) => {
    for (const section of sections(leafId)) {
      if (!section.some((id) => ids.includes(id))) continue;
      const boxes = boxesOf(leafId);
      const own = boxes.find((box) => section.includes(box.ids[0]));
      if (!own) continue;
      const others = boxes.filter((box) => box !== own).map(({ rect }) => rect);
      if (!others.some((rect) => overlaps(own.rect, rect))) continue;
      const to = placeBox(own.rect, others);
      shift(leafId, own.ids, to.x - own.rect.x, to.y - own.rect.y);
    }
  };

  /**
   * Puts in the archive every section of a temporal leaf whose time is up,
   * each as one thing to put back. Under a name its first chunk gives it: two
   * devices that do so at once put away one thing, not two. A section with
   * nothing written in it is left: it has nothing to lose. Returns how many.
   *
   * Not an undo step: the leaf that is open can be another, whose undo would
   * take it out of the archive and put it back nowhere.
   */
  const clearOld = (now: number = Date.now()): number => {
    let cleared = 0;
    for (const { id: leafId, temporal } of listLeaves()) {
      if (!temporal) continue;
      const times = timeLeft(leafId, now)!;
      for (const ids of sections(leafId)) {
        if (!times.get(ids[0])?.gone) continue;
        const blank = ids.every((id) => textOf(leafId, id)?.length === 0);
        if (blank) continue;
        // The origin is that of the outermost transaction: none.
        doc.transact(() => {
          if (archiveCards(leafId, ids, now, `old-${ids[0]}`)) cleared += 1;
        });
      }
    }
    return cleared;
  };

  /** Takes a leaf out of the rail, as it is. Refuses the last one there. */
  const archiveLeaf = (leafId: string, now: number = Date.now()): boolean => {
    if (listLeaves().length <= 1 || !leaves.has(leafId)) return false;
    doc.transact(() => {
      // Put back, it is one of the others: what is pinned is what you use.
      leafFor(leafId).delete('pinned');
      leafFor(leafId).set('archived', now);
    });
    return true;
  };

  /**
   * Puts a leaf back where it was in the rail. A temporal one has all its days
   * again: they went on in the archive, and it would be emptied at once.
   */
  const restoreLeaf = (leafId: string, now: number = Date.now()) =>
    doc.transact(() => {
      const leaf = leaves.get(leafId);
      if (!leaf?.get('archived')) return;
      leaf.delete('archived');
      if (typeof leaf.get('temporal') === 'number') leaf.set('temporal', now);
    });

  /** All that is in the archive, the latest first. */
  const listArchive = (): (
    | { kind: 'leaf'; leaf: ArchivedLeaf }
    | { kind: 'cards'; cards: ArchivedCards }
  )[] => {
    const all = [
      ...Array.from(archive.values(), (cards) => ({
        kind: 'cards' as const,
        cards,
        at: cards.at,
      })),
      ...[...leaves.entries()].flatMap(([id, leaf]) => {
        const at = leaf.get('archived') as number | undefined;
        if (!at) return [];
        const items = chunkOrder(id).map((each) => getItem(id, each)!);
        const icon = leaf.get('icon') as string;
        return [{ kind: 'leaf' as const, leaf: { id, at, icon, items }, at }];
      }),
    ];
    return all.sort((a, b) => b.at - a.at);
  };

  /**
   * Deletes something in the archive for good, cards or a leaf. Returns the
   * blob hashes it referenced (see delete-item).
   */
  const deleteArchived = (id: string): string[] => {
    const cards = archive.get(id);
    if (!cards) return leaves.get(id)?.get('archived') ? deleteLeaf(id) : [];
    doc.transact(() => archive.delete(id));
    return cards.items.flatMap((item) =>
      isTextItem(item) ? [] : [item.displayHash, item.originalHash]
    );
  };

  /**
   * The text of the notes, or of only these, as one, with a `---` line at
   * each break.
   */
  const notesText = (leafId: string, only?: readonly string[]): string => {
    let all = '';
    let broken = false;
    for (const { ids, starts } of noteRows(leafId)) {
      broken ||= starts;
      if (only && !only.includes(ids[0])) continue;
      const text = textOf(leafId, ids[0])?.toString();
      if (!text?.trim()) continue;
      if (all) all += broken ? '\n---\n' : '\n';
      all += text;
      broken = false;
    }
    return all;
  };

  /** The text of every leaf, each under the name of its icon. */
  const exportMarkdown = (): string =>
    listLeaves()
      .map(({ id, icon }) => {
        const label = iconLabel(icon);
        const name = label.charAt(0).toUpperCase() + label.slice(1);
        return `# ${name}\n\n${notesText(id)}`.trimEnd();
      })
      .join('\n\n')
      .concat('\n');

  /** Stacking value for a newly added item: above everything present. */
  const nextZ = (canvasId: string): number => {
    let max = 0;
    for (const yItem of itemsMapFor(canvasId).values())
      max = Math.max(max, (yItem.get('z') as number) ?? 0);
    return max + 1;
  };

  /** The photos and files of every leaf and of the archive. */
  const allImages = (): ImageBlobs[] => {
    const all: ImageBlobs[] = [];
    for (const leaf of leaves.values())
      for (const yItem of (leaf.get('items') as Y.Map<YItem>).values())
        if (typeof yItem.get('displayHash') === 'string')
          all.push({
            displayHash: yItem.get('displayHash') as string,
            originalHash: yItem.get('originalHash') as string,
            originalSize: yItem.get('originalSize') as number,
            name: yItem.get('name') as string | undefined,
          });
    for (const { items } of archive.values())
      for (const item of items) if (!isTextItem(item)) all.push(item);
    return all;
  };

  /**
   * How many of them reference a blob hash. Blob bytes may only be deleted
   * when this drops to zero.
   */
  const referencesToHash = (hash: string): number =>
    allImages().filter(
      (item) => item.displayHash === hash || item.originalHash === hash
    ).length;

  /**
   * Their blobs: the ones `shown` (display copies of photos), those `behind`
   * them (the originals, and attached files that aren't too large for every
   * device), and the `rest`.
   */
  const blobsInUse = () => {
    const shown = new Set<string>();
    const behind = new Set<string>();
    const rest = new Set<string>();
    for (const item of allImages()) {
      const file = item.name !== undefined;
      if (!file) shown.add(item.displayHash);
      const large = file && item.originalSize > KEPT_FILE_BYTES;
      (large ? rest : behind).add(item.originalHash);
    }
    return { shown: [...shown], behind: [...behind], rest: [...rest] };
  };

  /** How many of them have one of these blobs. */
  const countUsing = (hashes: ReadonlySet<string>): number =>
    allImages().filter(
      (item) => hashes.has(item.displayHash) || hashes.has(item.originalHash)
    ).length;

  /**
   * Undo/redo scoped to one leaf's cards, their notes order and the archive
   * (so undoing that puts a chunk back where it was); see leaf-undo.ts. Call
   * stopCapturing() at each gesture start so quick successive ops stay
   * separate undo steps (default captureTimeout merges within 500ms).
   *
   * Typing is no step of it, so a step that made a card (a link pasted, one
   * taken out of the archive by undo) is dropped once that card is written
   * in: taking the card back would take the writing along. So is one that
   * archived something once that has left the archive, put back or deleted.
   */
  const createUndoManager = (canvasId: string): Y.UndoManager => {
    const items = itemsMapFor(canvasId);
    const list = chunkListFor(canvasId);
    const undoManager: Y.UndoManager = new Y.UndoManager(
      [items, list, archive],
      {
        trackedOrigins: new Set([UI_ORIGIN]),
        // The archive is every leaf's: another's cards going there are no
        // step of this one, which could not put them back.
        captureTransaction: (tr) =>
          tr.origin === undoManager ||
          tr.changedParentTypes.has(items as never) ||
          tr.changedParentTypes.has(list as never),
      }
    );
    const forget = (tr: Y.Transaction) => {
      if (tr.origin === UI_ORIGIN || tr.origin === undoManager) return;
      const written = [...tr.changed.keys()].map((type) =>
        type instanceof Y.Text ? type._item?.id : undefined
      );
      const taken = [...(tr.changed.get(archive as never) ?? [])].map((id) =>
        id !== null && !archive.has(id) ? archive._map.get(id)?.id : undefined
      );
      for (const made of [...written, ...taken]) {
        if (!made) continue;
        // With it go the steps before it, which can't be taken back alone.
        for (const stack of [undoManager.undoStack, undoManager.redoStack])
          stack.splice(
            0,
            1 + stack.findLastIndex((s) => Y.isDeleted(s.insertions, made))
          );
      }
    };
    doc.on('afterTransaction', forget);
    const destroy = undoManager.destroy.bind(undoManager);
    undoManager.destroy = () => {
      doc.off('afterTransaction', forget);
      destroy();
    };
    return undoManager;
  };

  return {
    doc,
    leaves,
    archive,
    transactUI,
    ensureDefaultLeaf,
    dropBlankSeed,
    listLeaves,
    createLeaf,
    moveLeaf,
    pinLeaf,
    setLeafTemporal,
    temporalDays,
    setTemporalDays,
    prefs,
    timeLeft,
    clearOld,
    setLeafIcon,
    countCards,
    hasSized,
    fitCard,
    deleteLeaf,
    notepadFor,
    chunkListFor,
    chunkOrder,
    noteOrder,
    noteRows,
    addBreak,
    removeBreak,
    insertTextChunk,
    setChunkText,
    typeChunk,
    setCardHeight,
    setCardSize,
    splitChunk,
    mergeChunkUp,
    unmerge,
    unbreak,
    dropBlankChunk,
    migrateNotepads,
    itemsMapFor,
    getItem,
    addItem,
    addPhotos,
    addLinks,
    showInNotes,
    updateItem,
    moveCard,
    moveSection,
    tidy,
    sections,
    sectionTitles,
    setSectionTitle,
    sectionOf,
    isLastSection,
    sectionToEnd,
    archiveCards,
    restoreCards,
    archiveLeaf,
    restoreLeaf,
    listArchive,
    deleteArchived,
    notesText,
    exportMarkdown,
    nextZ,
    referencesToHash,
    blobsInUse,
    countUsing,
    createUndoManager,
  };
}

export type NotesStore = ReturnType<typeof createNotesStore>;
