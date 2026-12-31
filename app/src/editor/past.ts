import {
  history,
  historyField,
  redoDepth,
  undoDepth,
} from '@codemirror/commands';

import type { EditorState, Extension } from '@codemirror/state';

/** What an editor that goes leaves for the next one of the same note. */
export type Past = {
  doc: string;
  selection: { anchor: number; head: number };
  history: unknown;
  done: number[];
  undone: number[];
};

/**
 * When each thing an editor can undo, and redo, was written: its own history
 * doesn't say, and other notes have theirs.
 */
export class Times {
  constructor(
    private readonly now: () => number,
    private done: number[] = [],
    private undone: number[] = []
  ) {}

  /** The text has just been changed by you, undo and redo included. */
  changed(before: EditorState, after: EditorState) {
    const undos = undoDepth(after);
    const redos = redoDepth(after);
    const undid = redos > redoDepth(before);
    this.done.length = Math.min(this.done.length, undos);
    this.undone.length = Math.min(this.undone.length, redos);
    if (undid) this.undone[redos - 1] = this.now();
    else if (undos > 0) this.done[undos - 1] = this.now();
  }

  lastDone(state: EditorState): number | null {
    const undos = undoDepth(state);
    return undos > 0 ? (this.done.slice(0, undos).at(-1) ?? 0) : null;
  }

  lastUndone(state: EditorState): number | null {
    const redos = redoDepth(state);
    return redos > 0 ? (this.undone.slice(0, redos).at(-1) ?? 0) : null;
  }

  clear() {
    this.done = [];
    this.undone = [];
  }

  /** Null with nothing to undo or redo. */
  past(state: EditorState): Past | null {
    if (undoDepth(state) === 0 && redoDepth(state) === 0) return null;
    const { anchor, head } = state.selection.main;
    return {
      doc: state.doc.toString(),
      selection: { anchor, head },
      history: state.field(historyField),
      done: [...this.done],
      undone: [...this.undone],
    };
  }
}

/** The undo history, going on from a past one. */
export const historyFrom = (past: Past | null): Extension =>
  past ? [historyField.init(() => past.history), history()] : history();
