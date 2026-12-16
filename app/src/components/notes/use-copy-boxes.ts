import type { RefObject } from 'react';
import type { TextInput } from 'react-native';

/** Native twin of use-copy-boxes.web.ts: Android copies what it shows. */
export function useCopyBoxes(
  _field: RefObject<TextInput | null>,
  _text: () => string
): void {}
