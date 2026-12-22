import { useEffect, useRef } from 'react';

import { isTextItem } from '@/notes/types';
import { letterOf, modalOpen } from '@/utils/keys';

import { isEditable } from './is-editable';

import type { CanvasItem } from '@/notes/types';
import type { CardKeys } from './use-card-keys';

/**
 * mod+C with a card selected, in the notes or on the canvas, copies it, and
 * mod+S saves the photo or file on it. In a text field the keys are the
 * field's, but for mod+S: the browser would save the page.
 */
export function useCardKeys(
  selected: () => CanvasItem | null,
  keys: CardKeys
): void {
  const latest = useRef({ selected, keys });
  useEffect(() => {
    latest.current = { selected, keys };
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      const key = letterOf(e);
      if (key !== 'c' && key !== 's') return;
      if (key === 's') e.preventDefault();
      if (isEditable(e.target) || modalOpen()) return;
      const item = latest.current.selected();
      if (!item) return;
      e.preventDefault();
      if (e.repeat) return;
      const { onCopy, onSave } = latest.current.keys;
      if (key === 'c') onCopy(item);
      else if (!isTextItem(item)) onSave(item);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
