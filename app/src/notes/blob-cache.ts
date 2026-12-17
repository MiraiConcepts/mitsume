import { Directory, File, Paths } from 'expo-file-system';

import { LOCAL_STORE, blobsBaseUrl } from '@/config';

/**
 * Native twin of blob-cache.web.ts: files named by SHA-256 in the app's own
 * storage, which Android doesn't clear. An empty `<hash>.pending` beside one
 * says it has yet to reach the server, so the queue outlives the app. Photos
 * from elsewhere are downloaded to here as well (see keep-blobs.ts).
 */

const PENDING = '.pending';
/** Beside an original, in v0.1.8 and before, which then went once uploaded. */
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

/** Added since the app opened: they can be here before the notes have them. */
export const addedHere = new Set<string>();

/** Takes `file` in as this blob, to be uploaded. The file moves. */
export async function putPending(hash: string, file: File): Promise<void> {
  addedHere.add(hash);
  const stored = fileOf(hash);
  if (stored.exists) drop(file);
  else await file.move(stored);
  // Last: what is marked is whole.
  fileOf(hash, PENDING).write('');
}

/** Takes in a blob the server has. Only a whole one gets its name. */
export async function downloadBlob(hash: string, url: string): Promise<void> {
  const partial = new File(
    folder(Paths.cache, `${LOCAL_STORE}-downloads`),
    hash
  );
  drop(partial);
  await File.downloadFileAsync(url, partial);
  const stored = fileOf(hash);
  if (stored.exists) drop(partial);
  else await partial.move(stored);
}

/** A blob kept here; one in the trash comes back, to be uploaded again. */
export async function getBlob(hash: string): Promise<File | undefined> {
  const stored = fileOf(hash);
  if (stored.exists) return stored;
  const deleted = trash.get(hash);
  if (!deleted?.exists) return undefined;
  trash.delete(hash);
  await putPending(hash, deleted);
  return fileOf(hash);
}

export async function markUploaded(hash: string): Promise<void> {
  drop(fileOf(hash, PENDING));
  drop(fileOf(hash, ORIGINAL));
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

/** Hashes of all that is stored here. */
export async function storedHashes(): Promise<string[]> {
  return blobs()
    .list()
    .map((entry) => entry.name)
    .filter((name) => !name.includes('.'));
}

/** Deletes a blob deleted on another device; one still to upload stays. */
export async function forgetBlob(hash: string): Promise<void> {
  if (!fileOf(hash, PENDING).exists) drop(fileOf(hash));
}

/** Hashes still waiting to reach the server. */
export async function pendingHashes(): Promise<string[]> {
  return blobs()
    .list()
    .filter((entry) => entry.name.endsWith(PENDING))
    .map((entry) => entry.name.slice(0, -PENDING.length));
}

/** The app's own storage already is. */
export function requestDurableStorage(): void {}
