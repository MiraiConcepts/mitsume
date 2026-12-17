import { blobsBaseUrl } from '@/config';

import { getBlob } from './blob-cache';

/**
 * Native twin of blob-source.web.ts: a photo added here shows from its own
 * file, so also offline; others expo-image loads (and disk-caches) straight
 * from the server URL. That needs EXPO_PUBLIC_BLOBS_URL baked into the build.
 */

const ready = new Map<string, string>();

/** Where a blob was last found, to show it from at once. */
export const readyBlobUrl = (hash: string): string | null =>
  ready.get(hash) ?? null;

export async function acquireBlobUrl(hash: string): Promise<string | null> {
  const file = await getBlob(hash);
  const base = blobsBaseUrl();
  const url = file?.uri ?? (base ? `${base}${hash}` : null);
  if (url) ready.set(hash, url);
  return url;
}

export function releaseBlobUrl(_hash: string): void {}
