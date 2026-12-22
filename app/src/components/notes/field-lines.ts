/** Where the caret is among the lines of its field, as laid out. */
export type CaretLine = { first: boolean; last: boolean; x: number };

/** Native twins of field-lines.web.ts: there, keys don't walk the notes. */
export const caretLine = (_field: unknown): CaretLine | null => null;
export const indexAt = (
  _field: unknown,
  _line: 'first' | 'last',
  _x: number
): number | null => null;
/** Whether the caret's line reads from right to left. */
export const readsLeft = (_field: unknown): boolean => false;
export const blurField = (): void => {};
export const reveal = (_view: unknown): void => {};
/** Whether the window itself has the focus, not another one. */
export const windowFocused = (): boolean => true;
