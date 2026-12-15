import type { CaretLine } from './field-lines';

const COPIED = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'lineHeight',
  'tabSize',
  'textIndent',
  'wordSpacing',
] as const;

/** Rounding between two spots on the same line. */
const SAME_LINE = 2;

/**
 * Runs `read` with the spot of every caret position in a field. A textarea
 * won't say where its lines wrap, so its text is laid out once more, unseen,
 * as ordinary text, which will.
 */
function withLayout<T>(
  field: HTMLTextAreaElement,
  read: (spot: (index: number) => { x: number; y: number }) => T
): T {
  const style = getComputedStyle(field);
  const mirror = document.createElement('div');
  for (const name of COPIED) mirror.style[name] = style[name];
  Object.assign(mirror.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    visibility: 'hidden',
    boxSizing: 'content-box',
    width: `${field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  });
  // Zero-width, so the end of the text (or of an empty line) has a spot too.
  const text = document.createTextNode(`${field.value}​`);
  mirror.append(text);
  document.body.append(mirror);
  try {
    const origin = mirror.getBoundingClientRect();
    const range = document.createRange();
    return read((index) => {
      range.setStart(text, index);
      range.setEnd(text, index + 1);
      const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      return { x: rect.left - origin.left, y: rect.top - origin.top };
    });
  } finally {
    mirror.remove();
  }
}

export function caretLine(field: unknown): CaretLine | null {
  if (!(field instanceof HTMLTextAreaElement)) return null;
  return withLayout(field, (spot) => {
    const { x, y } = spot(field.selectionStart);
    return {
      x,
      first: Math.abs(y - spot(0).y) < SAME_LINE,
      last: Math.abs(y - spot(field.value.length).y) < SAME_LINE,
    };
  });
}

/** The caret position nearest `x` on a field's first or last line. */
export function indexAt(
  field: unknown,
  line: 'first' | 'last',
  x: number
): number | null {
  if (!(field instanceof HTMLTextAreaElement)) return null;
  const end = field.value.length;
  const from = line === 'first' ? 0 : end;
  const step = line === 'first' ? 1 : -1;
  return withLayout(field, (spot) => {
    const { y } = spot(from);
    let best = from;
    let distance = Infinity;
    for (let at = from; at >= 0 && at <= end; at += step) {
      const here = spot(at);
      if (Math.abs(here.y - y) >= SAME_LINE) break;
      if (Math.abs(here.x - x) >= distance) continue;
      best = at;
      distance = Math.abs(here.x - x);
    }
    return best;
  });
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
