/** A single-span replacement that turns one string into another. */
export type TextEdit = {
  /** Where the change starts. */
  index: number;
  /** How many characters to remove at `index`. */
  removed: number;
  /** What to insert there afterwards. */
  inserted: string;
};

const isHigh = (code: number): boolean => code >= 0xd800 && code < 0xdc00;
const isLow = (code: number): boolean => code >= 0xdc00 && code < 0xe000;
/** Whether an emoji (or any character of two halves) would be cut at `at`. */
const cuts = (text: string, at: number): boolean =>
  isHigh(text.charCodeAt(at - 1)) && isLow(text.charCodeAt(at));

/**
 * The smallest single-span edit between two strings: skip the common prefix,
 * then the common suffix, and replace whatever is left in between.
 *
 * A TextInput only ever reports its whole new value, so this is what recovers
 * the actual keystroke from it. Writing the new value into a Y.Text wholesale
 * would delete and re-insert every character on every keypress — which throws
 * away a concurrent edit made anywhere else in the note, and writes the entire
 * body into the update log each time.
 *
 * Emoji that differ can share a half. The edit never starts or ends inside
 * one: Yjs writes a half on its own as `\uFFFD`, for good and on every device.
 */
export function diffEdit(prev: string, next: string): TextEdit {
  const shorter = Math.min(prev.length, next.length);

  let start = 0;
  while (start < shorter && prev[start] === next[start]) start += 1;
  if (cuts(prev, start) || cuts(next, start)) start -= 1;

  // Bounded by the unmatched remainder so the prefix and suffix can never
  // overlap — without it "aa" → "aaa" would report a negative removal.
  let end = 0;
  while (
    end < shorter - start &&
    prev[prev.length - 1 - end] === next[next.length - 1 - end]
  )
    end += 1;
  if (cuts(prev, prev.length - end) || cuts(next, next.length - end)) end -= 1;

  return {
    index: start,
    removed: prev.length - start - end,
    inserted: next.slice(start, next.length - end),
  };
}

/**
 * What was typed in a field that didn't have the latest yet: `base` became
 * `next` there, while the note had become `now`. Only the typing is taken, so
 * neither what came in meanwhile nor what went is undone by it.
 */
export function rebase(base: string, next: string, now: string): string {
  if (base === now) return next;
  const { index, removed, inserted } = diffEdit(base, next);
  const meanwhile = diffEdit(base, now);
  const moved = (at: number): number => {
    if (at <= meanwhile.index) return at;
    const past = at - meanwhile.index - meanwhile.removed;
    return meanwhile.index + meanwhile.inserted.length + Math.max(0, past);
  };
  return (
    now.slice(0, moved(index)) + inserted + now.slice(moved(index + removed))
  );
}

export type Selection = { start: number; end: number };
/** A note's whole text and where the caret (or selection) is in it. */
export type TextState = Selection & { text: string };

/** The task box the shortcut and `[]` write. */
const NEW_BOX = '- [ ] ';
const BOX = /^(\s*)[-*+]\s+\[[ xX]\](?:\s+|$)/;
const LIST = /^(\s*)(?:[-*+]|\d+[.)])\s+/;
// More digits than nine is no list in Markdown, but a phone number, say.
const LIST_ITEM = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))\s+(\[[ xX]\](?:\s+|$))?/;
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

type Code = {
  from: number;
  to: number;
  /** What closes it, when that isn't there yet. */
  open: string | null;
};

/** The blocks of code between ``` or ~~~, one left open to the very end. */
function codeIn(text: string): Code[] {
  const all: Code[] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    const last = all.at(-1);
    const to = at + line.length;
    if (last?.open) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)?.[1];
      if (close?.startsWith(last.open)) {
        last.to = to;
        last.open = null;
      }
    } else {
      const open = /^\s*(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1];
      if (open) all.push({ from: at, to: text.length, open });
    }
    at = to + 1;
  }
  return all;
}

/**
 * The first line that is only `---` (the Markdown divider), with the line
 * breaks around it: where a note is split. In a block of code it is code.
 */
