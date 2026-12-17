import { readBlob } from './blob-source.web';
import { rememberCopied } from './copied-image';
import { isAnimated } from './ingest-plan';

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
async function load(item: ImageItem): Promise<Blob> {
  const original = await readBlob(item.originalHash).catch(() => null);
  const blob = original ?? (await readBlob(item.displayHash));
  if (!blob) throw new Error('image unavailable');
  return blob;
}

/** The picture itself as a web page has it: some apps then keep it moving. */
async function asHtml(blob: Blob): Promise<Blob> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return new Blob([`<img src="${url}">`], { type: 'text/html' });
}

/**
 * Puts an image on the clipboard at full size. The clipboard gets a promise
 * rather than the bytes, so the write starts within the keystroke that
 * allows it however long the image takes to load. Browsers take a PNG and no
 * other picture: says whether that left a moving one still.
 */
export async function copyImage(item: ImageItem): Promise<{ still: boolean }> {
  const loaded = load(item);
  const png = loaded.then(asPng);
  // Decided now, as the write can't wait to hear what is in the file.
  const gif = item.originalMime === 'image/gif';
  await navigator.clipboard.write([
    new ClipboardItem({
      'image/png': png,
      ...(gif && { 'text/html': loaded.then(asHtml) }),
    }),
  ]);
  await rememberCopied(item, await png);
  const bytes = new Uint8Array(await (await loaded).arrayBuffer());
  return { still: isAnimated(bytes) };
}
