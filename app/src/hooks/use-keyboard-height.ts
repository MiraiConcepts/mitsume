import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * How much of the foot of the window the on-screen keyboard covers: 0 while
 * it is away, and always on web, where the browser makes the room itself.
 * Read from the keyboard's own show and hide events, so it can't be left
 * over once the keyboard has gone.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', (e) =>
        setHeight(e.endCoordinates.height)
      ),
      Keyboard.addListener('keyboardDidHide', () => setHeight(0)),
    ];
    return () => subs.forEach((sub) => sub?.remove());
  }, []);
  // Android leaves the navigation bar, which the keyboard also covers, out of
  // the height it reports.
  return height && height + bottom;
}
