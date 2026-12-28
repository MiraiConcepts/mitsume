import { ingestImage } from './ingest.web';

import type { Picture } from './find-pictures';
import type { IngestedImage } from './types';

/** Downloads a picture that was found, and keeps it as any photo. */
export async function fetchPicture({ from }: Picture): Promise<IngestedImage> {
  let failed: unknown;
  for (const url of from)
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`answered ${res.status}`);
      return await ingestImage(await res.blob());
    } catch (error) {
      failed = error;
    }
  throw failed;
}
