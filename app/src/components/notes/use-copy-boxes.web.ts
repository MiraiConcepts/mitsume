import { useEffect, useRef } from 'react';

import type { RefObject } from 'react';
import type { TextInput } from 'react-native';

/**
 * Text copied or cut out of a note's field is its Markdown, `- [ ]` and all,
 * not the blanks the field shows in place of the boxes. `text` is the note.
 */
export function useCopyBoxes(
  field: RefObject<TextInput | null>,
  text: () => string
): void {
  const note = useRef(text);
  useEffect(() => {
    note.current = text;
  });
  useEffect(() => {
    const input = field.current as unknown as HTMLTextAreaElement | null;
    if (!input) return;
    const onCopy = (e: ClipboardEvent) => {
      const { selectionStart: start, selectionEnd: end } = input;
      if (start === end) return;
      e.preventDefault();
      e.clipboardData?.setData('text/plain', note.current().slice(start, end));
      if (e.type === 'cut') document.execCommand('delete');
    };
    input.addEventListener('copy', onCopy);
    input.addEventListener('cut', onCopy);
    return () => {
      input.removeEventListener('copy', onCopy);
      input.removeEventListener('cut', onCopy);
    };
  }, [field]);
}
