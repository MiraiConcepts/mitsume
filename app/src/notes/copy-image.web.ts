import { readBlob } from './blob-source.web';

import type { ImageItem } from './types';

/** PNG is the one image type every browser lets a page put on the clipboard. */
async function asPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/png' });
}

/** The untouched original, or the display copy when that can't be had. */
async function loadPng(item: ImageItem): Promise<Blob> {
  const original = await readBlob(item.originalHash).catch(() => null);
  const blob = original ?? (await readBlob(item.displayHash));
  if (!blob) throw new Error('image unavailable');
  return asPng(blob);
}

/**
 * Puts an image on the clipboard at full size. The clipboard gets a promise
 * rather than the bytes, so the write starts within the keystroke that
 * allows it however long the image takes to load.
 */
export async function copyImage(item: ImageItem): Promise<void> {
  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': loadPng(item) }),
  ]);
}
