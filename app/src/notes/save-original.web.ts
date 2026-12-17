import { readBlob } from './blob-source.web';
import { savedName } from './photo-name';

import type { ImageItem } from './types';

/**
 * Downloads a photo or file just as it was added. Never shown in a tab
 * instead: a web page among them would then run as part of the app.
 */
export async function saveOriginal(item: ImageItem): Promise<boolean> {
  const blob = await readBlob(item.originalHash);
  if (!blob) throw new Error('original unavailable');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = savedName(item);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
