import type { ImageItem } from './types';

/** On web, Copy and Save are the ways out. */
export const canShare = false;

export const sharePhoto = (_item: ImageItem): Promise<void> =>
  Promise.reject(new Error('not on web'));
