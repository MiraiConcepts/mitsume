import { safeName } from './files';
import { isFileItem } from './types';

import type { ImageItem } from './types';

const ENDINGS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
};

/** What a photo or file is called once saved: a photo has no name of its own. */
export function savedName(item: ImageItem): string {
  if (isFileItem(item)) return safeName(item.name);
  const ending =
    ENDINGS[item.originalMime] ??
    /^image\/([a-z0-9]+)$/.exec(item.originalMime)?.[1];
  const name = `photo-${item.originalHash.slice(0, 8)}`;
  return ending ? `${name}.${ending}` : name;
}
