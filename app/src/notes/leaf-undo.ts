import type { Broken, Joined, NotesStore } from './store';
import type * as Y from 'yjs';

/** On an undo step: when it was made, by the leaf's clock. */
const AT = 'at';

/** The writing in one note that is on the page: its editor's own undo. */
export type Writing = {
  /** When what undo would take back was written, or null with nothing to. */
  lastDone: () => number | null;
  /** The same for redo: when it was undone. */
  lastUndone: () => number | null;
  undo: () => boolean;
  redo: () => boolean;
};

/**
 * All that can be undone in a leaf, kept until the app closes: going to
 * another leaf and back leaves it as it was. The steps with its cards are in
 * the `manager`; the writing in a note is its editor's to undo, which hands
 * its past in here when it goes (`put`) and has it back (`take`).
 */
export class LeafUndo {
  /** How often a note was written in. */
  readonly writes = { current: 0 };
  /** The last join and break, which the notes take back themselves. */
  joined: Joined | null = null;
  broken: Broken | null = null;

  private clock = 0;
  private readonly open = new Set<Writing>();
  private readonly pasts = new Map<string, unknown>();

  constructor(readonly manager: Y.UndoManager) {
    const stamp = ({ stackItem }: { stackItem: { meta: Map<any, any> } }) =>
      void stackItem.meta.set(AT, this.tick());
    manager.on('stack-item-added', stamp);
    manager.on('stack-item-updated', stamp);
  }

  /** The time, which only says what came after what. */
  readonly tick = (): number => (this.clock += 1);

  put(noteId: string, past: unknown) {
    this.pasts.set(noteId, past);
  }

  /** Only once: from here on it is the editor's again. */
  take(noteId: string): unknown {
    const past = this.pasts.get(noteId);
    this.pasts.delete(noteId);
    return past;
  }

  /** A note is on the page; call what it returns when it no longer is. */
  register(writing: Writing): () => void {
    this.open.add(writing);
    return () => void this.open.delete(writing);
  }

  keepBreaks(joined: Joined | null, broken: Broken | null) {
    this.joined = joined;
    this.broken = broken;
  }

  /**
   * Takes back what was done last, in whichever note or with the cards (by
   * `undoStep`). Says whether there was anything.
   */
  undoLatest(undoStep: () => void): boolean {
    return this.latest(
      this.manager.undoStack,
      (writing) => writing.lastDone(),
      (writing) => writing.undo(),
      undoStep
    );
  }

  /** Does again what was undone last. */
  redoLatest(): boolean {
    return this.latest(
      this.manager.redoStack,
      (writing) => writing.lastUndone(),
      (writing) => writing.redo(),
      () => this.manager.redo()
    );
  }

  private latest(
    stack: Y.UndoManager['undoStack'],
    when: (writing: Writing) => number | null,
    run: (writing: Writing) => boolean,
    runStep: () => void
  ): boolean {
    const step = stack.at(-1);
    const stepAt = step ? ((step.meta.get(AT) as number) ?? 0) : -1;
    const later = [...this.open]
      .map((writing) => ({ writing, at: when(writing) ?? -1 }))
      .filter(({ at }) => at > stepAt)
      .sort((a, b) => b.at - a.at);
    for (const { writing } of later) if (run(writing)) return true;
    if (!step) return false;
    runStep();
    return true;
  }
}

const kept = new WeakMap<NotesStore, Map<string, LeafUndo>>();

/** What can be undone in this leaf: the same each time it is opened. */
export function leafUndo(store: NotesStore, leafId: string): LeafUndo {
  const all = kept.get(store) ?? new Map<string, LeafUndo>();
  kept.set(store, all);
  for (const [id, { manager }] of all)
    if (!store.leaves.has(id)) {
      manager.destroy();
      all.delete(id);
    }
  const undo = all.get(leafId) ?? new LeafUndo(store.createUndoManager(leafId));
  all.set(leafId, undo);
  return undo;
}
