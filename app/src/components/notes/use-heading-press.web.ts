import { useEffect, useRef } from 'react';

import type { RefObject } from 'react';
import type { TextInput } from 'react-native';

const WORD = /[\p{L}\p{N}_']+/gu;

/**
 * A click in a large heading puts the caret at the letter you see there, a
 * double click selects the word; the field goes by its own, smaller letters.
 * `columnAt` is how far into a line that is, or null when it isn't large.
 */
export function useHeadingPress(
  field: RefObject<TextInput | null>,
  columnAt: (line: number, x: number) => number | null
): void {
  const find = useRef(columnAt);
  useEffect(() => {
    find.current = columnAt;
  });
  useEffect(() => {
    const input = field.current as unknown as HTMLTextAreaElement | null;
    if (!input) return;
    const onClick = (e: MouseEvent) => {
      if (e.detail > 2 || e.shiftKey || e.metaKey || e.ctrlKey) return;
      const { value, selectionStart, selectionEnd } = input;
      // Dragged across: that is a selection, and stays as it is.
      if (e.detail < 2 && selectionStart !== selectionEnd) return;
      const before = value.slice(0, selectionStart);
      const from = before.lastIndexOf('\n') + 1;
      const column = find.current(before.split('\n').length - 1, e.offsetX);
      if (column === null) return;
      const line = value.slice(from).split('\n', 1)[0];
      const word =
        e.detail === 2
          ? [...line.matchAll(WORD)].find(
              (m) => m.index <= column && column <= m.index + m[0].length
            )
          : undefined;
      if (word)
        input.setSelectionRange(
          from + word.index,
          from + word.index + word[0].length
        );
      else input.setSelectionRange(from + column, from + column);
      // React only looks where the caret is when the browser says it moved,
      // which for this it may not.
      document.dispatchEvent(new Event('selectionchange'));
    };
    input.addEventListener('click', onClick);
    return () => input.removeEventListener('click', onClick);
  }, [field]);
}
