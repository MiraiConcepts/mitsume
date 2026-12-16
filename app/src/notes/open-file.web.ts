import { readBlob } from './blob-source.web';
import { safeName } from './files';

import type { FileItem } from './types';

/**
 * Downloads the file under its own name. Never shown in a tab instead: a web
 * page among them would then run as part of the app.
 */
export async function openFile(item: FileItem): Promise<void> {
  const blob = await readBlob(item.originalHash);
  if (!blob) throw new Error('file unavailable');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName(item.name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
