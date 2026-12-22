import { useEffect, useRef } from 'react';

import { fieldOf } from '@/editor/field';
import { isComposing, letterOf, modalOpen } from '@/utils/keys';

import { isEditable } from './is-editable';

import type { NoteField } from '@/editor/field';
import type { Half, SelectAll } from './use-select-all';

export type { Half, SelectAll };

/** The notes' element, so a key or press in them can be told from others. */
export const NOTES_ID = 'mitsume-notes';

const halfOf = (target: EventTarget | null): Half =>
  target instanceof Element && target.closest(`#${NOTES_ID}`)
    ? 'notes'
    : 'canvas';

/**
 * mod+A: the text of the note you are typing in, and pressed again (or with
 * nothing in it to select) the section it is in; on the canvas, every card.
 * Then Backspace deletes them, mod+C copies their text, mod+X does both, and
 * any press, Esc or writing lets go. Ctrl works on a Mac too, in place of its jump to the line's start.
 */
export function useSelectAll(options: SelectAll): void {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    // The note that had the caret when its section was selected.
    let from: NoteField | null = null;
    const onKeyDown = (e: KeyboardEvent) => {
      const { all, current, onSelect, onDelete, onCopy, onCut } =
        latest.current;
      // A dialog has the keys to itself.
      if (isComposing(e) || modalOpen()) return;
      const key = letterOf(e);
      const mod = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey;
      const field = fieldOf(e.target);
      // A field that is no note, as a section's title, has its own mod+A.
      if (!field && isEditable(e.target)) return;
      const take = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (mod && key === 'a') {
        take();
        if (all || e.repeat) return;
        if (
          field?.value &&
          field.selectionEnd - field.selectionStart < field.value.length
        )
          return field.select();
        const half = field ? halfOf(e.target) : current();
        onSelect(half);
        from = field;
        return field?.blur();
      }
      if (!all || field) return;
      if (mod && key === 'c') {
        take();
        if (!e.repeat) onCopy(all);
      } else if (mod && key === 'x') {
        take();
        if (!e.repeat) onCut(all);
      } else if (key === 'backspace' || key === 'delete') {
        take();
        if (!e.repeat) onDelete(all);
      } else if (key === 'escape' || key.startsWith('arrow')) {
        take();
        onSelect(null);
      } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
        // Writing goes on at the end of the note you were in: a section is
        // too much to lose to one key. The letter goes where the caret now is.
        onSelect(null);
        if (all !== 'notes' || !from?.view?.dom.isConnected) return;
        from.setSelectionRange(from.value.length);
        from.focus();
      }
    };
    const onPress = () => {
      if (latest.current.all) latest.current.onSelect(null);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, []);
}
