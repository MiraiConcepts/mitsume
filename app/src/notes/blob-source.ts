import { blobsBaseUrl } from '@/config';

import { getBlob } from './blob-cache';

/**
 * Native twin of blob-source.web.ts: a photo added here shows from its own
 * file, so also offline; others expo-image loads (and disk-caches) straight
 * from the server URL. That needs EXPO_PUBLIC_BLOBS_URL baked into the build.
 */

export async function acquireBlobUrl(hash: string): Promise<string | null> {
  const file = await getBlob(hash);
  if (file) return file.uri;
  const base = blobsBaseUrl();
  return base ? `${base}${hash}` : null;
}

export function releaseBlobUrl(_hash: string): void {}
