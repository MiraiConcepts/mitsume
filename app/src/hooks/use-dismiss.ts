import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

/**
 * Esc, or Android's back, closes what uses this while it is there. `onClose`
 * must be referentially stable.
 */
export function useDismiss(onClose: () => void): void {
  useEffect(() => {
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true;
      });
      return () => back.remove();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Not also for whatever is selected underneath.
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
}
