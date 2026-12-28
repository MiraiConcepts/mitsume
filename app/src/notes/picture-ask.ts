/** A line that asks for pictures: `/crocs`. A path (`/usr/bin`) isn't one. */
const ASK = /^\/([^\s/][^/\n]{0,79})$/;

/** What a line asks pictures of, or null. */
export const askOf = (line: string): string | null =>
  ASK.exec(line.trimEnd())?.[1] ?? null;

/** What the line that ends at the caret asks for; null anywhere else. */
export function askAt(text: string, caret: number): string | null {
  if (caret < text.length && text[caret] !== '\n') return null;
  return askOf(text.slice(text.lastIndexOf('\n', caret - 1) + 1, caret));
}

/**
 * The same once Enter has gone into the text, at `index`, for a field that
 * can't be stopped. Before another line break the two can't be told apart, so
 * the line above counts as well.
 */
export function askEntered(next: string, index: number): string | null {
  const before = next.slice(0, index);
  return askAt(
    before.endsWith('\n') ? before.slice(0, -1) : before,
    before.endsWith('\n') ? index - 1 : index
  );
}

/** The text without the line that asked, and where that was. */
export function withoutAsk(
  text: string,
  asked: string
): { text: string; at: number } | null {
  const lines = text.split('\n');
  const index = lines.findIndex((line) => askOf(line) === asked);
  if (index < 0) return null;
  const at = lines.slice(0, index).join('\n').length + (index > 0 ? 1 : 0);
  // The blank line Enter left under it goes too.
  lines.splice(index, lines[index + 1] === '' ? 2 : 1);
  const left = lines.join('\n');
  return { text: left, at: Math.min(at, left.length) };
}
