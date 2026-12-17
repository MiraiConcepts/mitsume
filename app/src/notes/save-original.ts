import { File } from 'expo-file-system';
import { ResultCode, startActivityAsync } from 'expo-intent-launcher';

import Files from '../../modules/mitsume-files';

import { original } from './outgoing';
import { isFileItem } from './types';

import type { ImageItem } from './types';

/**
 * Saves a photo or file just as it was added: a photo to the gallery; for a
 * file Android asks where. Resolves to false if you leave that.
 */
export async function saveOriginal(item: ImageItem): Promise<boolean> {
  const { file, mimeType, name } = await original(item);
  if (!isFileItem(item) && Files) {
    await Files.saveToGallery(file.uri, mimeType, name);
    return true;
  }
  const { resultCode, data } = await startActivityAsync(
    'android.intent.action.CREATE_DOCUMENT',
    {
      category: 'android.intent.category.OPENABLE',
      type: mimeType,
      extra: { 'android.intent.extra.TITLE': name },
    }
  );
  if (resultCode !== ResultCode.Success || !data) return false;
  new File(data).write(await file.bytes());
  return true;
}
