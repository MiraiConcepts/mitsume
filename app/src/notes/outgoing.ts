import { Directory, File, Paths } from 'expo-file-system';

import Files from '../../modules/mitsume-files';

import { getBlob } from './blob-cache';
import { keepBlob } from './blob-source';
import { savedName } from './photo-name';
import { isFileItem } from './types';

import type { ImageItem } from './types';

/** Photos whose location can be taken out without touching the picture. */
const CLEANED = ['image/jpeg', 'image/png', 'image/webp'];

export type Outgoing = { file: File; mimeType: string; name: string };

/** The original, under a name of its own: here it is only named by its hash. */
async function namedCopy(item: ImageItem, folder: string): Promise<File> {
  const hash = item.originalHash;
  const kept = (await keepBlob(hash)) ? await getBlob(hash) : undefined;
  if (!kept) throw new Error('original unavailable');
  const into = new Directory(Paths.cache, folder, hash);
  into.create({ intermediates: true, idempotent: true });
  const copy = new File(into, savedName(item));
  if (copy.exists && copy.size === kept.size) return copy;
  if (copy.exists) copy.delete();
  await kept.copy(copy);
  return copy;
}

/** A photo or file just as it was added. */
export const original = async (item: ImageItem): Promise<Outgoing> => {
  const file = await namedCopy(item, 'original');
  return { file, mimeType: item.originalMime, name: file.name };
};

/**
 * A photo or file for another app: never converted, so at full quality, and
 * without where it was taken if that can be taken out. Of a HEIC it can't, so
 * that goes as it is.
 */
export async function outgoing(item: ImageItem): Promise<Outgoing> {
  if (isFileItem(item) || !CLEANED.includes(item.originalMime))
    return original(item);
  if (!Files) throw new Error('needs a newer build of the app');
  const file = await namedCopy(item, 'outgoing');
  await Files.removeLocation(file.uri);
  return { file, mimeType: item.originalMime, name: file.name };
}
