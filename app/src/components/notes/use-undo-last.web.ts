import { useEffect } from 'react';

import { letterOf, modalOpen } from '@/utils/keys';

import { isEditable } from './is-editable';

import type { RefObject } from 'react';

/** What says that a note was written in, by whichever key. */
const WRITTEN = 'mitsume-written';

/** The step last undoable is no longer what you did last. */
export const wroteNote = (): void =>
  void document.dispatchEvent(new Event(WRITTEN));

/**
 * mod+Z right after a step of the canvas's (a card archived, photos pasted)
 * takes it back, even with the caret in a text field, whose own undo knows
 * nothing of it. Once you type, the key is the field's again; outside of any
 * it takes back the latest thing done in the leaf (`older`, which says whether
 * there was one), and mod+shift+Z or ctrl+Y does it again (`newer`).
 * `writes` counts how often you typed.
 */
export function useUndoLast(
  last: RefObject<{ undo: () => void } | null>,
  older: () => boolean,
  newer: () => boolean,
  writes: RefObject<number>
): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.altKey || modalOpen()) return;
      const letter = letterOf(e);
      const again =
        (letter === 'z' && e.shiftKey) ||
        (letter === 'y' && e.ctrlKey && !e.metaKey);
      if (again) {
        if (isEditable(e.target) || !newer()) return;
      } else if (letter !== 'z') return;
      else if (last.current) last.current.undo();
      // In a field its own typing is first: see onUndo in the notes.
      else if (isEditable(e.target) || !older()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onInput = () => {
      writes.current += 1;
      last.current = null;
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener(WRITTEN, onInput);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener(WRITTEN, onInput);
    };
  }, [last, older, newer, writes]);
}
