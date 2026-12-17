import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { putPending } from './blob-cache';
import { MOST_BYTES, TooBigError, fileFields } from './files';
import { DISPLAY_WEBP_QUALITY, isAnimated, renditionPlan } from './ingest-plan';
import { drainUploads } from './uploader';

import type { IngestedImage } from './types';
import type { DocumentPickerAsset } from 'expo-document-picker';
import type { ImagePickerAsset } from 'expo-image-picker';

async function sha256Hex(file: File): Promise<string> {
  const hash = await digest(CryptoDigestAlgorithm.SHA256, await file.bytes());
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Native twin of ingest.web.ts's pipeline, for a photo from the picker or the
 * camera: the picker's copy becomes the original, a smaller one is made to
 * show unless it is small already, and both wait here to be uploaded.
 */
export async function ingestPicked({
  uri,
  width,
  height,
  mimeType,
}: ImagePickerAsset): Promise<IngestedImage> {
  const original = new File(uri);
  const originalMime = mimeType ?? 'image/jpeg';
  const originalSize = original.size;
  const plan = renditionPlan(
    width,
    height,
    originalMime,
    originalSize,
    isAnimated(await original.bytes())
  );
  const copy = plan.reencode
    ? await (
        await ImageManipulator.manipulate(uri)
          .resize({ width: plan.w, height: plan.h })
          .renderAsync()
      ).saveAsync({ format: SaveFormat.WEBP, compress: DISPLAY_WEBP_QUALITY })
    : null;

  const originalHash = await sha256Hex(original);
  const display = copy && new File(copy.uri);
  const displayHash = display ? await sha256Hex(display) : originalHash;
  await putPending(originalHash, original, display !== null);
  if (display) await putPending(displayHash, display, false);
  void drainUploads();

  return {
    displayHash,
    displayMime: copy ? 'image/webp' : originalMime,
    displayW: copy?.width ?? width,
    displayH: copy?.height ?? height,
    originalHash,
    originalMime,
    originalSize,
  };
}

/**
 * Whatever the file picker gave: a picture becomes a photo; any other file is
 * stored as it is, for a card with its name. That stays here once uploaded,
 * so it opens offline too.
 */
export async function ingestDocument({
  uri,
  name,
  mimeType,
}: DocumentPickerAsset): Promise<IngestedImage> {
  if (mimeType?.startsWith('image/')) {
    // One Android can't draw (an SVG, say) is a file like any other.
    const drawn = await ImageManipulator.manipulate(uri)
      .renderAsync()
      .catch(() => null);
    if (drawn) {
      const { width, height } = drawn;
      drawn.release();
      return ingestPicked({ uri, width, height, mimeType });
    }
  }
  const file = new File(uri);
  const { size } = file;
  if (size > MOST_BYTES) {
    file.delete();
    throw new TooBigError();
  }
  const hash = await sha256Hex(file);
  await putPending(hash, file, false);
  void drainUploads();
  return fileFields(hash, name, mimeType, size);
}
