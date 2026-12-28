import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';

import { HEADERS } from './find-pictures';
import { ingestDocument } from './ingest';
import { isFileItem } from './types';

import type { Picture } from './find-pictures';
import type { CanvasItem, IngestedImage } from './types';

/** Downloads a picture that was found, and keeps it as any photo. */
export async function fetchPicture({
  from,
  title,
}: Picture): Promise<IngestedImage> {
  let failed: unknown;
  for (const url of from)
    try {
      const file = await File.downloadFileAsync(
        url,
        new File(Paths.cache, randomUUID()),
        { headers: HEADERS }
      );
      const kept = await ingestDocument({
        uri: file.uri,
        name: title,
        mimeType: file.type.startsWith('image/') ? file.type : 'image/jpeg',
        lastModified: Date.now(),
      });
      // One Android can't draw comes back as a plain file.
      if (isFileItem(kept as CanvasItem)) throw new Error('not a picture');
      return kept;
    } catch (error) {
      failed = error;
    }
  throw failed;
}
