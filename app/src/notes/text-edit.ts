/** A single-span replacement that turns one string into another. */
export type TextEdit = {
  /** Where the change starts. */
  index: number;
  /** How many characters to remove at `index`. */
  removed: number;
  /** What to insert there afterwards. */
  inserted: string;
};

/**
 * The smallest single-span edit between two strings: skip the common prefix,
 * then the common suffix, and replace whatever is left in between.
 *
 * A TextInput only ever reports its whole new value, so this is what recovers
 * the actual keystroke from it. Writing the new value into a Y.Text wholesale
 * would delete and re-insert every character on every keypress — which throws
 * away a concurrent edit made anywhere else in the note, and writes the entire
 * body into the update log each time.
 */
export function diffEdit(prev: string, next: string): TextEdit {
  const shorter = Math.min(prev.length, next.length);

  let start = 0;
  while (start < shorter && prev[start] === next[start]) start += 1;

  // Bounded by the unmatched remainder so the prefix and suffix can never
  // overlap — without it "aa" → "aaa" would report a negative removal.
  let end = 0;
  while (
    end < shorter - start &&
    prev[prev.length - 1 - end] === next[next.length - 1 - end]
  )
    end += 1;

  return {
    index: start,
    removed: prev.length - start - end,
    inserted: next.slice(start, next.length - end),
  };
}

export type Selection = { start: number; end: number };
/** A note's whole text and where the caret (or selection) is in it. */
export type TextState = Selection & { text: string };

/** The task box the shortcut and `[]` write. */
const NEW_BOX = '- [ ] ';
const BOX = /^(\s*)[-*+]\s+\[[ xX]\](?:\s+|$)/;
const LIST = /^(\s*)(?:[-*+]|\d+[.)])\s+/;
const LIST_ITEM = /^(\s*)(?:([-*+])|(\d+)([.)]))\s+(\[[ xX]\](?:\s+|$))?/;
/** `[]` or `[ ]`, with or without its bullet, as the whole line so far. */
const TYPED_BOX = /^(\s*)(?:[-*+]\s+)?\[ ?\]$/;

const lineStart = (text: string, at: number): number =>
  text.lastIndexOf('\n', at - 1) + 1;

/**
 * Turns the selected lines into task lines (a bullet or number gives way to
 * the box), or takes the boxes off when every one already has one. Blank
 * lines inside a longer selection are left alone.
 */
export function toggleBoxes(
  text: string,
  { start, end }: Selection
): TextState {
  // A selection ending at the very start of a line doesn't include that line.
  const lastAt = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const from = lineStart(text, start);
  const nextBreak = text.indexOf('\n', lastAt);
  const to = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(from, to).split('\n');
  const included = (line: string) => lines.length === 1 || line.trim() !== '';
  const remove = lines.filter(included).every((line) => BOX.test(line));

  let at = from;
  let grown = 0;
  let newStart = start;
  let newEnd = end;
  const next = lines.map((line) => {
    const lineAt = at;
    at += line.length + 1;
    if (!included(line)) return line;
    const m = BOX.exec(line) ?? LIST.exec(line);
    const indent = m ? m[1] : (/^\s*/.exec(line)?.[0] ?? '');
    const before = m ? m[0].length : indent.length;
    // A line that has its box already keeps it, ticked or not.
    const prefix = remove
      ? indent
      : BOX.test(line)
        ? line.slice(0, before)
        : indent + NEW_BOX;
    // A caret inside the old prefix lands just after the new one.
    const moved = (pos: number) =>
      lineAt + grown + prefix.length + Math.max(0, pos - lineAt - before);
    if (start >= lineAt && start <= lineAt + line.length)
      newStart = moved(start);
    if (end >= lineAt && end <= lineAt + line.length) newEnd = moved(end);
    grown += prefix.length - before;
    // Past this line until a later one claims it.
    if (end > lineAt + line.length) newEnd = end + grown;
    return prefix + line.slice(before);
  });
  return {
    text: text.slice(0, from) + next.join('\n') + text.slice(to),
    start: newStart,
    end: newEnd,
  };
}

