import { blobsBaseUrl } from '@/config';

import { getBlob, removeBlob, trashedHashes } from './blob-cache';
import { drainUploads } from './uploader';

import type { NotesStore } from './store';

/**
 * Deletes something in the archive for good, and the bytes of its photos here
 * and on the server, those that nothing else uses. The server DELETE is
 * best-effort (offline deletes may orphan server bytes — accepted for V1).
 */
export const deleteArchivedWithBlobs = (
  store: NotesStore,
  id: string
): Promise<void> => dropUnreferencedBlobs(store, store.deleteArchived(id));

/** Deletes a leaf with nothing in it: the archive is for what has. */
export const deleteLeafWithBlobs = (
  store: NotesStore,
  leafId: string
): Promise<void> => dropUnreferencedBlobs(store, store.deleteLeaf(leafId));

async function dropUnreferencedBlobs(
  store: NotesStore,
  hashes: Iterable<string>
): Promise<void> {
  const base = blobsBaseUrl();
  for (const hash of new Set(hashes)) {
    if (store.referencesToHash(hash) > 0) continue;
    await removeBlob(hash);
    // Undone while that was under way.
    if (store.referencesToHash(hash) > 0) {
      await restoreBlobs(store);
      continue;
    }
    if (base)
      void fetch(`${base}${hash}`, { method: 'DELETE' }).catch(() => {});
  }
}

/**
 * After an undo: takes the bytes of every photo that is back out of the trash
 * and uploads them again, the originals too, which nothing shows.
 */
export async function restoreBlobs(store: NotesStore): Promise<void> {
  const back = trashedHashes().filter((h) => store.referencesToHash(h) > 0);
  for (const hash of back) await getBlob(hash);
  if (back.length > 0) void drainUploads();
}