export function findBreak(text: string): { from: number; to: number } | null {
  if (!text.includes('---')) return null;
  const code = codeIn(text);
  for (const { index, 0: line } of text.matchAll(/^---[ \t]*$/gm)) {
    if (code.some(({ from, to }) => from < index && index <= to)) continue;
    const end = index + line.length;
    return { from: Math.max(0, index - 1), to: Math.min(text.length, end + 1) };
  }
  return null;
}

/**
 * The note with a `---` line at the caret, for the store to split there. The
 * blank lines on either side go with the break, so none is left at the end of
 * one note or the start of the next. In a blank note it is all there is: the
 * note then starts a section itself. In a block of code it goes under that.
 */
export function breakAt(text: string, { start, end }: Selection): string {
  if (text.trim() === '') return '---\n';
  const code = codeIn(text).find(
    ({ from, to, open }) => from < start && (start < to || open !== null)
  );
  if (code) {
    const closed = code.open === null ? text : `${text}\n${code.open}`;
    const at = code.open === null ? code.to : closed.length;
    return breakAt(closed, { start: at, end: at });
  }
  const before = text.slice(0, start).replace(/(\n[ \t]*)+$/, '');
  const after = text.slice(end).replace(/^([ \t]*\n)+/, '');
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
 * A task box as a field shows it: blank, as long as the `- [ ]` it stands
 * for, with the box itself drawn there (see TaskBoxes). So the Markdown is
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

/** A note as its field shows it: its boxes left blank. */
export const showBoxes = (text: string): string =>
  text.replace(
    WRITTEN,
    (_, indent: string, mark: string) =>
      indent + (mark === ' ' ? BLANK.open : BLANK.ticked)
  );

/**
 * The note behind what its field shows now, given the note as it was. What
 * was there is as it was; blanks typed (pasted, or brought back by the
 * browser's undo) are boxes again.
 */
export function readBoxes(prev: string, shown: string): string {
  const { index, removed, inserted } = diffEdit(showBoxes(prev), shown);
  const read = shown.replace(
    SHOWN,
    (_, indent: string, blank: string) =>
      indent + (blank === BLANK.open ? '- [ ]' : '- [x]')
  );
  return (
    prev.slice(0, index) +
    read.slice(index, index + inserted.length) +
    prev.slice(index + removed)
  );
}

/** How far into a line its box goes, the space after it too; 0 without one. */
const boxLength = (line: string): number =>
  /^[ \t]*[-*+] \[[ xX]\] +/.exec(line)?.[0].length ?? 0;

const lineAt = (text: string, from: number): string => {
  const to = text.indexOf('\n', from);
  return text.slice(from, to === -1 ? text.length : to);
};

/** Where the writing starts in a note: after the box, if it begins with one. */
export const textStart = (text: string): number => boxLength(lineAt(text, 0));

/** Backspace at the start of a note takes its blank first line off, else null. */
export function removeBlankHead(text: string, caret: number): TextState | null {
  const blank = /^[ \t]*\n/.exec(text);
  if (!blank || caret !== 0) return null;
  return { text: text.slice(blank[0].length), start: 0, end: 0 };
}

/** Backspace right after a task's box takes the box off, else null. */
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

export type TaskLine = {
  line: string;
  task: {
    indent: string;
    /** The `- [ ]` itself. */
    marker: string;
    checked: boolean;
    label: string;
  } | null;
};

/** A note's lines down to its last task; none when it has no tasks. */
export function taskLines(text: string): TaskLine[] {
  const lines = text.split('\n').map((line): TaskLine => {
    const m = /^([ \t]*)([-*+] \[([ xX])\]) +(.*)$/.exec(line);
    return {
      line,
      task: m && {
        indent: m[1],
        marker: m[2],
        checked: m[3] !== ' ',
        label: m[4],
      },
    };
  });
  return lines.slice(0, lines.findLastIndex(({ task }) => task) + 1);
}

/** What a key does beyond typing its character, or null. */
export function assistKey(
  key: string,
  text: string,
  caret: number
): TextState | null {
  if (key === 'Enter') return continueList(text, caret);
  if (key === ' ') return expandBox(text, caret);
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
