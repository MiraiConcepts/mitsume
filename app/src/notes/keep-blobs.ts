import { addedHere, forgetBlob, removeBlob, storedHashes } from './blob-cache';
import { createKeeper } from './blob-keeper';
import { keepBlob } from './blob-source';

import type { NotesHandle } from './doc';

/** What you are looking at loads first. */
const START_MS = 2_000;
/** Photos added elsewhere sync one by one. */
const CHANGED_MS = 1_000;
const AGAIN_MS = 60_000;

let started = false;

/**
 * Stores every photo of the notes on this device, its original too, and
 * attached files that aren't large; also those you haven't looked at here. So
 * they show at once, and copy at full quality, offline as well. Deletes what
 * was deleted on another device. From now on (idempotent).
 */
export function keepBlobs({ store, provider }: NotesHandle): void {
  if (started) return;
  started = true;
  const run = createKeeper({
    inUse: store.blobsInUse,
    stored: storedHashes,
    keep: keepBlob,
    forget: forgetBlob,
    remove: removeBlob,
    inSync: () =>
      provider !== null &&
      provider.configuration.websocketProvider.status === 'connected' &&
      provider.isSynced &&
      store.leaves.size > 0,
    isNew: (hash) => addedHere.has(hash),
  });
  const look = () =>
    void run().catch((error) =>
      console.warn('mitsume: could not store the photos', error)
    );
  let timer = setTimeout(look, START_MS);
  store.leaves.observeDeep(() => {
    clearTimeout(timer);
    timer = setTimeout(look, CHANGED_MS);
  });
  setInterval(look, AGAIN_MS);
}
