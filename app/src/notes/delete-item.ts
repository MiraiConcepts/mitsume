import { blobsBaseUrl } from '@/config';

import { getBlob, removeBlob, trashedHashes } from './blob-cache';
import { isTextItem } from './types';
import { drainUploads } from './uploader';

import type { NotesStore } from './store';

/**
 * Delete a card — and so its chunk in the notes — AND, for an image, its
 * bytes (user decision: deletion removes the image from browser cache and
 * server). Bytes only go when no other item
 * references the hash. Locally the blob moves to the session trash so ctrl+Z
 * can restore and re-upload it; the server DELETE is best-effort (offline
 * deletes may orphan server bytes — accepted for V1).
 */
export async function deleteItemWithBlobs(
  store: NotesStore,
  canvasId: string,
  itemId: string
): Promise<void> {
  const item = store.getItem(canvasId, itemId);
  if (!item) return;
  store.deleteItem(canvasId, itemId);
  if (!isTextItem(item))
    await dropUnreferencedBlobs(store, [item.displayHash, item.originalHash]);
}

/** Delete these notes, with their cards and the bytes of their images. */
export async function deleteNotesWithBlobs(
  store: NotesStore,
  leafId: string,
  ids: readonly string[]
): Promise<void> {
  await dropUnreferencedBlobs(store, store.deleteNotes(leafId, ids));
}

/** Delete every card of a leaf, and the bytes of its images. */
export async function deleteCardsWithBlobs(
  store: NotesStore,
  leafId: string
): Promise<void> {
  await dropUnreferencedBlobs(store, store.deleteCards(leafId));
}

/**
 * Delete a whole leaf — notepad, canvas items and the bytes of every image
 * no other leaf still uses. Same blob rules as a single item.
 */
export async function deleteLeafWithBlobs(
  store: NotesStore,
  leafId: string
): Promise<void> {
  await dropUnreferencedBlobs(store, store.deleteLeaf(leafId));
}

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
