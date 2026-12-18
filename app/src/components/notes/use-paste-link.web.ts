import { useEffect, useRef } from 'react';

import { fieldOf } from '@/editor/field';
import { linksIn } from '@/notes/links';

import type { PastedInto } from './use-paste-link';

/**
 * Links, and nothing else, pasted into a text field. `onLinks` says whether it
 * took them; otherwise they go into the text like any paste.
 */
export function usePasteLinks(
  onLinks: (links: string[], field: PastedInto) => boolean
): void {
  const handler = useRef(onLinks);
  useEffect(() => {
    handler.current = onLinks;
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const field = fieldOf(e.target);
      if (!field) return;
      if (e.clipboardData?.files.length) return;
      const links = linksIn(e.clipboardData?.getData('text/plain') ?? '');
      if (!links || !handler.current(links, field)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // On the way down, before the editor takes the paste as text.
    document.addEventListener('paste', onPaste, true);
    return () => document.removeEventListener('paste', onPaste, true);
  }, []);
}
