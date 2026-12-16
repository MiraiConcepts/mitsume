import { blobsBaseUrl } from '@/config';

import { backoffDelayMs } from './backoff';
import { markUploaded, pendingHashes } from './blob-cache';

/** Sends a blob's bytes; resolves to how many, or null if it is gone. */
type Send = (hash: string, url: string) => Promise<number | null>;

/**
 * Returns a function that uploads every pending blob, using the platform's
 * own way to send one. Per-hash exponential backoff with jitter;
 * HEAD-then-PUT for dedup; a post-PUT HEAD length check catches webdav's
 * non-atomic truncated writes. Until one passes, its blob stays pending.
 */
export function createDrain(send: Send): () => Promise<void> {
  const backoff = new Map<string, { attempt: number; until: number }>();
  let draining = false;
  // Asked to drain while draining: something new may be waiting.
  let again = false;

  /** Upload one pending blob. Returns true when the server has it. */
  const uploadOne = async (hash: string): Promise<boolean> => {
    const base = blobsBaseUrl();
    if (!base) return false;
    const url = `${base}${hash}`;
    const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (head.ok) return true; // dedup: an identical blob already uploaded
    if (head.status !== 404) throw new Error(`HEAD ${head.status}`);
    const size = await send(hash, url);
    if (size === null) return false;
    const verify = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!verify.ok) throw new Error('blob missing after PUT');
    const length = Number(verify.headers.get('content-length'));
    if (length !== size)
      throw new Error(`truncated PUT (${length} != ${size})`);
    return true;
  };

  const drainPending = async () => {
    for (const hash of await pendingHashes()) {
      const state = backoff.get(hash);
      if (state && Date.now() < state.until) continue;
      try {
        if (await uploadOne(hash)) {
          await markUploaded(hash);
          backoff.delete(hash);
        }
      } catch {
        const attempt = (state?.attempt ?? 0) + 1;
        backoff.set(hash, {
          attempt,
          until: Date.now() + backoffDelayMs(attempt),
        });
      }
    }
  };

  return async () => {
    again = true;
    if (draining) return;
    draining = true;
    try {
      // Photos added together arrive while the first is going up.
      while (again) {
        again = false;
        await drainPending();
      }
    } finally {
      draining = false;
    }
  };
}
