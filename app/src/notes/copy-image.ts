import Files from '../../modules/mitsume-files';

import { outgoing } from './outgoing';

import type { ImageItem } from './types';

/**
 * Native twin of copy-image.web.ts. The clipboard gets the file itself, so at
 * full quality and, for a GIF, moving; without where it was taken, as it is
 * most likely for someone else.
 */
export async function copyImage(item: ImageItem): Promise<{ still: boolean }> {
  if (!Files) throw new Error('needs a newer build of the app');
  const { file, mimeType, name } = await outgoing(item);
  await Files.copyFile(file.contentUri, mimeType, name);
  return { still: false };
}
