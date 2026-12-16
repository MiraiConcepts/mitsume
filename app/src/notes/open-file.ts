import { Directory, File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';

import { blobsBaseUrl } from '@/config';

import { getBlob } from './blob-cache';
import { safeName } from './files';

import type { FileItem } from './types';

const GRANT_READ = 1;

/**
 * Opens the file in whichever app Android has for it. That app gets a copy
 * under the file's own name, as here it is only named by its hash.
 */
export async function openFile(item: FileItem): Promise<void> {
  const hash = item.originalHash;
  const folder = new Directory(Paths.cache, 'open', hash);
  folder.create({ intermediates: true, idempotent: true });
  const copy = new File(folder, safeName(item.name));
  if (!copy.exists || copy.size !== item.originalSize) {
    if (copy.exists) copy.delete();
    const kept = await getBlob(hash);
    const base = blobsBaseUrl();
    if (kept) await kept.copy(copy);
    else if (base) await File.downloadFileAsync(`${base}${hash}`, copy);
    else throw new Error('file unavailable');
  }
  await startActivityAsync('android.intent.action.VIEW', {
    data: copy.contentUri,
    type: item.originalMime,
    flags: GRANT_READ,
  });
}
