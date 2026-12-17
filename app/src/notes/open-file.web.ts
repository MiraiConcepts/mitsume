import { saveOriginal } from './save-original.web';

import type { FileItem } from './types';

/** On web a file opens by downloading it, under its own name. */
export async function openFile(item: FileItem): Promise<void> {
  await saveOriginal(item);
}
