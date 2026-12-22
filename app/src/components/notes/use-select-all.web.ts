import { useEffect, useRef } from 'react';

import { fieldOf } from '@/editor/field';

import { isEditable } from './is-editable';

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
 * Then Backspace deletes them, mod+C copies their text, and any press or Esc
 * lets go. Ctrl works on a Mac too, in place of its jump to the line's start.
 */
export function useSelectAll(options: SelectAll): void {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { all, current, onSelect, onDelete, onCopy } = latest.current;
      // A dialog has the keys to itself.
      if (e.isComposing || document.querySelector('[aria-modal="true"]'))
        return;
      const key = e.key.toLowerCase();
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
        return field?.blur();
      }
      if (!all || field) return;
      if (mod && key === 'c') {
        take();
        if (!e.repeat) onCopy(all);
      } else if (key === 'backspace' || key === 'delete') {
        take();
        if (!e.repeat) onDelete(all);
      } else if (key === 'escape' || key.startsWith('arrow')) {
        take();
        onSelect(null);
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
