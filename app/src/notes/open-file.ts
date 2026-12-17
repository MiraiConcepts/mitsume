import { startActivityAsync } from 'expo-intent-launcher';

import { original } from './outgoing';

import type { FileItem } from './types';

const GRANT_READ = 1;

/** Opens the file in whichever app Android has for it, which gets a copy. */
export async function openFile(item: FileItem): Promise<void> {
  const { file, mimeType } = await original(item);
  await startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: mimeType,
    flags: GRANT_READ,
  });
}
