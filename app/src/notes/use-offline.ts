import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { pendingHashes } from './blob-cache';

import type { NotesHandle } from './doc';

const LOOK_MS = 1_000;
/** Connecting takes a moment, as when the app opens or comes back. */
const GRACE_MS = 4_000;

/**
 * While the server can't be reached: how many photos and files wait to be
 * uploaded. Null when it can, or where there is none.
 */
export function useOffline({ provider, store }: NotesHandle): number | null {
  const [waiting, setWaiting] = useState<number | null>(null);
  useEffect(() => {
    if (!provider) return;
    let live = true;
    let since: number | null = null;
    const look = async () => {
      const { status } = provider.configuration.websocketProvider;
      // The connection only finds out after a while; the browser knows at once.
      const cut = Platform.OS === 'web' && !navigator.onLine;
      if (status === 'connected' && !cut) {
        since = null;
        return setWaiting(null);
      }
      since ??= Date.now();
      if (!cut && Date.now() - since < GRACE_MS) return;
      const pending = new Set(await pendingHashes().catch(() => []));
      // Back in the meantime.
      if (live && since !== null) setWaiting(store.countUsing(pending));
    };
    void look();
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [provider, store]);
  return waiting;
}
