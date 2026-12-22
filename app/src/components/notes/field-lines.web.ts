import { Direction } from '@codemirror/view';

import { NoteField } from '@/editor/field';

import type { CaretLine } from './field-lines';

/** Rounding between two spots on the same line. */
const SAME_LINE = 2;

export function caretLine(field: unknown): CaretLine | null {
  const view = field instanceof NoteField ? field.view : null;
  if (!view) return null;
  const at = (index: number) => view.coordsAtPos(index);
  const here = at(view.state.selection.main.head);
  const [top, end] = [at(0), at(view.state.doc.length)];
  if (!here || !top || !end) return null;
  return {
    x: here.left - view.contentDOM.getBoundingClientRect().left,
    first: Math.abs(here.top - top.top) < SAME_LINE,
    last: Math.abs(here.top - end.top) < SAME_LINE,
  };
}

/** The caret position nearest `x` on a field's first or last line. */
export function indexAt(
  field: unknown,
  line: 'first' | 'last',
  x: number
): number | null {
  const view = field instanceof NoteField ? field.view : null;
  if (!view) return null;
  const edge = view.coordsAtPos(line === 'first' ? 0 : view.state.doc.length);
  if (!edge) return null;
  return view.posAtCoords({
    x: view.contentDOM.getBoundingClientRect().left + x,
    y: (edge.top + edge.bottom) / 2,
  });
}

/** Whether the caret's line reads from right to left. */
export function readsLeft(field: unknown): boolean {
  const view = field instanceof NoteField ? field.view : null;
  if (!view) return false;
  const { head } = view.state.selection.main;
  return view.textDirectionAt(head) === Direction.RTL;
}

/** Takes the caret out of whichever field has it. */
export function blurField(): void {
  if (document.activeElement instanceof HTMLElement)
    document.activeElement.blur();
}

/** Scrolls a view (its element, on web) into sight if it isn't. */
export function reveal(view: unknown): void {
  if (view instanceof HTMLElement) view.scrollIntoView({ block: 'nearest' });
}

export const windowFocused = (): boolean => document.hasFocus();
