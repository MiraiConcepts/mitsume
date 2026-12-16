import { Directory, File, Paths } from 'expo-file-system';

import { LOCAL_STORE, blobsBaseUrl } from '@/config';

/**
 * Native twin of blob-cache.web.ts: photos added on this device, as files
 * named by SHA-256 in the app's own storage. An empty `<hash>.pending` beside
 * one says it has yet to reach the server, so the queue outlives the app.
 * Once there, the display copy stays, to show offline; the full-size original
 * goes, as only the server needs it. Photos from elsewhere are not kept here:
 * expo-image loads them from the server (see blob-source.ts).
 */

const PENDING = '.pending';
/** Marks an original, whose file goes once it is on the server. */
const ORIGINAL = '.original';

/** A folder, made if it isn't there yet. */
const folder = (parent: Directory, name: string): Directory => {
  const dir = new Directory(parent, name);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};
const blobs = () => folder(Paths.document, `${LOCAL_STORE}-blobs`);
const fileOf = (hash: string, ending = '') =>
  new File(blobs(), `${hash}${ending}`);
const drop = (file: File) => {
  if (file.exists) file.delete();
};

/**
 * Deleted blobs, until the app next starts: undo can bring them back, though
 * their bytes are gone from the server by then.
 */
const trash = new Map<string, File>();
let emptied = false;
const trashed = (hash: string): File => {
  const name = `${LOCAL_STORE}-trash`;
  if (!emptied) folder(Paths.cache, name).delete();
  emptied = true;
  return new File(folder(Paths.cache, name), hash);
};

/** Takes `file` in as this blob, to be uploaded. The file moves. */
export async function putPending(
  hash: string,
  file: File,
  original: boolean
): Promise<void> {
  const stored = fileOf(hash);
  if (stored.exists) drop(file);
  else await file.move(stored);
  // Last: what is marked is whole.
  if (original) fileOf(hash, ORIGINAL).write('');
  fileOf(hash, PENDING).write('');
}

/** A blob kept here; one in the trash comes back, to be uploaded again. */
export async function getBlob(hash: string): Promise<File | undefined> {
  const stored = fileOf(hash);
  if (stored.exists) return stored;
  const deleted = trash.get(hash);
  if (!deleted?.exists) return undefined;
  trash.delete(hash);
  await putPending(hash, deleted, false);
  return fileOf(hash);
}

export async function markUploaded(hash: string): Promise<void> {
  drop(fileOf(hash, PENDING));
  const original = fileOf(hash, ORIGINAL);
  if (!original.exists) return;
  drop(fileOf(hash));
  original.delete();
}

/**
 * Moves a blob into the trash, fetching it first if only the server has it:
 * it is about to go from there too.
 */
export async function removeBlob(hash: string): Promise<void> {
  const stored = fileOf(hash);
  const base = blobsBaseUrl();
  drop(trashed(hash));
  if (stored.exists) await stored.move(trashed(hash));
  else if (base)
    await File.downloadFileAsync(`${base}${hash}`, trashed(hash)).catch(
      // Offline, the server keeps its copy too.
      () => {}
    );
  drop(fileOf(hash, PENDING));
  drop(fileOf(hash, ORIGINAL));
  if (trashed(hash).exists) trash.set(hash, trashed(hash));
}

/** Hashes of the deleted blobs that could still be brought back. */
export const trashedHashes = (): string[] => [...trash.keys()];

/** Hashes still waiting to reach the server. */
export async function pendingHashes(): Promise<string[]> {
  return blobs()
    .list()
    .filter((entry) => entry.name.endsWith(PENDING))
    .map((entry) => entry.name.slice(0, -PENDING.length));
}

/** The app's own storage already is. */
export function requestDurableStorage(): void {}