/**
 * The note with a `---` line at the caret, for the store to split there. One
 * newline on either side belongs to the break. In a blank note it is all
 * there is: the note then starts a section itself.
 */
export function breakAt(text: string, { start, end }: Selection): string {
  if (text.trim() === '') return '---\n';
  const before = text.slice(0, start).replace(/\n$/, '');
  const after = text.slice(end).replace(/^\n/, '');
  return `${before}${before ? '\n' : ''}---\n${after}`;
}

/**
 * Enter on a list line: the next line starts with the same marker (a task
 * with an empty box, a number one higher), and Enter on an item with nothing
 * in it ends the list. Null when Enter should do what it always does.
 */
export function continueList(text: string, caret: number): TextState | null {
  const from = lineStart(text, caret);
  const nextBreak = text.indexOf('\n', caret);
  const to = nextBreak === -1 ? text.length : nextBreak;
  const line = text.slice(from, to);
  const m = LIST_ITEM.exec(line);
  if (!m || caret - from < m[0].length) return null;
  if (line.slice(m[0].length).trim() === '')
    return {
      text: text.slice(0, from) + text.slice(to),
      start: from,
      end: from,
    };
  const marker = m[2] ?? `${Number(m[3]) + 1}${m[4]}`;
  const inserted = `\n${m[1]}${marker} ${m[5] ? '[ ] ' : ''}`;
  const at = caret + inserted.length;
  return {
    text: text.slice(0, caret) + inserted + text.slice(caret),
    start: at,
    end: at,
  };
}

/** Space after `[]` at the start of a line writes a task box, else null. */
export function expandBox(text: string, caret: number): TextState | null {
  const from = lineStart(text, caret);
  const m = TYPED_BOX.exec(text.slice(from, caret));
  if (!m) return null;
  const prefix = m[1] + NEW_BOX;
  const at = from + prefix.length;
  return {
    text: text.slice(0, from) + prefix + text.slice(caret),
    start: at,
    end: at,
  };
}

/**
 * Space after `>` or `#` at the start of a line makes a quote or a heading,
 * else null. Nothing but
 * the space itself, though written as an edit: the field then shows its sign
 * blank at once, not by having its text replaced while you type on.
 */
