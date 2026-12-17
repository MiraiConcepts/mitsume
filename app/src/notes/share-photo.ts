import Files from '../../modules/mitsume-files';

import { outgoing } from './outgoing';

import type { ImageItem } from './types';

export const canShare = Files !== null;

/** Sends a photo or file to an app you pick from Android's own list. */
export async function sharePhoto(item: ImageItem): Promise<void> {
  if (!Files) throw new Error('needs a newer build of the app');
  const { file, mimeType, name } = await outgoing(item);
  await Files.shareFile(file.contentUri, mimeType, name);
}
