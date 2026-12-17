import { TooBigError } from '@/notes/files';
import { showToast } from '@/utils/toast';

import type { IngestedImage } from '@/notes/types';
import type { PlacePhotos } from './use-paste';

/**
 * Makes photos or files ready one at a time, as a phone's are big, then
 * places all of them at once, in order, and says if any couldn't be added.
 */
export async function placeReady<T>(
  place: PlacePhotos,
  added: readonly T[],
  ingest: (one: T) => Promise<IngestedImage>
): Promise<void> {
  const ready: IngestedImage[] = [];
  let tooBig = false;
  for (const one of added)
    try {
      ready.push(await ingest(one));
    } catch (error) {
      if (error instanceof TooBigError) tooBig = true;
      else console.warn('mitsume: could not be added', error);
    }
  if (ready.length > 0) place(ready);
  const failed = added.length - ready.length;
  if (failed === 0) return;
  showToast({
    icon: 'alert',
    message: tooBig
      ? 'Files can be up to 50 MB'
      : failed === 1
        ? 'Couldn’t add it'
        : `Couldn’t add ${failed} of them`,
  });
}
