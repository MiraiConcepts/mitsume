import type { IngestedImage } from '@/notes/types';
import type { PlacePhotos } from './use-paste';

/**
 * Makes photos or files ready one at a time, as a phone's are big, then
 * places all of them at once, in order. One that can't be added (too big,
 * unreadable) is left out, and only logged.
 */
export async function placeReady<T>(
  place: PlacePhotos,
  added: readonly T[],
  ingest: (one: T) => Promise<IngestedImage>
): Promise<void> {
  const ready: IngestedImage[] = [];
  for (const one of added)
    try {
      ready.push(await ingest(one));
    } catch (error) {
      console.warn('mitsume: could not be added', error);
    }
  if (ready.length > 0) place(ready);
}