function startBlock(text: string, caret: number): TextState | null {
  const from = lineStart(text, caret);
  if (!/^(?:>|#{1,3})$/.test(text.slice(from, caret)) || text[caret] === ' ')
    return null;
  return {
    text: `${text.slice(0, caret)} ${text.slice(caret)}`,
    start: caret + 1,
    end: caret + 1,
  };
}

/**
 * A task box as a field shows it: blank, as long as the `- [ ]` it stands
 * for, with the box itself drawn there (see NoteLook). So the Markdown is
 * never seen, every caret position is the same in both, and, being the same
 * five spaces in another order, ticked is exactly as wide as not. The odd
 * one has next to no width in our font (see assets/fonts), or the plain ones
 * would add up to far more than a box.
 */
const BLANK = {
  open: '\u2006\u2006 \u2006 ',
  ticked: '\u2006\u2006  \u2006',
};
/** The boxes that are drawn: those with room to write after them. */
const WRITTEN = /^([ \t]*)[-*+] \[([ xX])\](?= )/gm;
const SHOWN = new RegExp(
  `^([ \\t]*)(${BLANK.open}|${BLANK.ticked})(?= )`,
  'gm'
);

/**
 * A quote's `> ` is blank too, with a bar drawn beside it. This has next to no
 * width, so that its first line starts where the others do.
 */
const QUOTE_BLANK = '\u2006\u2006';

/** So is a heading's `## `, told apart by what has no width in any font. */
const headingBlank = (level: number): string =>
  '\u2006' + '\u200B'.repeat(level);

/** A note as its field shows it: its boxes, and the signs of quotes and headings, left blank. */
export const showBoxes = (text: string): string =>
  text
    .replace(
      WRITTEN,
      (_, indent: string, mark: string) =>
        indent + (mark === ' ' ? BLANK.open : BLANK.ticked)
    )
    .replace(/^> /gm, QUOTE_BLANK)
    .replace(/^(#{1,3}) /gm, (_, signs: string) => headingBlank(signs.length));

/**
 * The note behind what its field shows now, given the note as it was. What
 * was there is as it was; blanks typed (pasted, or brought back by the
 * browser's undo) are boxes, quotes or headings again.
 */
export function readBoxes(prev: string, shown: string): string {
  const { index, removed, inserted } = diffEdit(showBoxes(prev), shown);
  const read = shown
    .replace(
      SHOWN,
      (_, indent: string, blank: string) =>
        indent + (blank === BLANK.open ? '- [ ]' : '- [x]')
    )
    // What still starts like that is no box.
    .replace(new RegExp(`^${QUOTE_BLANK}`, 'gm'), '> ')
    .replace(
      /^\u2006(\u200B{1,3})/gm,
      (_, level: string) => `${'#'.repeat(level.length)} `
    );
  return (
    prev.slice(0, index) +
    read.slice(index, index + inserted.length) +
    prev.slice(index + removed)
  );
}

/**
 * How far into a line its box goes, the space after it too, or the sign of a
 * quote or heading; 0 without one.
 */
const boxLength = (line: string): number =>
  /^(?:[ \t]*[-*+] \[[ xX]\] +|> |#{1,3} )/.exec(line)?.[0].length ?? 0;

const lineAt = (text: string, from: number): string => {
  const to = text.indexOf('\n', from);
  return text.slice(from, to === -1 ? text.length : to);
};

/** Where the writing starts in a note: after the box, if it begins with one. */
export const textStart = (text: string): number => boxLength(lineAt(text, 0));

/** Backspace right after a task's box, or where a quote or heading starts, takes it off. */
export function removeBox(text: string, caret: number): TextState | null {
  const from = lineStart(text, caret);
  const line = lineAt(text, from);
  const length = boxLength(line);
  if (length === 0 || caret !== from + length) return null;
  const at = from + (/^\s*/.exec(line)?.[0].length ?? 0);
  return { text: text.slice(0, at) + text.slice(caret), start: at, end: at };
}

/**
 * Where a caret that went `from` one spot `to` another belongs when boxes are
 * drawn in place of their `- [ ]`: never inside one, but after it, or stepping back
 * out of one, at the end of the line above.
 */
export function outsideBox(text: string, from: number, to: number): number {
  const start = lineStart(text, to);
  const end = start + boxLength(lineAt(text, start));
  if (to >= end) return to;
  return from === end && to === end - 1 && start > 0 ? start - 1 : end;
}

export type Task = {
  indent: string;
  /** The `- [ ]` itself. */
  marker: string;
  checked: boolean;
  label: string;
};

/** The task on this line, if it is one with room to write after its box. */
export function taskOf(line: string): Task | null {
  const m = /^([ \t]*)([-*+] \[([ xX])\]) +(.*)$/.exec(line);
  return (
    m && {
      indent: m[1],
      marker: m[2],
      checked: m[3] !== ' ',
      label: m[4],
    }
  );
}

/** What a key does beyond typing its character, or null. */
export function assistKey(
  key: string,
  text: string,
  caret: number
): TextState | null {
  if (key === 'Enter') return continueList(text, caret);
  if (key === ' ') return expandBox(text, caret) ?? startBlock(text, caret);
  if (key === 'Backspace') return removeBox(text, caret);
  return null;
}

/**
 * `assistKey` for a field that only reports its new value (Android): works
 * out whether the change was one Enter, Space or Backspace. `caret` is the last one
 * known; the text alone can't place an Enter typed next to another newline.
 */
export function assistChange(
  prev: string,
  next: string,
  caret: number | null
): TextState | null {
  const { index, removed, inserted } = diffEdit(prev, next);
  if (removed === 1 && inserted === '')
    return assistKey('Backspace', prev, index + 1);
  if (removed > 0 || (inserted !== '\n' && inserted !== ' ')) return null;
  const fits =
    caret !== null &&
    prev.slice(0, caret) + inserted + prev.slice(caret) === next;
  return assistKey(
    inserted === '\n' ? 'Enter' : ' ',
    prev,
    fits ? caret : index
  );
}
