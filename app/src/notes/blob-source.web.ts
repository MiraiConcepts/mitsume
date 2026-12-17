import { blobsBaseUrl } from '@/config';

import { getBlob, putBlob } from './blob-cache.web';

/**
 * Read path for rendering: local cache first, then the blob server (the
 * response is written back so the image works offline afterwards). Object
 * URLs are refcounted per hash — items pasted twice share one URL. One that
 * nothing shows any more is kept, so going back to a leaf has its photos there
 * at once, until there are more than MOST_UNUSED of those.
 */

const MOST_UNUSED = 300;

/** The ones let go of longest ago come first. */
const urls = new Map<string, { url: string; refs: number }>();

/** A blob's URL if it has one already. */
export const readyBlobUrl = (hash: string): string | null =>
  urls.get(hash)?.url ?? null;

/** A blob's bytes, cached or from the server; null when neither has it. */
export async function readBlob(hash: string): Promise<Blob | null> {
  const record = await getBlob(hash);
  if (record) return record.blob;
  const base = blobsBaseUrl();
  if (!base) return null;
  const res = await fetch(`${base}${hash}`);
  if (!res.ok) return null;
  const blob = await res.blob();
  await putBlob(hash, blob, true); // came FROM the server — not pending
  return blob;
}

export async function acquireBlobUrl(hash: string): Promise<string | null> {
  const cached = urls.get(hash);
  if (cached) {
    cached.refs += 1;
    return cached.url;
  }
  const blob = await readBlob(hash);
  if (!blob) return null;
  // Another acquire may have won while we awaited — share its URL.
  const raced = urls.get(hash);
  if (raced) {
    raced.refs += 1;
    return raced.url;
  }
  const url = URL.createObjectURL(blob);
  urls.set(hash, { url, refs: 1 });
  return url;
}

export function releaseBlobUrl(hash: string): void {
  const entry = urls.get(hash);
  if (!entry) return;
  entry.refs -= 1;
  if (entry.refs > 0) return;
  urls.delete(hash);
  urls.set(hash, entry);
  const unused = [...urls].filter(([, { refs }]) => refs <= 0);
  for (const [old, { url }] of unused.slice(0, -MOST_UNUSED)) {
    URL.revokeObjectURL(url);
    urls.delete(old);
  }
}
