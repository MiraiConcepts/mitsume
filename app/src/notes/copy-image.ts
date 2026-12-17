import { setImageAsync } from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';

import { blobsBaseUrl } from '@/config';

import { getBlob } from './blob-cache';

import type { ImageItem } from './types';

/**
 * Native twin of copy-image.web.ts. It takes the display copy: the clipboard
 * gets it through memory, where a phone's original is too much.
 */
export async function copyImage(item: ImageItem): Promise<void> {
  const hash = item.displayHash;
  const kept = await getBlob(hash);
  if (kept) return setImageAsync(await kept.base64());
  const base = blobsBaseUrl();
  if (!base) throw new Error('image unavailable');
  const fetched = new File(Paths.cache, `copy-${hash}`);
  await File.downloadFileAsync(`${base}${hash}`, fetched, { idempotent: true });
  try {
    await setImageAsync(await fetched.base64());
  } finally {
    fetched.delete();
  }
}
