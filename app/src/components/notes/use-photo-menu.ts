import type { Half } from './use-select-all';

/** Where a photo was right-clicked, in the window. */
export type PhotoMenuAt = { id: string; half: Half; x: number; y: number };

/** Marks a card or photo as the one with this id, for usePhotoMenu. */
export const cardMark = (_id: string): object => ({});

/** Native twin of use-photo-menu.web.ts: holding is for dragging there. */
export function usePhotoMenu(_open: (at: PhotoMenuAt) => boolean): void {}
