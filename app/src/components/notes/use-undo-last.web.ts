import { useEffect } from 'react';

import type { RefObject } from 'react';

/**
 * mod+Z right after a step that offers Undo (a card deleted, photos pasted)
 * takes it back, even with the caret in a text field, whose own undo knows
 * nothing of it. Once you type, the key is the field's again.
 */
export function useUndoLast(
  last: RefObject<{ undo: () => void } | null>
): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!last.current || !(e.metaKey || e.ctrlKey)) return;
      if (e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      e.stopPropagation();
      last.current.undo();
    };
    // The toast stays: its Undo says what it's for.
    const onInput = () => {
      last.current = null;
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('input', onInput, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('input', onInput, true);
    };
  }, [last]);
}
