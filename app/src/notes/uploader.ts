import { UploadType } from 'expo-file-system';
import { AppState } from 'react-native';

import { getBlob } from './blob-cache';
import { createDrain } from './upload-queue';

/**
 * Native twin of uploader.web.ts. Triggers: start, coming back to the app,
 * after each photo added, and a slow interval. The bytes go straight from
 * the file, as a photo's original can be large.
 */

let started = false;

/** Push every pending blob to the server; safe to call at any time. */
export const drainUploads = createDrain(async (hash, url) => {
  const file = await getBlob(hash);
  if (!file) return null; // deleted meanwhile
  const { size } = file;
  const { status } = await file.upload(url, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
  });
  if (status < 200 || status >= 300) throw new Error(`PUT ${status}`);
  return size;
});

/** Install drain triggers (idempotent) and kick an initial drain. */
export function startUploader(): void {
  if (started) return;
  started = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void drainUploads();
  });
  setInterval(() => void drainUploads(), 60_000);
  void drainUploads();
}
