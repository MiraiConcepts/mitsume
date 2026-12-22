import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

import { isComposing } from '@/utils/keys';

type Open = { current: () => void };

/** All that is open, the latest last: Esc is for that one alone. */
const open: Open[] = [];

/** Esc, or Android's back, closes what uses this while it is there. */
export function useDismiss(onClose: () => void): void {
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    if (Platform.OS !== 'web') {
      // Android asks the latest first.
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        latest.current();
        return true;
      });
      return () => back.remove();
    }
    open.push(latest);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || isComposing(e)) return;
      if (open.at(-1) !== latest) return;
      // Nor for whatever is selected underneath, or was opened before it.
      e.stopImmediatePropagation();
      latest.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      open.splice(open.indexOf(latest), 1);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);
}
