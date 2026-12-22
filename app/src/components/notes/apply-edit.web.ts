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

/**
 * The field is another note's now, which reads `text`. Shown at once, as the
 * field can have the text of both while the notes see no change in its value.
 */
export function restartField(field: TextInput | undefined, text: string): void {
  (field as unknown as NoteField | undefined)?.editor?.restart(text);
}

/** Whether the field has typing of its own left to undo. */
export const canUndoIn = (field: unknown): boolean =>
  (field as NoteField).editor?.canUndo() ?? false;
