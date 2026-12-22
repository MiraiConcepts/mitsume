import { useEffect, useRef } from 'react';

import { isComposing, modalOpen } from '@/utils/keys';

/**
 * Keys pressed while a block of the notes is selected, when no field has the
 * caret to take them. `onKey` says whether it handled one, which then goes no
 * further. Caught on the way down, before the canvas's own shortcuts.
 */
export function useBlockKeys(
  active: boolean,
  onKey: (e: KeyboardEvent) => boolean
): void {
  const handler = useRef(onKey);
  useEffect(() => {
    handler.current = onKey;
  });
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // Focus anywhere else (a field, a button, a dialog) has the keys.
      const focused = document.activeElement;
      if (focused && focused !== document.body) return;
      if (modalOpen() || isComposing(e) || !handler.current(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [active]);
}
