import { useEffect, useState } from 'react';

import { pendingHashes } from './blob-cache';

import type { HocuspocusProvider } from '@hocuspocus/provider';

const LOOK_MS = 1_000;

async function look(provider: HocuspocusProvider | null): Promise<string> {
  if (!provider) return 'Only on this device';
  const { status } = provider.configuration.websocketProvider;
  if (status !== 'connected') return 'Offline, saved here';
  if (!provider.isSynced || provider.hasUnsyncedChanges) return 'Syncing…';
  const files = await pendingHashes().catch(() => []);
  return files.length > 0 ? 'Uploading files…' : 'Up to date';
}

/** Whether what's here is on the server too, in words, for as long as shown. */
export function useSyncStatus(provider: HocuspocusProvider | null): string {
  const [status, setStatus] = useState('Checking…');
  useEffect(() => {
    let live = true;
    const update = () =>
      void look(provider).then((now) => {
        if (live) setStatus(now);
      });
    update();
    const timer = setInterval(update, LOOK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [provider]);
  return status;
}
