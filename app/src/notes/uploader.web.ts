import { getBlob } from './blob-cache.web';
import { createDrain } from './upload-queue';

/**
 * Foreground upload drain — no service worker by design (Background Sync is
 * Chromium-only). Triggers: uploader start, the `online` event (a hint, never
 * a gate — fetch outcome is the truth), tab becoming visible, after each
 * paste, and a slow interval. What it does is in upload-queue.ts.
 */

let started = false;

/** Push every pending blob to the server; safe to call at any time. */
export const drainUploads = createDrain(async (hash, url) => {
  const record = await getBlob(hash);
  if (!record) return null; // deleted meanwhile
  const put = await fetch(url, { method: 'PUT', body: record.blob });
  if (!put.ok) throw new Error(`PUT ${put.status}`);
  return record.blob.size;
});

/** Install drain triggers (idempotent) and kick an initial drain. */
export function startUploader(): void {
  if (started) return;
  started = true;
  window.addEventListener('online', () => void drainUploads());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void drainUploads();
  });
  setInterval(() => void drainUploads(), 60_000);
  void drainUploads();
}
