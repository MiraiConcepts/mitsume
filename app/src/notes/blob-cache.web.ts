import { openDB, type IDBPDatabase } from 'idb';

import { LOCAL_STORE } from '@/config';

/**
 * Local blob cache + upload queue in one IndexedDB store, keyed by SHA-256.
 * `uploaded: false` IS the pending-upload queue — one store means the queue
 * and the bytes can never disagree. The server remains the source of truth;
 * this cache exists for instant rendering and offline work.
 */

export type CachedBlob = { blob: Blob; uploaded: boolean; createdAt: number };

const DB_NAME = `${LOCAL_STORE}-blobs`;
const STORE = 'blobs';

let dbPromise: Promise<IDBPDatabase> | null = null;
const db = () =>
  (dbPromise ??= openDB(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore(STORE);
    },
  }));

/**
 * Session-only copies of deleted blobs. Deleting an image removes its bytes
 * from IndexedDB and the server immediately (user decision), but ctrl+Z can
 * restore the item — reads fall through to this trash and resurrect the blob
 * as pending-upload. Closing the tab makes deletion final.
 */
const sessionTrash = new Map<string, CachedBlob>();

/** Added since the app opened: they can be here before the notes have them. */
export const addedHere = new Set<string>();

export async function putBlob(
  hash: string,
  blob: Blob,
  uploaded: boolean
): Promise<void> {
  if (!uploaded) addedHere.add(hash);
  await (
    await db()
  ).put(
    STORE,
    { blob, uploaded, createdAt: Date.now() } satisfies CachedBlob,
    hash
  );
}

/** Read a blob; a hit in the session trash resurrects it as pending-upload. */
export async function getBlob(hash: string): Promise<CachedBlob | undefined> {
  const record = (await (await db()).get(STORE, hash)) as
    | CachedBlob
    | undefined;
  if (record) return record;
  const trashed = sessionTrash.get(hash);
  if (!trashed) return undefined;
  const resurrected: CachedBlob = { ...trashed, uploaded: false };
  await putBlob(hash, resurrected.blob, false);
  // Only once it's stored: the notes and the canvas ask at the same moment,
  // and the second must find it in one place or the other.
  sessionTrash.delete(hash);
  return resurrected;
}

export async function markUploaded(hash: string): Promise<void> {
  const d = await db();
  const record = (await d.get(STORE, hash)) as CachedBlob | undefined;
  if (record && !record.uploaded)
    await d.put(STORE, { ...record, uploaded: true }, hash);
}

/** Move a blob out of the cache into the session trash (undo window). */
export async function removeBlob(hash: string): Promise<void> {
  const d = await db();
  const record = (await d.get(STORE, hash)) as CachedBlob | undefined;
  if (record) sessionTrash.set(hash, record);
  await d.delete(STORE, hash);
}

/** Hashes of the deleted blobs that could still be brought back. */
export const trashedHashes = (): string[] => [...sessionTrash.keys()];

/** Hashes of all that is stored here. */
export const storedHashes = async (): Promise<string[]> =>
  (await (await db()).getAllKeys(STORE)).map(String);

/** Deletes a blob deleted on another device; one still to upload stays. */
export async function forgetBlob(hash: string): Promise<void> {
  const tx = (await db()).transaction(STORE, 'readwrite');
  const record = (await tx.store.get(hash)) as CachedBlob | undefined;
  if (record?.uploaded) await tx.store.delete(hash);
  await tx.done;
}

/** Hashes still waiting to reach the server. */
export async function pendingHashes(): Promise<string[]> {
  const d = await db();
  const pending: string[] = [];
  let cursor = await d.transaction(STORE).store.openCursor();
  while (cursor) {
    if (!(cursor.value as CachedBlob).uploaded)
      pending.push(String(cursor.key));
    cursor = await cursor.continue();
  }
  return pending;
}

let persistRequested = false;
/** Ask the browser not to evict our storage under disk pressure (best effort). */
export function requestDurableStorage(): void {
  if (persistRequested || typeof navigator === 'undefined') return;
  persistRequested = true;
  navigator.storage
    ?.persist?.()
    .then((granted) => {
      if (!granted)
        console.warn(
          'mitsume: durable storage not granted (best-effort cache mode)'
        );
    })
    .catch(() => {});
}
