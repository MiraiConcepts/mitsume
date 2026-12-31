import { redo, undo } from '@codemirror/commands';
import { EditorState, Transaction } from '@codemirror/state';
import * as Y from 'yjs';

import { historyFrom, Times } from '@/editor/past';

import { leafUndo } from './leaf-undo';
import { createNotesStore } from './store';

import type { LeafUndo } from './leaf-undo';
import type { Past } from '@/editor/past';

/** A note's editor without its view: opened, typed in, closed. */
const open = (leaf: LeafUndo, id: string, text: string) => {
  const past = (leaf.take(id) as Past | undefined) ?? null;
  const times = new Times(leaf.tick, past?.done, past?.undone);
  let state = EditorState.create({
    doc: past?.doc ?? text,
    selection: past?.selection,
    extensions: historyFrom(past),
  });
  const yours = (tr: Transaction) => {
    if (tr.docChanged) times.changed(tr.startState, tr.state);
    state = tr.state;
  };
  const target = () => ({ state, dispatch: yours });
  const leave = leaf.register({
    lastDone: () => times.lastDone(state),
    lastUndone: () => times.lastUndone(state),
    undo: () => undo(target()),
    redo: () => redo(target()),
  });
  return {
    text: () => state.doc.toString(),
    type: (insert: string) =>
      yours(state.update({ changes: { from: state.doc.length, insert } })),
    /** Written at the start on another device. */
    elsewhere: (insert: string) => {
      state = state.update({
        changes: { from: 0, insert },
        annotations: Transaction.addToHistory.of(false),
      }).state;
    },
    close: () => {
      leave();
      const kept = times.past(state);
      if (kept) leaf.put(id, kept);
    },
  };
};

const setUp = () => {
  const store = createNotesStore(new Y.Doc());
  const a = store.createLeaf('book');
  const b = store.createLeaf('star');
  const write = (leaf: string, text: string) =>
    store.insertTextChunk(leaf, null, text);
  const step = (leaf: string) => () => leafUndo(store, leaf).manager.undo();
  return { store, a, b, write, step };
};

describe('leafUndo', () => {
  it('has the writing in a note back after the leaf was closed', () => {
    const { store, a, step } = setUp();
    const first = open(leafUndo(store, a), 'n', 'milk');
    first.type(' and eggs');
    first.close();

    const again = open(leafUndo(store, a), 'n', 'milk and eggs');
    expect(leafUndo(store, a).undoLatest(step(a))).toBe(true);
    expect(again.text()).toBe('milk');
    expect(leafUndo(store, a).redoLatest()).toBe(true);
    expect(again.text()).toBe('milk and eggs');
  });

  it('can redo what was undone before the leaf was closed', () => {
    const { store, a, step } = setUp();
    const first = open(leafUndo(store, a), 'n', 'milk');
    first.type('!');
    leafUndo(store, a).undoLatest(step(a));
    first.close();
    const again = open(leafUndo(store, a), 'n', 'milk');
    leafUndo(store, a).redoLatest();
    expect(again.text()).toBe('milk!');
  });

  it('leaves what was written elsewhere meanwhile', () => {
    const { store, a, step } = setUp();
    const first = open(leafUndo(store, a), 'n', 'milk');
    first.type(' and eggs');
    first.close();
    const again = open(leafUndo(store, a), 'n', '');
    again.elsewhere('Buy: ');
    leafUndo(store, a).undoLatest(step(a));
    expect(again.text()).toBe('Buy: milk');
  });

  it('takes back writing and steps in the order they were done', () => {
    const { store, a, write, step } = setUp();
    const card = write(a, 'a card');
    const leaf = leafUndo(store, a);
    const one = open(leaf, 'one', '1');
    const two = open(leaf, 'two', '2');
    one.type('x');
    store.archiveCards(a, [card]);
    two.type('y');

    leaf.undoLatest(step(a));
    expect([one.text(), two.text()]).toEqual(['1x', '2']);
    expect(store.getItem(a, card)).toBeUndefined();
    leaf.undoLatest(step(a));
    expect(store.getItem(a, card)).toBeDefined();
    expect(one.text()).toBe('1x');
    leaf.undoLatest(step(a));
    expect(one.text()).toBe('1');
    expect(leaf.undoLatest(step(a))).toBe(false);

    leaf.redoLatest();
    expect(one.text()).toBe('1x');
    leaf.redoLatest();
    expect(store.getItem(a, card)).toBeUndefined();
    leaf.redoLatest();
    expect(two.text()).toBe('2y');
  });

  it('keeps two leaves apart, also what they archive', () => {
    const { store, a, b, write, step } = setUp();
    const inA = write(a, 'in a');
    const inB = write(b, 'in b');
    leafUndo(store, a);
    leafUndo(store, b);
    store.archiveCards(a, [inA]);
    store.archiveCards(b, [inB]);

    expect(leafUndo(store, a).undoLatest(step(a))).toBe(true);
    expect(store.getItem(a, inA)).toBeDefined();
    expect(store.getItem(b, inB)).toBeUndefined();
    expect(store.listArchive()).toHaveLength(1);
    expect(leafUndo(store, a).undoLatest(step(a))).toBe(false);

    leafUndo(store, b).undoLatest(step(b));
    expect(store.getItem(b, inB)).toBeDefined();
    expect(store.listArchive()).toHaveLength(0);
  });

  it('does not bring back what has left the archive', () => {
    const { store, a, write, step } = setUp();
    const gone = write(a, 'deleted for good');
    const back = write(a, 'put back');
    leafUndo(store, a);
    store.deleteArchived(store.archiveCards(a, [gone])!);
    expect(leafUndo(store, a).undoLatest(step(a))).toBe(false);
    expect(store.getItem(a, gone)).toBeUndefined();

    store.restoreCards(store.archiveCards(a, [back])!, a);
    expect(leafUndo(store, a).undoLatest(step(a))).toBe(false);
    expect(store.chunkOrder(a).filter((id) => id === back)).toHaveLength(1);
  });
});
