import type { NoteField } from '@/editor/field';
import type { TextState } from '@/notes/text-edit';
import type { TextInput } from 'react-native';

/**
 * Writes an edit into a field as if it had been typed, so that undo can take
 * it back. The editor tells of it as of any change.
 */
export function applyEdit(
  field: TextInput,
  _prev: string,
  next: TextState,
  _change: (text: string) => void
): void {
  (field as unknown as NoteField).edit(next);
}
