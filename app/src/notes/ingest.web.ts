import { MOST_BYTES, TooBigError, fileFields } from './files';
import { DISPLAY_WEBP_QUALITY, isAnimated, renditionPlan } from './ingest-plan';
import { putBlob } from './blob-cache.web';
import { pastedCopy } from './copied-image';
import { drainUploads } from './uploader';

import type { IngestedImage } from './types';
import type { DocumentPickerAsset } from 'expo-document-picker';
import type { ImagePickerAsset } from 'expo-image-picker';

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await blob.arrayBuffer()
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Paste pipeline: hash + store the untouched original, derive a display
 * rendition (downscaled WebP unless the original is already small — see
 * ingest-plan), store both locally as pending-upload, kick the uploader.
 */
export async function ingestImage(file: Blob): Promise<IngestedImage> {
  const originalMime = file.type || 'application/octet-stream';
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;

  let display = file;
  let displayW = width;
  let displayH = height;
  const animated = isAnimated(new Uint8Array(await file.arrayBuffer()));
  const plan = renditionPlan(width, height, originalMime, file.size, animated);
  if (plan.reencode) {
    const canvas = new OffscreenCanvas(plan.w, plan.h);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(bitmap, 0, 0, plan.w, plan.h);
      // Safari may answer with PNG instead of WebP — trust the result's type.
      display = await canvas.convertToBlob({
        type: 'image/webp',
        quality: DISPLAY_WEBP_QUALITY,
      });
      displayW = plan.w;
      displayH = plan.h;
    }
  }
  bitmap.close();

  const originalHash = await sha256Hex(file);
  const displayHash =
    display === file ? originalHash : await sha256Hex(display);

  await putBlob(originalHash, file, false);
  if (displayHash !== originalHash) await putBlob(displayHash, display, false);
  void drainUploads();

  return {
    displayHash,
    displayMime: display.type || originalMime,
    displayW,
    displayH,
    originalHash,
    originalMime,
    originalSize: file.size,
  };
}

/** The same for a photo from the picker, which on web is a file. */
export async function ingestPicked(
  asset: ImagePickerAsset
): Promise<IngestedImage> {
  if (!asset.file) throw new Error('the picker gave no file');
  return ingestImage(asset.file);
}

/** A picture becomes a photo; any other file is kept as it is. */
export async function ingestFile(file: File): Promise<IngestedImage> {
  if (file.type.startsWith('image/'))
    return (await pastedCopy(file).catch(() => null)) ?? ingestImage(file);
  if (file.size > MOST_BYTES) throw new TooBigError();
  const hash = await sha256Hex(file);
  await putBlob(hash, file, false);
  void drainUploads();
  return fileFields(hash, file.name, file.type, file.size);
}

/** The same for one from the picker, which on web is a file. */
export async function ingestDocument(
  asset: DocumentPickerAsset
): Promise<IngestedImage> {
  if (!asset.file) throw new Error('the picker gave no file');
  return ingestFile(asset.file);
}
