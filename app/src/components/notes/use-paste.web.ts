import { useEffect } from 'react';

import { ingestImage } from '@/notes/ingest.web';
import { showToast } from '@/utils/toast';

import { isEditable } from './is-editable';

import type { PasteScope, PlacePhotos } from './use-paste';

export type { PasteScope, PlacePhotos };

const photosOn = (clipboard: DataTransfer | null): File[] => {
  const files = [...(clipboard?.files ?? [])].filter((f) =>
    f.type.startsWith('image/')
  );
  if (files.length > 0) return files;
  // Chromium sometimes has them only here.
  return [...(clipboard?.items ?? [])]
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file) => file !== null);
};

/**
 * Document-level paste listener: image files run through the ingest pipeline
 * (hash + display rendition + upload queue); anything else is silently
 * ignored (user decision). Which pastes it takes: 'page' = anywhere EXCEPT a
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
      const files = photosOn(e.clipboardData);
      const place = files.length > 0 ? begin() : null;
      if (!place) return;
      e.preventDefault();
      void Promise.allSettled(files.map(ingestImage)).then((results) => {
        const images = results
          .filter((result) => result.status === 'fulfilled')
          .map((result) => result.value);
        if (images.length > 0) place(images);
        const failed = files.length - images.length;
        if (failed > 0)
          showToast({
            icon: 'alert',
            message:
              failed === 1
                ? 'Couldn’t add a photo'
                : `Couldn’t add ${failed} photos`,
          });
      });
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [begin, scope]);
}
