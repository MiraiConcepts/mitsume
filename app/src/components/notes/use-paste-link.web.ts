import { useEffect, useRef } from 'react';

import { linksIn } from '@/notes/links';

/**
 * Links, and nothing else, pasted into a text field. `onLinks` says whether it
 * took them; otherwise they go into the text like any paste.
 */
export function usePasteLinks(
  onLinks: (links: string[], field: HTMLTextAreaElement) => boolean
): void {
  const handler = useRef(onLinks);
  useEffect(() => {
    handler.current = onLinks;
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!(e.target instanceof HTMLTextAreaElement)) return;
      if (e.clipboardData?.files.length) return;
      const links = linksIn(e.clipboardData?.getData('text/plain') ?? '');
      if (links && handler.current(links, e.target)) e.preventDefault();
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
