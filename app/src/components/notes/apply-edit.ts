import { setCaret } from './field-caret';

import type { TextState } from '@/notes/text-edit';
import type { TextInput } from 'react-native';

/** Writes an edit into a focused field: the new text, then its caret. */
export function applyEdit(
  field: TextInput,
  _prev: string,
  next: TextState,
  change: (text: string) => void
): void {
  change(next.text);
  // Once the field holds the new text; before that the caret may not fit.
  requestAnimationFrame(() => setCaret(field, next.start, next.end));
}

/** The native field is told by its next value (see NativeNote). */
export function restartField(
  _field: TextInput | undefined,
  _text: string
): void {}

/** There is no undo key to answer there. */
export const canUndoIn = (_field: unknown): boolean => true;
