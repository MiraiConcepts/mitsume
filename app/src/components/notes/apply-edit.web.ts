import { diffEdit } from '@/notes/text-edit';

import { setCaret } from './field-caret';

import type { TextState } from '@/notes/text-edit';
import type { TextInput } from 'react-native';

/**
 * Writes an edit into a focused field as if it had been typed, so the
 * browser's own undo can take it back (setting the value would wipe that
 * history). The field's change event carries it to the store.
 */
export function applyEdit(
  field: TextInput,
  prev: string,
  next: TextState,
  _change: (text: string) => void
): void {
  const { index, removed, inserted } = diffEdit(prev, next.text);
  if (removed > 0 || inserted) {
    setCaret(field, index, index + removed);
    document.execCommand(inserted ? 'insertText' : 'delete', false, inserted);
  }
  setCaret(field, next.start, next.end);
}
