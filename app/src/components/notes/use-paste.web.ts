import { useEffect } from 'react';

import { ingestFile } from '@/notes/ingest.web';

import { isEditable } from './is-editable';
import { placeReady } from './place-ready';

import type { PasteScope, PlacePhotos } from './use-paste';

export type { PasteScope, PlacePhotos };

const filesOn = (clipboard: DataTransfer | null): File[] => {
  const files = [...(clipboard?.files ?? [])];
  if (files.length > 0) return files;
  // Chromium sometimes has photos only here.
  return [...(clipboard?.items ?? [])]
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file) => file !== null);
};

/**
 * Document-level paste listener: image files run through the ingest pipeline
 * (hash + display rendition + upload queue), any other file is attached as it
 * is, and what is neither is silently ignored. Which pastes it takes: 'page' = anywhere EXCEPT a
 * text field, 'text' = only inside one.
 *
 * `begin` is asked at the keystroke, so the photos go where you were even if
 * you have moved on by the time they're ready; null says the paste isn't
 * this listener's. What it returns gets all of them at once, in order. Must
 * be referentially stable. Paste events need no clipboard permission — the
 * keystroke IS the user grant.
 */
export function usePasteImages(
  begin: () => PlacePhotos | null,
  scope: PasteScope = 'page'
): void {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(e.target) !== (scope === 'text')) return;
      const files = filesOn(e.clipboardData);
      const place = files.length > 0 ? begin() : null;
      if (!place) return;
      e.preventDefault();
      // Not for the editor too, which would write what the photo is called.
      e.stopPropagation();
      void placeReady(place, files, ingestFile);
    };
    // On the way down: an editor takes a paste for itself.
    document.addEventListener('paste', onPaste, true);
    return () => document.removeEventListener('paste', onPaste, true);
  }, [begin, scope]);
}
