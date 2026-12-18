import type { RefObject } from 'react';
import type { TextInput } from 'react-native';

/** Native twin of use-heading-press.web.ts: the field tells of no presses. */
export function useHeadingPress(
  _field: RefObject<TextInput | null>,
  _columnAt: (line: number, x: number) => number | null
): void {}
