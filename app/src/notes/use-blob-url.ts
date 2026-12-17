import { useEffect, useState } from 'react';

import { acquireBlobUrl, readyBlobUrl, releaseBlobUrl } from './blob-source';

/** How long to wait before looking again for a blob that isn't there yet. */
const RETRY_MS = 2_000;
const RETRY_MOST_MS = 60_000;

/**
 * Resolve a blob hash to a renderable image URI (object URL on web, direct
 * server URL on native). Null while loading or when the blob is unavailable
 * (the item renders a placeholder): notes sync faster than photos upload, so
 * one just added elsewhere can be a moment behind, and is asked for again.
 * One shown before is there from the first frame.
 * Acquire/release are balanced across mount, unmount, and late resolution
 * after unmount.
 */
export function useBlobUrl(hash: string): string | null {
  const [url, setUrl] = useState(() => readyBlobUrl(hash));
  useEffect(() => {
    let live = true;
    let acquired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async (wait: number) => {
      // Offline is the same as not there yet.
      const resolved = await acquireBlobUrl(hash).catch(() => null);
      if (!live) {
        if (resolved) releaseBlobUrl(hash);
        return;
      }
      acquired = resolved !== null;
      setUrl(resolved);
      if (!resolved)
        timer = setTimeout(
          () => void load(Math.min(wait * 2, RETRY_MOST_MS)),
          wait
        );
    };
    void load(RETRY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      if (acquired) releaseBlobUrl(hash);
    };
  }, [hash]);
  return url;
}
