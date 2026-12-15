import type { IngestedImage } from '@/notes/types';

export type PasteScope = 'page' | 'text';

/** Puts pasted photos somewhere, once they are ready. */
export type PlacePhotos = (images: IngestedImage[]) => void;

/** Native twin of use-paste.web.ts: clipboard image paste is web-only in V1. */
export function usePasteImages(
  _begin: () => PlacePhotos | null,
  _scope: PasteScope = 'page'
): void {}
