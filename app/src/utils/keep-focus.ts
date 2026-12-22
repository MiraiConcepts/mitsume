import { Platform } from 'react-native';

/** On web a press takes the caret out of the note, unless it's told not to. */
export const keepFocus = Platform.select({
  web: {
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  },
});
