import * as Y from 'yjs';

import { CENTER_SLOT, GRID, LINE_CARD, overlaps } from './canvas-math';
import { boxAround, isTidy } from './section-boxes';
import { createNotesStore } from './store';

import type { ImageItem, IngestedImage, TextItem } from './types';

const DEFAULT_LEAF_ID = 'first-leaf';

const makeItem = (overrides: Partial<ImageItem> = {}): ImageItem => ({
  id: 'item-1',
  x: 0,
  y: 0,
  w: 64,
  h: 64,
  z: 1,
  displayHash: 'display-hash',
  displayMime: 'image/webp',
  displayW: 64,
  displayH: 64,
  originalHash: 'original-hash',
  originalMime: 'image/png',
  originalSize: 1234,
  ...overrides,
});

/** Just the blob-derived fields, as the ingest pipeline hands them over. */
const ingested = (): IngestedImage => {
  const { displayHash, displayMime, displayW, displayH } = makeItem();
  const { originalHash, originalMime, originalSize } = makeItem();
  return {
    displayHash,
    displayMime,
    displayW,
    displayH,
    originalHash,
    originalMime,
    originalSize,
  };
};

describe('createNotesStore', () => {
  it('seeds the first leaf idempotently', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    expect(store.listLeaves()).toHaveLength(1);
    expect(store.listLeaves()[0].id).toBe(DEFAULT_LEAF_ID);
  });

  describe('two devices before their first sync', () => {
    const device = (note?: string) => {
      const doc = new Y.Doc();
      const store = createNotesStore(doc);
      const leaf = store.ensureDefaultLeaf()!;
      if (note) store.insertTextChunk(leaf, null, note);
      return { doc, store, leaf };
    };
    const sync = (a: Y.Doc, b: Y.Doc) => {
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    };

    it('keep the notes written on both', () => {
      const phone = device('phone note');
      const web = device('web note');
      sync(phone.doc, web.doc);
      for (const { store } of [phone, web]) {
        store.dropBlankSeed(phone.leaf);
        store.dropBlankSeed(web.leaf);
        const notes = store
          .listLeaves()
          .flatMap(({ id }) => [...store.itemsMapFor(id).values()])
          .map((item) => String(item.get('text')));
        expect(notes.sort()).toEqual(['phone note', 'web note']);
      }
    });

    it('drop the leaf nothing was written in', () => {
      const server = device('kept');
      const fresh = device();
      sync(server.doc, fresh.doc);
      fresh.store.dropBlankSeed(fresh.leaf);
      expect(fresh.store.listLeaves().map(({ id }) => id)).toEqual([
        server.leaf,
      ]);
    });

    it('keep a blank leaf when it is the only one', () => {
      const only = device();
      only.store.dropBlankSeed(only.leaf);
      expect(only.store.listLeaves()).toHaveLength(1);
    });
  });

  it('adds new leaves at the end of the rail', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    // Created "earlier" than the seeded leaf, yet still listed after it.
    const a = store.createLeaf('heart', 1000);
    const b = store.createLeaf('cart', 2000);
    const listed = store.listLeaves().map((leaf) => leaf.id);
    expect(listed).toEqual([DEFAULT_LEAF_ID, a, b]);
    expect(store.listLeaves()[1].icon).toBe('heart');
  });

  it('lists leaves that were never moved in creation order', () => {
    const doc = new Y.Doc();
    const store = createNotesStore(doc);
    // Leaves from before reordering existed have no `order` field.
    for (const [id, createdAt] of [
      ['late', 2000],
      ['early', 1000],
    ] as const) {
      const leaf = new Y.Map<unknown>();
      leaf.set('icon', 'book');
      leaf.set('createdAt', createdAt);
      leaf.set('items', new Y.Map());
      store.leaves.set(id, leaf);
    }
    expect(store.listLeaves().map((leaf) => leaf.id)).toEqual([
      'early',
      'late',
    ]);
  });

  it('gives a leaf another icon, and counts what is in it', () => {
    const store = createNotesStore(new Y.Doc());
    const leaf = store.createLeaf('cart');
    store.setLeafIcon(leaf, 'plane');
    expect(store.listLeaves()[0].icon).toBe('plane');
    store.insertTextChunk(leaf, null, 'a');
    store.insertTextChunk(leaf, null, ' ');
    store.addPhotos(leaf, undefined, [
      ingested(),
      { ...ingested(), name: 'a.pdf' },
    ]);
    expect(store.countCards(leaf)).toEqual({ notes: 1, photos: 1, files: 1 });
  });

  it('exports every leaf as Markdown', () => {
    const store = createNotesStore(new Y.Doc());
    const a = store.createLeaf('cart');
    store.createLeaf('home');
    const first = store.insertTextChunk(a, null, '- [x] milk');
    store.typeChunk(a, first, '- [x] milk\n---\neggs');
    expect(store.exportMarkdown()).toBe(
      '# Cart\n\n- [x] milk\n---\neggs\n\n# Home\n'
    );
  });

  it('moves a leaf to any position', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const a = store.createLeaf('heart');
    const b = store.createLeaf('cart');
    const ids = () => store.listLeaves().map((leaf) => leaf.id);
    store.moveLeaf(b, 0);
    expect(ids()).toEqual([b, DEFAULT_LEAF_ID, a]);
    store.moveLeaf(b, 1);
    expect(ids()).toEqual([DEFAULT_LEAF_ID, b, a]);
    store.moveLeaf(DEFAULT_LEAF_ID, 2);
    expect(ids()).toEqual([b, a, DEFAULT_LEAF_ID]);
  });

  it('keeps pinned leaves first, and each kind among its own', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const a = store.createLeaf('heart');
    const b = store.createLeaf('cart');
    const c = store.createLeaf('star');
    const ids = () => store.listLeaves().map((leaf) => leaf.id);
    store.pinLeaf(c, true);
    store.pinLeaf(a, true);
    expect(ids()).toEqual([c, a, DEFAULT_LEAF_ID, b]);
    expect(store.listLeaves().map((leaf) => leaf.pinned)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    // Among the pinned ones, and no further.
    store.moveLeaf(a, 0);
    expect(ids()).toEqual([a, c, DEFAULT_LEAF_ID, b]);
    store.moveLeaf(a, 3);
    expect(ids()).toEqual([c, a, DEFAULT_LEAF_ID, b]);
    // And the others under them.
    store.moveLeaf(b, 0);
    expect(ids()).toEqual([c, a, b, DEFAULT_LEAF_ID]);
    store.moveLeaf(b, 3);
    expect(ids()).toEqual([c, a, DEFAULT_LEAF_ID, b]);
    // Let go, it is the first of the others.
    // Dragged over the line and back, to where it was dropped.
    const before = store.listLeaves();
    const at = before.findIndex((leaf) => leaf.id === b);
    store.moveLeaf(b, 1, true);
    expect(store.listLeaves()[1]).toMatchObject({ id: b, pinned: true });
    store.moveLeaf(b, at, false);
    expect(store.listLeaves().map(({ id, pinned }) => [id, pinned])).toEqual(
      before.map(({ id, pinned }) => [id, pinned])
    );
    store.pinLeaf(c, false);
    expect(ids()).toEqual([a, c, DEFAULT_LEAF_ID, b]);
    // Archived, it is pinned no more.
    store.archiveLeaf(a);
    store.restoreLeaf(a);
    expect(store.listLeaves().some((leaf) => leaf.pinned)).toBe(false);
  });

  it('keeps a section\u2019s title with it, and drops it when joined', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const L = DEFAULT_LEAF_ID;
    const a = store.insertTextChunk(L, null, 'one');
    const b = store.splitChunk(L, a, 'one', 'two');
    expect(store.sectionTitles(L).size).toBe(0);

    store.setSectionTitle(L, b, '  Later  ');
    expect(store.sectionTitles(L).get(b)).toEqual({ title: 'Later', head: b });
    expect(store.sectionTitles(L).has(a)).toBe(false);
    store.setSectionTitle(L, a, 'First');
    expect(store.sectionTitles(L).get(a)?.title).toBe('First');

    // An empty one takes it away.
    store.setSectionTitle(L, a, ' ');
    expect(store.sectionTitles(L).has(a)).toBe(false);

    // Joined to the section before, its title is gone with its line.
    store.removeBreak(L, b);
    expect(store.sections(L)).toEqual([[a, b]]);
    expect(store.sectionTitles(L).size).toBe(0);
  });

  it('clears a temporal leaf\u2019s sections once their days are up', () => {
    const DAY = 86_400_000;
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const L = DEFAULT_LEAF_ID;
    const now = Date.now();
    const a = store.insertTextChunk(L, null, 'old');
    const b = store.splitChunk(L, a, 'old', 'new');
    expect(store.timeLeft(L)).toBeNull();
    expect(store.listLeaves()[0].temporal).toBe(false);

    // What was there counts from when the leaf was made temporal.
    store.setLeafTemporal(L, true, now);
    expect(store.listLeaves()[0].temporal).toBe(true);
    expect(store.temporalDays()).toBe(7);
    expect(store.timeLeft(L, now)!.get(a)).toEqual({
      days: 7,
      left: 1,
      gone: false,
    });
    const later = store.timeLeft(L, now + 5.5 * DAY)!.get(a)!;
    expect(later.days).toBe(2);
    expect(later.left).toBeCloseTo(1.5 / 7);
    expect(store.clearOld(now + 6 * DAY)).toBe(0);

    // Fewer days, for every device; and written in, a section is fresh.
    store.setTemporalDays(1);
    expect(store.timeLeft(L, now + DAY / 2)!.get(b)!.days).toBe(1);
    store.setTemporalDays(7);
    const realNow = Date.now;
    Date.now = () => now + 6 * DAY;
    store.typeChunk(L, b, 'newer');
    Date.now = realNow;
    const times = store.timeLeft(L, now + 8 * DAY)!;
    expect(times.get(a)!.gone).toBe(true);
    expect(times.get(b)).toMatchObject({ days: 5, gone: false });

    expect(store.clearOld(now + 8 * DAY)).toBe(1);
    expect(store.chunkOrder(L)).toEqual([b]);
    const [kept] = store.listArchive();
    expect(kept.kind).toBe('cards');
    expect(store.clearOld(now + 8 * DAY)).toBe(0);

    // Put back, it has all its days again.
    Date.now = () => now + 8 * DAY;
    if (kept.kind === 'cards') store.restoreCards(kept.cards.id, L);
    Date.now = realNow;
    expect(store.timeLeft(L, now + 9 * DAY)!.get(a)).toMatchObject({
      days: 6,
      gone: false,
    });

    store.setLeafTemporal(L, false);
    expect(store.timeLeft(L)).toBeNull();
    expect(store.clearOld(now + 99 * DAY)).toBe(0);
  });

  it('gives a temporal leaf put back all its days again', () => {
    const DAY = 86_400_000;
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const now = Date.now();
    const leaf = store.createLeaf('star');
    const id = store.insertTextChunk(leaf, null, 'kept');
    store.setLeafTemporal(leaf, true, now);
    store.archiveLeaf(leaf, now + DAY);
    // Its time does not run out in the archive.
    expect(store.clearOld(now + 30 * DAY)).toBe(0);
    store.restoreLeaf(leaf, now + 30 * DAY);
    expect(store.timeLeft(leaf, now + 30 * DAY)!.get(id)!.days).toBe(7);
    expect(store.clearOld(now + 36 * DAY)).toBe(0);
    expect(store.clearOld(now + 38 * DAY)).toBe(1);

    // One that is not temporal does not become so.
    const plain = store.createLeaf('heart');
    store.archiveLeaf(plain);
    store.restoreLeaf(plain);
    expect(store.timeLeft(plain)).toBeNull();
  });

  it('leaves what a temporal leaf cleared to the archive, not to undo', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const other = store.createLeaf('star');
    store.insertTextChunk(other, null, 'precious');
    store.setLeafTemporal(other, true);
    const undo = store.createUndoManager(DEFAULT_LEAF_ID);
    expect(store.clearOld(Date.now() + 8 * 86_400_000)).toBe(1);
    undo.undo();
    expect(store.listArchive()).toHaveLength(1);
  });

  it('deletes a leaf with its items and notepad, returning its hashes', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const other = store.createLeaf('heart');
    store.addItem(other, makeItem());
    store.insertTextChunk(other, null, 'gone soon');
    const hashes = store.deleteLeaf(other);
    expect(hashes.sort()).toEqual(['display-hash', 'original-hash']);
    expect(store.listLeaves().map((leaf) => leaf.id)).toEqual([
      DEFAULT_LEAF_ID,
    ]);
    expect(store.chunkListFor(other).length).toBe(0);
    expect(store.referencesToHash('display-hash')).toBe(0);
  });

  it('refuses to delete the last leaf', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    expect(store.deleteLeaf(DEFAULT_LEAF_ID)).toEqual([]);
    expect(store.listLeaves()).toHaveLength(1);
  });

  it('does not bring back a deleted first leaf', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const other = store.createLeaf('heart');
    store.deleteLeaf(DEFAULT_LEAF_ID);
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    expect(store.listLeaves().map((leaf) => leaf.id)).toEqual([other]);
  });

  describe('chunks', () => {
    const setup = () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      return store;
    };
    const L = DEFAULT_LEAF_ID;
    const textOf = (store: ReturnType<typeof setup>, id: string) =>
      (store.getItem(L, id) as TextItem).text;

    it('lists images from before chunks at the end, oldest first', () => {
      const store = setup();
      // Written straight to the map: no notes order, like pre-chunk images.
      for (const id of ['b-2', 'a-1']) {
        const yItem = new Y.Map<unknown>();
        for (const [key, value] of Object.entries(makeItem({ id })))
          yItem.set(key, value);
        store.itemsMapFor(L).set(id, yItem);
      }
      const first = store.insertTextChunk(L, null, 'top');
      expect(store.chunkOrder(L)).toEqual([first, 'a-1', 'b-2']);
    });

    it('adds text chunks in order, each card under the one before it', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const c = store.insertTextChunk(L, a, 'c');
      expect(store.chunkOrder(L)).toEqual([a, c, b]);
      const { x, y } = CENTER_SLOT;
      const next = LINE_CARD;
      expect(store.getItem(L, a)).toMatchObject({
        kind: 'text',
        text: 'a',
        x,
        y,
        h: LINE_CARD,
      });
      expect(store.getItem(L, c)).toMatchObject({ x, y: y + next });
      expect(store.getItem(L, b)).toMatchObject({ x, y: y + 2 * next });
    });

    const cardsOf = (store: ReturnType<typeof setup>, ids: string[]) =>
      ids.map((id) => store.getItem(L, id)!);
    const boxes = (store: ReturnType<typeof setup>) =>
      store.sections(L).flatMap((ids) => {
        const cards = cardsOf(store, ids).filter(
          (item) => !(item.kind === 'text' && item.text === '')
        );
        return boxAround(cards) ?? [];
      });

    it('keeps each section clear of the others, whatever is done', () => {
      // The same steps every time.
      let seed = 7;
      const pick = (n: number) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor((seed / 2147483648) * n);
      };
      const store = setup();
      store.insertTextChunk(L, null, 'first');
      for (let i = 0; i < 300; i += 1) {
        const order = store.chunkOrder(L);
        const id = order[pick(order.length)];
        const text = store.getItem(L, id)!.kind === 'text';
        const what = pick(10);
        if (what === 0) store.addPhotos(L, id, [ingested()]);
        if (what === 1) store.insertTextChunk(L, id, pick(3) ? 'more' : '');
        if (what === 1 && text) store.typeChunk(L, id, 'typed');
        if (what === 2 && text) store.splitChunk(L, id, 'one', 'two');
        if (what === 3 && text) store.setCardHeight(L, id, 192 + 32 * pick(9));
        if (what === 4) store.removeBreak(L, id);
        if (what === 5)
          store.moveSection(L, id, GRID * (pick(60) - 30), GRID * pick(30));
        if (what === 7 && text) store.mergeChunkUp(L, id);
        if (what === 8 && text)
          store.addLinks(L, id, pick(4), ['https://a.com']);
        if (what === 6 && order.length > 40) store.archiveCards(L, [id]);
        if (what === 9) {
          // Dropped on another card, half over it.
          const { x, y } = store.getItem(L, order[pick(order.length)])!;
          const { w, h } = store.getItem(L, id)!;
          store.moveCard(L, id, { x: x + GRID, y: y + GRID, w, h });
        }
        expect(isTidy(boxes(store))).toBe(true);
        for (const ids of store.sections(L)) {
          const shown = cardsOf(store, ids).filter(
            (item) => !(item.kind === 'text' && item.text === '')
          );
          // Just as for boxes: none is over another.
          expect(isTidy(shown)).toBe(true);
        }
      }
      expect(store.sections(L).length).toBeGreaterThan(3);
    });

    it('keeps a section arranged, except where you put a card yourself', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [one, two] = store.addPhotos(L, a, [ingested(), ingested()]);
      const place = (id: string) => {
        const { x, y } = store.getItem(L, id)!;
        return { x: x - CENTER_SLOT.x, y: y - CENTER_SLOT.y };
      };
      const b = store.insertTextChunk(L, two, 'b');
      // The photos are beside the notes, which are one list.
      expect(place(one)).toEqual({ x: 208, y: 0 });
      expect(place(two)).toEqual({ x: 208, y: 208 });
      expect(place(b)).toEqual({ x: 0, y: LINE_CARD });
      // A note goes down with the one over it, and back up.
      store.setCardHeight(L, a, LINE_CARD + 35);
      expect(place(b)).toEqual({ x: 0, y: LINE_CARD + 35 });
      expect(place(one)).toEqual({ x: 208, y: 0 });
      store.setCardHeight(L, a, LINE_CARD);
      store.archiveCards(L, [one]);
      expect(place(two)).toEqual({ x: 208, y: 0 });
      store.moveCard(L, two, { x: 320, y: 64, w: 192, h: 192 });
      store.setCardHeight(L, a, LINE_CARD + 35);
      expect(store.getItem(L, two)).toMatchObject({ x: 320, y: 64 });
    });

    it('makes way for a card dropped on others, and undoes it as one', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [one, two] = store.addPhotos(L, a, [ingested(), ingested()]);
      const at = () => cardsOf(store, [a, one, two]);
      const before = at();
      const undo = store.createUndoManager(L);
      const { x, y, w, h } = store.getItem(L, a)!;
      store.moveCard(L, one, { x, y, w: 192, h: 192 });
      expect(store.getItem(L, one)).toMatchObject({ x, y });
      expect(isTidy(at())).toBe(true);
      // Made larger, it pushes the one beside it along.
      store.moveCard(L, one, { x, y, w: 384, h: 384 });
      expect(isTidy(at())).toBe(true);
      expect([w, h]).toEqual([before[0].w, before[0].h]);
      while (undo.canUndo()) undo.undo();
      expect(at()).toEqual(before);
    });

    it('leaves no room for a note until something is in it', () => {
      const store = setup();
      const blank = store.insertTextChunk(L, null, '');
      const [photo] = store.addPhotos(L, blank, [ingested()]);
      expect(store.getItem(L, photo)).toMatchObject({
        x: CENTER_SLOT.x,
        y: CENTER_SLOT.y,
      });
      store.setChunkText(L, blank, 'a');
      expect(overlaps(store.getItem(L, blank)!, store.getItem(L, photo)!)).toBe(
        false
      );
    });

    it('gives what follows a break a box of its own', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const photos = store.addPhotos(L, b, [ingested(), ingested()]);
      store.typeChunk(L, b, '---\nb');
      expect(store.sections(L)).toEqual([[a], [b, ...photos]]);
      expect(isTidy(boxes(store))).toBe(true);
    });

    it('moves nothing on a canvas that is not tidy, until Tidy', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [photo] = store.addPhotos(L, a, [ingested()]);
      const b = store.splitChunk(L, a, 'a', 'b');
      // As from before boxes: one section's cards on both sides of another's.
      store.updateItem(L, a, { x: 0, y: 0 });
      store.updateItem(L, b, { x: 224, y: 0 });
      store.updateItem(L, photo, { x: -224, y: 0 });
      const c = store.insertTextChunk(L, photo, 'c');
      const place = (id: string) => {
        const { x, y } = store.getItem(L, id)!;
        return { x, y };
      };
      expect([a, b, photo].map(place)).toEqual([
        { x: 0, y: 0 },
        { x: 224, y: 0 },
        { x: -224, y: 0 },
      ]);
      for (const id of [a, b, photo])
        expect(overlaps(store.getItem(L, c)!, store.getItem(L, id)!)).toBe(
          false
        );

      const undo = store.createUndoManager(L);
      store.tidy(L);
      expect(isTidy(boxes(store))).toBe(true);
      const before = boxes(store);
      store.tidy(L);
      expect(boxes(store)).toEqual(before);
      undo.undo();
      expect(place(photo)).toEqual({ x: -224, y: 0 });
    });

    it('tidies around a section you arranged yourself, until all of it', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [one, two] = store.addPhotos(L, a, [ingested(), ingested()]);
      const b = store.splitChunk(
        L,
        store.insertTextChunk(L, two, 'x'),
        '',
        'b'
      );
      const own = () => {
        const [first, ...rest] = cardsOf(store, [a, one, two]);
        return rest.map(({ x, y }) => ({ x: x - first.x, y: y - first.y }));
      };
      const arranged = own();
      const { x, y, w, h } = store.getItem(L, two)!;
      store.moveCard(L, two, { x: x + 320, y: y + 64, w, h });
      const mine = own();
      expect(mine).not.toEqual(arranged);
      store.moveSection(L, b, 640, 640);
      const undo = store.createUndoManager(L);
      store.tidy(L);
      expect(own()).toEqual(mine);
      expect(isTidy(boxes(store))).toBe(true);
      undo.stopCapturing();
      store.tidy(L, true);
      expect(own()).toEqual(arranged);
      undo.undo();
      store.tidy(L);
      expect(own()).toEqual(mine);
    });

    it('brings back a break taken away as a step, and its title', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [one] = store.addPhotos(L, a, [ingested()]);
      const b = store.insertTextChunk(L, one, 'x');
      const c = store.splitChunk(L, b, 'x', '');
      const [two] = store.addPhotos(L, c, [ingested()]);
      const head = store.sections(L).at(-1)![0];
      store.setSectionTitle(L, head, 'Laurel');
      const before = store.sections(L);
      const undo = store.createUndoManager(L);
      store.transactUI(() => store.removeBreak(L, head));
      expect(store.sections(L)).toHaveLength(before.length - 1);
      undo.undo();
      expect(store.sections(L)).toEqual(before);
      expect(store.getItem(L, head)).toMatchObject({ title: 'Laurel' });
      expect(store.sections(L).at(-1)).toContain(two);
    });

    it('puts a break between two photos of a gallery', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'Laurel');
      const [cat, jar] = store.addPhotos(L, a, [ingested(), ingested()]);
      store.setSectionTitle(L, a, 'Cats');
      const before = store.sections(L);
      const placed = boxes(store);
      const undo = store.createUndoManager(L);
      store.addBreak(L, jar);
      expect(store.sections(L)).toEqual([[a, cat], [jar]]);
      expect(store.noteRows(L).at(-1)).toEqual({ ids: [jar], starts: true });
      expect(isTidy(boxes(store))).toBe(true);
      expect(store.sectionTitles(L).get(a)?.title).toBe('Cats');
      expect(store.sectionTitles(L).get(jar)).toBeUndefined();
      // There is one already.
      store.addBreak(L, jar);
      expect(store.sections(L)).toHaveLength(2);
      undo.undo();
      expect(store.sections(L)).toEqual(before);
      expect(boxes(store)).toEqual(placed);
    });

    it('grows a text card to fit, outside the canvas undo', () => {
      const store = setup();
      const undo = store.createUndoManager(L);
      const a = store.insertTextChunk(L, null, 'a');
      store.setCardHeight(L, a, 480);
      expect(store.getItem(L, a)!.h).toBe(480);
      undo.undo();
      expect(store.getItem(L, a)!.h).toBe(480);
    });

    it('splits a chunk where --- was typed', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one\n---\ntwo');
      const b = store.splitChunk(L, a, 'one', 'two');
      expect(store.chunkOrder(L)).toEqual([a, b]);
      expect(textOf(store, a)).toBe('one');
      expect(textOf(store, b)).toBe('two');
    });

    it('merges a chunk into the text chunk above', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one');
      const b = store.insertTextChunk(L, a, 'two');
      // After the line it is joined on: Backspace again takes that away.
      expect(store.mergeChunkUp(L, b)).toMatchObject({ id: a, caret: 4 });
      expect(store.chunkOrder(L)).toEqual([a]);
      expect(textOf(store, a)).toBe('one\ntwo');
      expect(store.getItem(L, b)).toBeUndefined();
    });

    it('drops a chunk only when it is blank', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one');
      const blank = store.insertTextChunk(L, a, '');
      store.dropBlankChunk(L, a);
      store.dropBlankChunk(L, blank);
      expect(store.chunkOrder(L)).toEqual([a]);
    });

    it('does not merge into an image or past the top', () => {
      const store = setup();
      const [image] = store.addPhotos(L, null, [ingested()]);
      const text = store.insertTextChunk(L, image, 'under the image');
      expect(store.mergeChunkUp(L, text)).toBeNull();
      expect(store.mergeChunkUp(L, image)).toBeNull();
      expect(store.chunkOrder(L)).toEqual([image, text]);
    });

    const rowsOf = (store: ReturnType<typeof setup>) =>
      store
        .noteRows(L)
        .map(({ ids, starts }) => (starts ? ['---', ...ids] : ids));

    it('puts photos under their note, then together in its gallery', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [one] = store.addPhotos(L, a, [ingested()]);
      const below = store.insertTextChunk(L, one, 'below');
      const [two, three] = store.addPhotos(L, below, [ingested(), ingested()]);
      const [four] = store.addPhotos(L, undefined, [ingested()]);
      expect(rowsOf(store)).toEqual([[a], [one, two, three, four], [below]]);
    });

    it('starts another gallery after a break, above the line you are on', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const [one] = store.addPhotos(L, a, [ingested()]);
      const b = store.insertTextChunk(L, one, '');
      expect(store.typeChunk(L, b, '---\n')).toBe(b);
      expect(rowsOf(store)).toEqual([[a], [one], ['---', b]]);
      const undo = store.createUndoManager(L);
      const [two] = store.addPhotos(L, b, [ingested()]);
      const [three] = store.addPhotos(L, b, [ingested()]);
      const [four] = store.addPhotos(L, a, [ingested()]);
      expect(rowsOf(store)).toEqual([
        [a],
        [one, four],
        ['---', two, three],
        [b],
      ]);
      undo.undo();
      expect(rowsOf(store)).toEqual([[a], [one], ['---', b]]);
    });

    it('breaks on a blank line without leaving blank notes behind', () => {
      const store = setup();
      const first = store.insertTextChunk(L, null, '');
      expect(store.typeChunk(L, first, '---\n')).toBe(first);
      expect(rowsOf(store)).toEqual([[first]]);
      const blank = store.insertTextChunk(L, first, '');
      store.typeChunk(L, blank, '---\n');
      store.typeChunk(L, blank, '---\n');
      expect(rowsOf(store)).toEqual([[first], ['---', blank]]);
    });

    it('keeps a break when what started its section goes', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      const [photo] = store.addPhotos(L, b, [ingested()]);
      store.setChunkText(L, b, 'b');
      store.updateItem(L, photo, { hidden: true });
      expect(rowsOf(store)).toEqual([[a], ['---', b]]);
      store.showInNotes(L, photo);
      expect(rowsOf(store)).toEqual([[a], ['---', photo], [b]]);
      store.archiveCards(L, [photo]);
      expect(rowsOf(store)).toEqual([[a], ['---', b]]);
    });

    it('takes a break away, also one of a photo not shown', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      const [photo] = store.addPhotos(L, b, [ingested()]);
      store.setChunkText(L, b, 'b');
      store.updateItem(L, photo, { hidden: true });
      store.removeBreak(L, b);
      expect(rowsOf(store)).toEqual([[a], [b]]);
    });

    it('reads breaks into notes from before they were kept', () => {
      const store = setup();
      const ids = ['a', 'b', 'https://example.com', 'c'].map((text) =>
        store.insertTextChunk(L, store.chunkOrder(L).at(-1) ?? null, text)
      );
      for (const id of ids) store.itemsMapFor(L).get(id)!.delete('section');
      const [a, b, link, c] = ids;
      expect(rowsOf(store)).toEqual([[a], ['---', b], ['---', link], [c]]);
    });

    it('adds photos pasted together in order, undone in one step', () => {
      const store = setup();
      const undo = store.createUndoManager(L);
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const before = [a, b].map((id) => store.getItem(L, id));
      const tall = { ...ingested(), displayW: 100, displayH: 300 };
      const ids = store.addPhotos(L, a, [tall, ingested(), tall]);
      expect(store.chunkOrder(L)).toEqual([a, ...ids, b]);
      // Both notes go on the left, whatever the order of the notes.
      const left = Math.min(...ids.map((id) => store.getItem(L, id)!.x));
      for (const id of [a, b])
        expect(store.getItem(L, id)!.x).toBeLessThan(left);
      undo.undo();
      expect(store.chunkOrder(L)).toEqual([a, b]);
      expect([a, b].map((id) => store.getItem(L, id))).toEqual(before);
    });

    it('still adds photos whose note is gone, or with no notes at all', () => {
      const store = setup();
      const [first] = store.addPhotos(L, null, [ingested()]);
      const [second] = store.addPhotos(L, 'gone', [ingested()]);
      expect(rowsOf(store)).toEqual([[first, second]]);
    });

    it('gives a pasted link a chunk of its own in the section', () => {
      const store = setup();
      const url = 'https://example.com/';
      const a = store.insertTextChunk(L, null, 'above\n\nbelow');
      const undo = store.createUndoManager(L);
      const { last: link, rest } = store.addLinks(L, a, 6, [url]);
      expect(rowsOf(store)).toEqual([[a], [link], [rest!]]);
      expect([a, link, rest!].map((id) => textOf(store, id))).toEqual([
        'above',
        url,
        'below',
      ]);
      undo.undo();
      expect(rowsOf(store)).toEqual([[a]]);
      expect(textOf(store, a)).toBe('above\n\nbelow');
    });

    it('never undoes a pasted link along with what was typed since', () => {
      const store = setup();
      const url = 'https://example.com/';
      const a = store.insertTextChunk(L, null, 'above\n\nbelow');
      const undo = store.createUndoManager(L);
      const { last, rest } = store.addLinks(L, a, 6, [url]);
      store.typeChunk(L, rest!, 'below, and more');
      undo.undo();
      expect([a, last, rest!].map((id) => textOf(store, id))).toEqual([
        'above',
        url,
        'below, and more',
      ]);
    });

    it('never redoes archiving a card that was written in since', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one');
      const undo = store.createUndoManager(L);
      store.archiveCards(L, [a]);
      undo.undo();
      store.typeChunk(L, a, 'one and more');
      undo.redo();
      expect(textOf(store, a)).toBe('one and more');
      expect(store.listArchive()).toEqual([]);
    });

    it('still undoes a step when another card was typed in', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one');
      const b = store.insertTextChunk(L, a, 'two');
      const undo = store.createUndoManager(L);
      store.archiveCards(L, [a]);
      store.typeChunk(L, b, 'two and more');
      undo.undo();
      expect(textOf(store, a)).toBe('one');
      expect(textOf(store, b)).toBe('two and more');
    });

    it('takes a join back, its section and title too', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one');
      const b = store.splitChunk(L, a, 'one', 'two');
      store.setSectionTitle(L, b, 'Title');
      const before = rowsOf(store);
      const { joined } = store.mergeChunkUp(L, b)!;
      expect(rowsOf(store)).toEqual([[a]]);
      expect(store.unmerge(L, joined)).toBe(true);
      expect(rowsOf(store)).toEqual(before);
      expect(textOf(store, a)).toBe('one');
      expect(textOf(store, b)).toBe('two');
      expect(store.sectionTitles(L).get(b)?.title).toBe('Title');
      const again = store.mergeChunkUp(L, b)!;
      store.typeChunk(L, a, 'one\ntwo!');
      expect(store.unmerge(L, again.joined)).toBe(false);
    });

    it('leaves a divider in a block of code', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, '');
      expect(store.typeChunk(L, a, '```\na\n---\nb\n```')).toBeNull();
      expect(store.typeChunk(L, a, '```\na\n---')).toBeNull();
      const b = store.typeChunk(L, a, '```\na\n---\n```\n---\nb');
      expect(textOf(store, a)).toBe('```\na\n---\n```');
      expect(textOf(store, b!)).toBe('b');
    });

    it('takes a break back, unless a note changed since', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'one\n--');
      const b = store.typeChunk(L, a, 'one\n---\ntwo')!;
      const broken = {
        from: a,
        to: b,
        was: 'one\n--\ntwo',
        before: 'one',
        after: 'two',
      };
      store.typeChunk(L, a, 'one!');
      expect(store.unbreak(L, broken)).toBe(false);
      store.typeChunk(L, a, 'one');
      expect(store.unbreak(L, broken)).toBe(true);
      expect(store.chunkOrder(L)).toEqual([a]);
      expect(textOf(store, a)).toBe('one\n--\ntwo');
    });

    it('keeps a link among the notes on the canvas, a video under them', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'above\n\nbelow');
      const { last: link, rest } = store.addLinks(L, a, 6, [
        'https://example.com/',
      ]);
      const { last: video } = store.addLinks(L, link, 20, [
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      ]);
      store.tidy(L, true);
      const [top, mid, film, low] = cardsOf(store, [a, link, video, rest!]);
      const reads = ({ x, y }: { x: number; y: number }) => y * 10_000 + x;
      expect(reads(top)).toBeLessThan(reads(mid));
      expect(reads(mid)).toBeLessThan(reads(low));
      expect(film.y).toBeGreaterThanOrEqual(
        Math.max(top.y + top.h, mid.y + mid.h, low.y + low.h)
      );
    });

    it('turns a blank note into the link, and stacks links', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      const one = store.addLinks(L, b, 0, ['https://one.com']);
      expect(one).toEqual({ last: b, rest: null });
      const two = store.addLinks(L, b, 15, ['https://two.com']);
      expect(rowsOf(store)).toEqual([[a], ['---', b], [two.last]]);
    });

    it('makes a card of each link pasted, side by side', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'above\n\nbelow');
      const undo = store.createUndoManager(L);
      const urls = ['https://one.com', 'https://two.com', 'https://three.com'];
      const { last, rest } = store.addLinks(L, a, 6, urls);
      const ids = rowsOf(store).flat();
      expect(ids.map((id) => textOf(store, id))).toEqual([
        'above',
        ...urls,
        'below',
      ]);
      expect(ids.slice(-2)).toEqual([last, rest]);
      const cards = cardsOf(store, ids.slice(1, 4));
      expect(cards.map(({ w, h }) => [w, h])).toEqual(
        urls.map(() => [192, 192])
      );
      undo.undo();
      expect(textOf(store, a)).toBe('above\n\nbelow');
      expect(rowsOf(store)).toEqual([[a]]);
    });

    it('gives a link that was a wide note the size of a link', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'https://one.com');
      expect(store.hasSized(L)).toBe(false);
      store.updateItem(L, a, { w: 416 });
      expect(store.hasSized(L)).toBe(true);
      store.tidy(L, true);
      expect(store.getItem(L, a)!.w).toBe(192);
    });

    it('merges text across a photo taken out of the notes', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const [photo] = store.addPhotos(L, a, [ingested()]);
      store.updateItem(L, photo, { hidden: true });
      expect(store.mergeChunkUp(L, b)).toMatchObject({ id: a, caret: 2 });
    });

    it('adds a canvas paste at the end of the notes', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      store.addItem(L, makeItem({ id: 'pasted' }));
      expect(store.chunkOrder(L)).toEqual([a, 'pasted']);
    });

    it('archives a card from the notes too, and undo restores both', () => {
      const store = setup();
      const undo = store.createUndoManager(L);
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const c = store.insertTextChunk(L, b, 'c');
      store.archiveCards(L, [b]);
      expect(store.chunkOrder(L)).toEqual([a, c]);
      undo.undo();
      expect(store.chunkOrder(L)).toEqual([a, b, c]);
      expect(textOf(store, b)).toBe('b');
    });

    it('archives one section with its photos, or every card, and undoes', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      const [photo] = store.addPhotos(L, b, [ingested()]);
      store.setChunkText(L, b, 'b');
      const c = store.splitChunk(L, b, 'b', 'c');
      const before = rowsOf(store);
      expect(before).toEqual([[a], ['---', photo], [b], ['---', c]]);
      expect(store.sectionOf(L, a)).toEqual([a]);
      expect(store.sectionOf(L, b)).toEqual([photo, b]);
      expect(store.sectionOf(L, null)).toEqual([c]);

      const undo = store.createUndoManager(L);
      store.archiveCards(L, store.sectionOf(L, b));
      expect(store.listArchive()).toHaveLength(1);
      expect(rowsOf(store)).toEqual([[a], ['---', c]]);
      expect(store.getItem(L, photo)).toBeUndefined();
      undo.undo();
      expect(rowsOf(store)).toEqual(before);
      expect(store.listArchive()).toEqual([]);
      store.archiveCards(L, store.chunkOrder(L));
      expect(store.chunkOrder(L)).toEqual([]);
      expect(store.sectionOf(L, null)).toEqual([]);
      undo.undo();
      expect(rowsOf(store)).toEqual(before);
    });

    it('archives photos the notes no longer show with their section', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', 'b');
      const [gone, shown] = store.addPhotos(L, b, [ingested(), ingested()]);
      store.updateItem(L, gone, { hidden: true });
      store.archiveCards(L, [shown]);
      expect(store.chunkOrder(L)).toEqual([a, b, gone]);
      store.archiveCards(L, store.sectionOf(L, b));
      expect(store.chunkOrder(L)).toEqual([a]);
    });

    describe('the archive', () => {
      /** Sections [a, p, q], [b, r], [c]. */
      const three = () => {
        const store = setup();
        const a = store.insertTextChunk(L, null, 'a');
        const b = store.splitChunk(L, a, 'a', 'b');
        const c = store.splitChunk(L, b, 'b', 'c');
        const [p, q] = store.addPhotos(L, a, [ingested(), ingested()]);
        const [r] = store.addPhotos(L, b, [ingested()]);
        return { store, a, b, c, p, q, r };
      };
      const all = (store: ReturnType<typeof setup>) => ({
        sections: store.sections(L),
        cards: cardsOf(store, store.chunkOrder(L)).map(
          ({ section, ...item }) => ({ ...item, starts: section === true })
        ),
      });

      it('puts anything back just as it was', () => {
        const { store, a, b, c, p, q, r } = three();
        const before = all(store);
        const some = [[p], [q], [a], [b], [c], [r], [a, p, q], [b, r]];
        for (const ids of [...some, [b, r, c], store.chunkOrder(L)]) {
          const id = store.archiveCards(L, ids)!;
          for (const gone of ids)
            expect(store.getItem(L, gone)).toBeUndefined();
          expect(store.referencesToHash('display-hash')).toBe(3);
          expect(store.restoreCards(id, L)).toBe(L);
          expect(store.sections(L)).toEqual(before.sections);
          expect(store.listArchive()).toEqual([]);
          expect(isTidy(boxes(store))).toBe(true);
        }
        store.tidy(L, true);
        expect(all(store).cards.map(({ id }) => id)).toEqual(
          before.cards.map(({ id }) => id)
        );
      });

      it('finds a place when what was around it has changed', () => {
        const { store, a, b, c, p, q, r } = three();
        const photo = store.archiveCards(L, [q])!;
        const section = store.archiveCards(L, [b, r])!;
        store.archiveCards(L, [a, p]);
        const d = store.insertTextChunk(L, null, 'd');
        store.restoreCards(photo, L);
        expect(store.chunkOrder(L)).toContain(q);
        store.restoreCards(section, L);
        expect(store.sections(L)).toContainEqual([b, r]);
        expect(store.sections(L).flat().sort()).toEqual([q, b, r, c, d].sort());
        expect(isTidy(boxes(store))).toBe(true);
      });

      it('goes to another leaf when its own is gone or archived', () => {
        const { store, c } = three();
        const other = store.createLeaf('heart');
        const id = store.archiveCards(L, [c])!;
        store.archiveLeaf(L);
        expect(store.restoreCards(id, other)).toBe(other);
        expect(store.getItem(other, c)).toMatchObject({ text: 'c' });
      });

      it('keeps a leaf as it is, and never takes the last one', () => {
        const { store } = three();
        expect(store.archiveLeaf(L)).toBe(false);
        const other = store.createLeaf('heart');
        const before = store.sections(L);
        expect(store.archiveLeaf(L)).toBe(true);
        expect(store.listLeaves().map(({ id }) => id)).toEqual([other]);
        expect(store.archiveLeaf(other)).toBe(false);
        expect(store.ensureDefaultLeaf()).toBeNull();
        store.restoreLeaf(L);
        expect(store.listLeaves().map(({ id }) => id)).toEqual([L, other]);
        expect(store.sections(L)).toEqual(before);
      });

      it('lets go of photos only when deleted for good', () => {
        const { store, b, r, p, q } = three();
        const id = store.archiveCards(L, [b, r])!;
        store.archiveCards(L, [p, q]);
        expect(store.blobsInUse().shown).toEqual(['display-hash']);
        expect(store.deleteArchived(id)).toEqual([
          'display-hash',
          'original-hash',
        ]);
        expect(store.referencesToHash('display-hash')).toBe(2);
        expect(store.deleteArchived(L)).toEqual([]);
      });

      it('keeps nothing of a blank note', () => {
        const { store, c } = three();
        const blank = store.insertTextChunk(L, c, '');
        expect(store.archiveCards(L, [blank])).toBeNull();
        expect(store.getItem(L, blank)).toBeUndefined();
        expect(store.listArchive()).toEqual([]);
      });
    });

    it('reads the notes as one text, with their breaks', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      store.addPhotos(L, b, [ingested()]);
      store.setChunkText(L, b, 'b');
      store.insertTextChunk(L, b, 'c');
      expect(store.notesText(L)).toBe('a\n---\nb\nc');
      expect(store.notesText(L, store.sectionOf(L, b))).toBe('b\nc');
    });

    it('keeps typing out of the canvas undo', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const undo = store.createUndoManager(L);
      store.setChunkText(L, a, 'a, edited');
      expect(undo.canUndo()).toBe(false);
      expect(textOf(store, a)).toBe('a, edited');
    });

    it('moves an old notepad into a first chunk, once', () => {
      const store = setup();
      const later = store.insertTextChunk(L, null, 'later');
      store.notepadFor(L).insert(0, 'old notes');
      store.migrateNotepads();
      store.migrateNotepads();
      const order = store.chunkOrder(L);
      expect(order).toEqual([`notepad-${L}`, later]);
      expect(textOf(store, order[0])).toBe('old notes');
      expect(store.notepadFor(L).length).toBe(0);
    });
  });

  it('round-trips item add / get / update / delete', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    store.addItem(DEFAULT_LEAF_ID, makeItem());
    expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toMatchObject({
      x: 0,
      displayHash: 'display-hash',
    });
    store.updateItem(DEFAULT_LEAF_ID, 'item-1', { x: 96, y: 32 });
    expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toMatchObject({
      x: 96,
      y: 32,
      w: 64,
    });
    store.archiveCards(DEFAULT_LEAF_ID, ['item-1']);
    expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toBeUndefined();
  });

  it('computes nextZ above all existing items', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    expect(store.nextZ(DEFAULT_LEAF_ID)).toBe(1);
    store.addItem(DEFAULT_LEAF_ID, makeItem({ id: 'a', z: 5 }));
    store.addItem(DEFAULT_LEAF_ID, makeItem({ id: 'b', z: 2 }));
    expect(store.nextZ(DEFAULT_LEAF_ID)).toBe(6);
  });

  it('counts blob references across all leaves', () => {
    const store = createNotesStore(new Y.Doc());
    store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
    const other = store.createLeaf('disc');
    store.addItem(DEFAULT_LEAF_ID, makeItem({ id: 'a' }));
    store.addItem(other, makeItem({ id: 'b' }));
    store.addItem(
      other,
      makeItem({ id: 'c', displayHash: 'unique', originalHash: 'unique-orig' })
    );
    expect(store.referencesToHash('display-hash')).toBe(2);
    expect(store.referencesToHash('original-hash')).toBe(2);
    expect(store.referencesToHash('unique')).toBe(1);
    expect(store.referencesToHash('nope')).toBe(0);
  });

  describe('undo', () => {
    it('undoes and redoes UI item operations', () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      const undo = store.createUndoManager(DEFAULT_LEAF_ID);
      store.addItem(DEFAULT_LEAF_ID, makeItem());
      undo.undo();
      expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toBeUndefined();
      undo.redo();
      expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toMatchObject({
        w: 64,
      });
    });

    it('restores an archived item with all fields on undo', () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      const undo = store.createUndoManager(DEFAULT_LEAF_ID);
      store.addItem(DEFAULT_LEAF_ID, makeItem({ x: 128 }));
      undo.stopCapturing();
      store.archiveCards(DEFAULT_LEAF_ID, ['item-1']);
      undo.undo();
      expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toMatchObject({
        x: 128,
        originalHash: 'original-hash',
      });
    });

    it('keeps separate undo steps across stopCapturing boundaries', () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      const undo = store.createUndoManager(DEFAULT_LEAF_ID);
      store.addItem(DEFAULT_LEAF_ID, makeItem());
      undo.stopCapturing();
      store.updateItem(DEFAULT_LEAF_ID, 'item-1', { x: 96 });
      undo.undo(); // reverts only the move
      expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toMatchObject({
        x: 0,
      });
    });

    it('ignores changes made outside the UI origin', () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      const undo = store.createUndoManager(DEFAULT_LEAF_ID);
      // Simulates a provider/remote write: no UI origin on the transaction.
      store.doc.transact(() => {
        const yItem = new Y.Map<unknown>();
        for (const [key, value] of Object.entries(makeItem()))
          yItem.set(key, value);
        store.itemsMapFor(DEFAULT_LEAF_ID).set('item-1', yItem);
      });
      expect(undo.canUndo()).toBe(false);
      undo.undo();
      expect(store.getItem(DEFAULT_LEAF_ID, 'item-1')).toBeDefined();
    });

    it('scopes undo to its own canvas', () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      const other = store.createLeaf('brain');
      const undoDefault = store.createUndoManager(DEFAULT_LEAF_ID);
      store.addItem(other, makeItem());
      expect(undoDefault.canUndo()).toBe(false);
      undoDefault.undo();
      expect(store.getItem(other, 'item-1')).toBeDefined();
    });
  });
});
