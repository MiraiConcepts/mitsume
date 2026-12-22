import { useEffect } from 'react';

import { letterOf, modalOpen } from '@/utils/keys';

import { isEditable } from './is-editable';

export type CanvasHotkeys = {
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

/**
 * Canvas keyboard shortcuts (document-level, web only): Delete/Backspace
 * removes the selection; mod+Z / mod+shift+Z (or ctrl+Y) undo/redo. Skips
 * events aimed at a text field, and all of them behind an open menu.
 */
export function useCanvasHotkeys(hotkeys: CanvasHotkeys): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target) || modalOpen()) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        hotkeys.onDelete();
        return;
      }
      const letter = letterOf(e);
      if ((e.metaKey || e.ctrlKey) && letter === 'z') {
        e.preventDefault();
        if (e.shiftKey) hotkeys.onRedo();
        else hotkeys.onUndo();
      } else if (e.ctrlKey && !e.metaKey && !e.altKey && letter === 'y') {
        // As Windows has it, and the notes do.
        e.preventDefault();
        hotkeys.onRedo();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hotkeys]);
}
