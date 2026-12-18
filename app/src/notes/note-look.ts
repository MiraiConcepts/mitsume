import { findLinks } from './links';
import { BULLET, HEADING, HELD, INLINE, ORDERED, QUOTE } from './markdown';
import { showBoxes, taskOf } from './text-edit';

import type { Selection, Task } from './text-edit';

/** How a run of a line looks in the notes. */
export type Run = {
  text: string;
  bold?: true;
  italic?: true;
  code?: true;
  link?: true;
  /** Markdown itself, like the `#` of a heading: there, but faint. */
  mark?: true;
};

/**
 * A line of a note as its field shows it, for drawing over it. The runs are
 * the line to the letter: nothing is taken out, or the caret would not be
 * where it looks to be.
 */
export type LookLine = {
  kind: 'heading' | 'quote' | 'plain';
  /** A heading's; 1 for anything else. */
  level: 1 | 2 | 3;
  task: Task | null;
  runs: Run[];
};

type Look = Omit<Run, 'text'>;

/** What a card makes of the same line: see parseMarkdown. */
function lookOf(line: string): LookLine {
  const task = taskOf(line);
  const looks: Look[] = Array.from({ length: line.length }, () => ({}));
  const put = (from: number, to: number, look: Look) => {
    for (let i = from; i < to; i++) looks[i] = { ...looks[i], ...look };
  };
  const heading = HEADING.exec(line);
  const quote = !heading && !task && QUOTE.exec(line);
  const body = (rest: string) => line.length - rest.length;
  let from = 0;
  if (heading) {
    from = body(heading[2]);
    put(from, line.length, { bold: true });
  } else if (task) from = body(task.label);
  else if (quote) from = body(quote[1]);
  else {
    const item = BULLET.exec(line) ?? ORDERED.exec(line);
    if (item) from = body(item.at(-1)!);
  }
  // A task's is blank, and has its box drawn there.
  if (!task) put(0, from, { mark: true });

  const links = findLinks(line).filter(({ start }) => start >= from);
  // Kept as long, so that every position holds.
  let text = line;
  for (const { start, end } of links)
    text = text.slice(0, start) + HELD.repeat(end - start) + text.slice(end);
  const codes: [number, number][] = [];
  for (const m of text.slice(from).matchAll(INLINE)) {
    const start = from + m.index;
    const end = start + m[0].length;
    const inner = m.slice(1).find((part) => part !== undefined)!;
    const edge = (m[0].length - inner.length) / 2;
    if (m[1] !== undefined) codes.push([start, end]);
    put(
      start + edge,
      end - edge,
      m[1] !== undefined
        ? { code: true }
        : edge === 2
          ? { bold: true }
          : { italic: true }
    );
    put(start, start + edge, { mark: true });
    put(end - edge, end, { mark: true });
  }
  for (const { start, end, label } of links) {
    // Inside code an address is only text.
    if (codes.some(([a, b]) => a <= start && end <= b)) continue;
    if (line[start] !== '[') {
      put(start, end, { link: true });
      continue;
    }
    put(start, end, { mark: true });
    for (let i = start + 1; i <= start + label.length; i++)
      looks[i] = { ...looks[i], mark: undefined, link: true };
  }

  const shown = showBoxes(line);
  const runs: Run[] = [];
  let last = '';
  looks.forEach((look, i) => {
    // The box of a task is a run of its own, not to be crossed out.
    const key = JSON.stringify(look) + (task !== null && i < from);
    if (i > 0 && key === last) runs[runs.length - 1].text += shown[i];
    else runs.push({ ...look, text: shown[i] });
    last = key;
  });
  return {
    kind: heading ? 'heading' : quote ? 'quote' : 'plain',
    level: (heading ? heading[1].length : 1) as LookLine['level'],
    task,
    runs,
  };
}

/** How far into each line the caret is, if it or a selection is there. */
export function placesIn(
  lines: readonly string[],
  caret: Selection | null
): (number | 'selected' | null)[] {
  let next = 0;
  return lines.map((line) => {
    const start = next;
    next += line.length + 1;
    if (!caret || caret.end < start || caret.start > start + line.length)
      return null;
    return caret.start === caret.end ? caret.start - start : 'selected';
  });
}

const isPlain = ({ kind, task, runs }: LookLine): boolean =>
  kind === 'plain' &&
  !task?.checked &&
  runs.every((run) => Object.keys(run).length === 1);

/**
 * A note's lines as they are to look, and whether any of that differs from
 * plain text: then they are `drawn` in place of the field's own. Plain text
 * is left to the field, and only its task boxes are drawn.
 */
export function noteLook(text: string): { drawn: boolean; lines: LookLine[] } {
  const lines = text.split('\n').map(lookOf);
  const drawn = !lines.every(isPlain);
  return {
    drawn,
    lines: drawn
      ? lines
      : lines.slice(0, lines.findLastIndex(({ task }) => task) + 1),
  };
}
