import type { Selection } from '@/notes/text-edit';
import type { TextInput } from 'react-native';

/** The caret on web, read off the textarea (selection events lag there). */
export function caretOf(target: unknown): Selection | null {
  const field = target as { selectionStart?: number; selectionEnd?: number };
  return typeof field?.selectionStart === 'number'
    ? { start: field.selectionStart, end: field.selectionEnd ?? 0 }
    : null;
}

export function setCaret(field: TextInput, start: number, end = start) {
  // Web hands back the textarea itself; native has setSelection.
  const target = field as unknown as {
    setSelectionRange?: (start: number, end: number) => void;
  };
  if (target.setSelectionRange) target.setSelectionRange(start, end);
  else field.setSelection(start, end);
}
