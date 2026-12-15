import { useEffect, useRef } from 'react';

import { soleLink } from '@/notes/links';

/**
 * A link, and nothing else, pasted into a text field. `onLink` says whether
 * it took it; otherwise it goes into the text like any paste.
 */
export function usePasteLink(
  onLink: (link: string, field: HTMLTextAreaElement) => boolean
): void {
  const handler = useRef(onLink);
  useEffect(() => {
    handler.current = onLink;
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!(e.target instanceof HTMLTextAreaElement)) return;
      if (e.clipboardData?.files.length) return;
      const text = e.clipboardData?.getData('text/plain').trim() ?? '';
      if (soleLink(text) && handler.current(text, e.target)) e.preventDefault();
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
