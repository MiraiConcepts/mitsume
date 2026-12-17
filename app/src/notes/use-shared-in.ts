import { useCallback, useEffect, useState } from 'react';

import { showToast } from '@/utils/toast';

import Files from '../../modules/mitsume-files';

import type { SharedFile } from '../../modules/mitsume-files';

const NONE: SharedFile[] = [];

/** Photos and files other apps shared to mitsume, until `done`. */
export function useSharedIn(): { files: SharedFile[]; done: () => void } {
  const [files, setFiles] = useState(NONE);
  useEffect(() => {
    if (!Files) return;
    const look = () =>
      void Files?.takeShared().then(
        ({ files: more, unreadable }) => {
          if (more.length > 0) setFiles((before) => [...before, ...more]);
          if (unreadable > 0)
            showToast({
              icon: 'alert',
              message: 'Couldn’t read what was shared',
            });
        },
        (error) =>
          console.warn('mitsume: could not take what was shared', error)
      );
    look();
    const listener = Files.addListener('onShared', look);
    return () => listener.remove();
  }, []);
  return { files, done: useCallback(() => setFiles(NONE), []) };
}
