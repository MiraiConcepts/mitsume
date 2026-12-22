import { useEffect } from 'react';

import { letterOf, modalOpen } from '@/utils/keys';

import type { RefObject } from 'react';

/** What says that a note was written in, by whichever key. */
const WRITTEN = 'mitsume-written';

/** The step last undoable is no longer what you did last. */
export const wroteNote = (): void =>
  void document.dispatchEvent(new Event(WRITTEN));

/**
 * mod+Z right after a step of the canvas's (a card archived, photos pasted)
 * takes it back, even with the caret in a text field, whose own undo knows
 * nothing of it. Once you type, the key is the field's again.
 */
export function useUndoLast(
  last: RefObject<{ undo: () => void } | null>
): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!last.current || !(e.metaKey || e.ctrlKey)) return;
      if (e.shiftKey || e.altKey || letterOf(e) !== 'z' || modalOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      last.current.undo();
    };
    const onInput = () => {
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
  }, [last]);
}
