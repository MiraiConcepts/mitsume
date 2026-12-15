import { File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';

import { LOCAL_STORE } from '@/config';

import { loadDoc } from './doc-file';

import type { Slot } from './doc-file';
import type * as Y from 'yjs';

const SAVE_DELAY_MS = 500;

const fileSlot = (name: string): Slot => {
  const file = new File(Paths.document, name);
  return {
    read: () => (file.exists ? file.bytesSync() : null),
    write: (bytes) => file.write(bytes),
  };
};

/**
 * Keeps the notes doc in the app's own storage (web override:
 * persistence.web.ts). Loads before resolving; after that every change is
 * saved within half a second, and at once when the app leaves the screen,
 * as Android may kill it there.
 */
export async function attachLocalPersistence(doc: Y.Doc): Promise<void> {
  const save = loadDoc(doc, [
    fileSlot(`${LOCAL_STORE}-notes-a.bin`),
    fileSlot(`${LOCAL_STORE}-notes-b.bin`),
  ]);

  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    try {
      save();
    } catch (error) {
      console.warn('mitsume: saving notes failed, will retry', error);
      schedule();
    }
  };
  const schedule = () => {
    timer ??= setTimeout(flush, SAVE_DELAY_MS);
  };
  doc.on('update', schedule);
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') flush();
  });
}
