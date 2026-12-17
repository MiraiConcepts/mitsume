import * as Y from 'yjs';

import { CENTER_SLOT, ringSlots } from './canvas-math';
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

    it('adds text chunks in order, each card in the next free ring slot', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const c = store.insertTextChunk(L, a, 'c');
      expect(store.chunkOrder(L)).toEqual([a, c, b]);
      const [first, second, third] = [CENTER_SLOT, ...ringSlots(1)];
      expect(store.getItem(L, a)).toMatchObject({
        kind: 'text',
        text: 'a',
        ...first,
      });
      expect(store.getItem(L, b)).toMatchObject(second);
      expect(store.getItem(L, c)).toMatchObject(third);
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
      expect(store.mergeChunkUp(L, b)).toEqual({ id: a, caret: 3 });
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
      store.hideFromNotes(L, photo);
      expect(rowsOf(store)).toEqual([[a], ['---', b]]);
      store.showInNotes(L, photo);
      expect(rowsOf(store)).toEqual([[a], ['---', photo], [b]]);
      store.deleteItem(L, photo);
      expect(rowsOf(store)).toEqual([[a], ['---', b]]);
    });

    it('takes a break away, also one of a photo not shown', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      const [photo] = store.addPhotos(L, b, [ingested()]);
      store.setChunkText(L, b, 'b');
      store.hideFromNotes(L, photo);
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
      expect([a, b].map((id) => store.getItem(L, id))).toEqual(before);
      undo.undo();
      expect(store.chunkOrder(L)).toEqual([a, b]);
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
      const { link, rest } = store.addLink(L, a, 6, url);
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

    it('turns a blank note into the link, and stacks links', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.splitChunk(L, a, 'a', '');
      const one = store.addLink(L, b, 0, 'https://one.com');
      expect(one).toEqual({ link: b, rest: null });
      const two = store.addLink(L, b, 15, 'https://two.com');
      expect(rowsOf(store)).toEqual([[a], ['---', b], [two.link]]);
    });

    it('merges text across a photo taken out of the notes', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      store.hideFromNotes(L, store.addPhotos(L, a, [ingested()])[0]);
      expect(store.mergeChunkUp(L, b)).toEqual({ id: a, caret: 1 });
    });

    it('adds a canvas paste at the end of the notes', () => {
      const store = setup();
      const a = store.insertTextChunk(L, null, 'a');
      store.addItem(L, makeItem({ id: 'pasted' }));
      expect(store.chunkOrder(L)).toEqual([a, 'pasted']);
    });

    it('deletes a card from the notes too, and undo restores both', () => {
      const store = setup();
      const undo = store.createUndoManager(L);
      const a = store.insertTextChunk(L, null, 'a');
      const b = store.insertTextChunk(L, a, 'b');
      const c = store.insertTextChunk(L, b, 'c');
      store.deleteItem(L, b);
      expect(store.chunkOrder(L)).toEqual([a, c]);
      undo.undo();
      expect(store.chunkOrder(L)).toEqual([a, b, c]);
      expect(textOf(store, b)).toBe('b');
    });

    it('deletes one section but not its photos, or every card, and undoes', () => {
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
      store.deleteNotes(L, store.sectionOf(L, b));
      expect(rowsOf(store)).toEqual([[a], ['---', c]]);
      expect(store.getItem(L, photo)).toBeDefined();
      undo.undo();
      expect(rowsOf(store)).toEqual(before);
      expect(store.deleteCards(L)).toEqual(['display-hash', 'original-hash']);
      expect(store.chunkOrder(L)).toEqual([]);
      expect(store.sectionOf(L, null)).toEqual([]);
      undo.undo();
      expect(rowsOf(store)).toEqual(before);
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
    store.deleteItem(DEFAULT_LEAF_ID, 'item-1');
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

    it('restores a deleted item with all fields on undo', () => {
      const store = createNotesStore(new Y.Doc());
      store.ensureDefaultLeaf(DEFAULT_LEAF_ID);
      const undo = store.createUndoManager(DEFAULT_LEAF_ID);
      store.addItem(DEFAULT_LEAF_ID, makeItem({ x: 128 }));
      undo.stopCapturing();
      store.deleteItem(DEFAULT_LEAF_ID, 'item-1');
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
