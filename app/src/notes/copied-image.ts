import { getBlob, putBlob } from './blob-cache.web';
import { drainUploads } from './uploader';

import type { ImageItem, IngestedImage } from './types';

/** The last photo copied here, to know it again when it is pasted (web). */
let copied: { image: IngestedImage; look: Look } | null = null;

/** Enough of a picture to tell it from any other. */
type Look = { w: number; h: number; small: Uint8ClampedArray };
const SMALL = 24;
/** Of 255: converted between color spaces, it can come back a shade off. */
const SHADE = 4;

async function lookOf(blob: Blob): Promise<Look | null> {
  const bitmap = await createImageBitmap(blob);
  const { width: w, height: h } = bitmap;
  const pen = new OffscreenCanvas(SMALL, SMALL).getContext('2d');
  pen?.drawImage(bitmap, 0, 0, SMALL, SMALL);
  bitmap.close();
  return pen && { w, h, small: pen.getImageData(0, 0, SMALL, SMALL).data };
}

const alike = (a: Look, b: Look): boolean =>
  a.w === b.w &&
  a.h === b.h &&
  a.small.reduce((sum, v, i) => sum + Math.abs(v - b.small[i]), 0) <
    SHADE * a.small.length;

/** `png` is what was put on the clipboard for this photo. */
export async function rememberCopied(
  { displayHash, displayMime, displayW, displayH, ...item }: ImageItem,
  png: Blob
): Promise<void> {
  const { originalHash, originalMime, originalSize } = item;
  const look = await lookOf(png);
  copied = look && {
    image: {
      displayHash,
      displayMime,
      displayW,
      displayH,
      originalHash,
      originalMime,
      originalSize,
    },
    look,
  };
}

/**
 * The photo a pasted picture was copied from, if that was here: the clipboard
 * only holds a PNG of it, a still one for a GIF, and this way nothing is lost.
 * Null for any other picture.
 */
export async function pastedCopy(file: Blob): Promise<IngestedImage | null> {
  if (!copied || file.type !== 'image/png') return null;
  const { image, look } = copied;
  const pasted = await lookOf(file);
  if (!pasted || !alike(pasted, look)) return null;
  const hashes = [...new Set([image.originalHash, image.displayHash])];
  const blobs = await Promise.all(hashes.map(getBlob));
  if (!blobs.every((record) => record !== undefined)) return null;
  // As if added now: the photo can have been deleted for good since.
  for (const [i, { blob }] of blobs.entries())
    await putBlob(hashes[i], blob, false);
  void drainUploads();
  return image;
}
