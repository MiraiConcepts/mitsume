import { blobsBaseUrl } from '@/config';

import { downloadBlob, getBlob } from './blob-cache';

/**
 * Native twin of blob-source.web.ts: a photo stored here shows from its file,
 * so also offline; one that isn't yet (see keep-blobs.ts) expo-image loads
 * straight from the server URL. That needs EXPO_PUBLIC_BLOBS_URL baked into the build.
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

export async function primeBlobs(hashes: readonly string[]): Promise<void> {
  for (const hash of hashes) {
    const file = await getBlob(hash);
    if (file) ready.set(hash, file.uri);
  }
}

/** Stores a blob on this device; fails if the server can't give it. */
export async function keepBlob(hash: string): Promise<boolean> {
  if (await getBlob(hash)) return true;
  const base = blobsBaseUrl();
  if (!base) return false;
  await downloadBlob(hash, `${base}${hash}`);
  return true;
}

export function releaseBlobUrl(_hash: string): void {}
