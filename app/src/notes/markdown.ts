import { findLinks } from './links';

/**
 * The small slice of Markdown a card shows formatted: headings, task
 * boxes, bullet and numbered lists, quotes, and bold / italic / code / links inside
 * a line.
 * Line-based on purpose — every block knows the line it came from, so a
 * tick on the card can be written back into the note's text exactly there.
 */

export type Inline = {
  text: string;
  bold?: true;
  italic?: true;
  code?: true;
  /** The address this opens. */
  link?: string;
};

export type Block =
  | { kind: 'heading'; line: number; level: 1 | 2 | 3; inline: Inline[] }
  | {
      kind: 'task';
      line: number;
      indent: number;
      checked: boolean;
      inline: Inline[];
    }
  | { kind: 'bullet'; line: number; indent: number; inline: Inline[] }
  | {
      kind: 'ordered';
      line: number;
      indent: number;
      marker: string;
      inline: Inline[];
    }
  | { kind: 'quote'; line: number; inline: Inline[] }
  | { kind: 'paragraph'; line: number; inline: Inline[] }
  | { kind: 'blank'; line: number };

export const HEADING = /^ {0,3}(#{1,3})\s+(.*)$/;
const TASK = /^(\s*)[-*+]\s+\[([ xX])\](?:\s+(.*))?$/;
export const BULLET = /^(\s*)[-*+]\s+(.*)$/;
export const QUOTE = /^ {0,3}>\s?(.*)$/;
export const ORDERED = /^(\s*)(\d+[.)])\s+(.*)$/;

/** Two spaces (or a tab) of leading whitespace is one level of nesting. */
const indentOf = (lead: string): number =>
  Math.floor(lead.replace(/\t/g, '  ').length / 2);

export function parseMarkdown(text: string): Block[] {
  return text.split('\n').map((raw, line): Block => {
    if (raw.trim() === '') return { kind: 'blank', line };
    let m = HEADING.exec(raw);
    if (m)
      return {
        kind: 'heading',
        line,
        level: m[1].length as 1 | 2 | 3,
        inline: parseInline(m[2]),
      };
    m = TASK.exec(raw);
    if (m)
      return {
        kind: 'task',
        line,
        indent: indentOf(m[1]),
        checked: m[2] !== ' ',
        inline: parseInline(m[3] ?? ''),
      };
    m = BULLET.exec(raw);
    if (m)
      return {
        kind: 'bullet',
        line,
        indent: indentOf(m[1]),
        inline: parseInline(m[2]),
      };
    m = ORDERED.exec(raw);
    if (m)
      return {
        kind: 'ordered',
        line,
        indent: indentOf(m[1]),
        marker: m[2],
        inline: parseInline(m[3]),
      };
    m = QUOTE.exec(raw);
    if (m) return { kind: 'quote', line, inline: parseInline(m[1]) };
    return { kind: 'paragraph', line, inline: parseInline(raw) };
  });
}

// `code` first so nothing inside it is read as emphasis; ** before *.
export const INLINE =
  /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|\*([^*\s](?:[^*]*[^*\s])?)\*|_([^_\s](?:[^_]*[^_\s])?)_/g;

/** Stands in for a link while the emphasis around it is read. */
export const HELD = '\uE000';

/**
 * Bold, italic and code spans and links within one line; the rest is plain
 * text. Links are lifted out first, so an address's own `_` and `*` are never
 * taken for emphasis, and put back into whichever span they fell in.
 */
export function parseInline(line: string): Inline[] {
  const links = line.includes(HELD) ? [] : findLinks(line);
  if (links.length === 0) return parseEmphasis(line);
  let text = '';
  let last = 0;
  for (const { start, end } of links) {
    text += line.slice(last, start) + HELD;
    last = end;
  }
  text += line.slice(last);
  let next = 0;
  return parseEmphasis(text).flatMap((span): Inline[] => {
    const parts = span.text.split(HELD);
    if (span.code) {
      // Inside code an address is only text: back as it was written.
      const written = parts.reduce((before, after) => {
        const { start, end } = links[next++];
        return before + line.slice(start, end) + after;
      });
      return [{ ...span, text: written }];
    }
    return parts
      .flatMap((part, i): Inline[] => {
        const plain = { ...span, text: part };
        if (i === 0) return [plain];
        const { label, url } = links[next++];
        return [{ ...span, text: label, link: url }, plain];
      })
      .filter((part) => part.text !== '');
  });
}

function parseEmphasis(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], code: true });
    else if (m[2] !== undefined || m[3] !== undefined)
      out.push({ text: m[2] ?? m[3], bold: true });
    else out.push({ text: m[4] ?? m[5], italic: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/**
 * The note with the task box on `line` flipped (`[ ]` ↔ `[x]`); unchanged
 * when that line isn't a task.
 */
export function toggleTask(text: string, line: number): string {
  const lines = text.split('\n');
  const m = TASK.exec(lines[line] ?? '');
  if (!m) return text;
  const box = lines[line].indexOf('[', m[1].length);
  const next = m[2] === ' ' ? 'x' : ' ';
  lines[line] =
    lines[line].slice(0, box + 1) + next + lines[line].slice(box + 2);
  return lines.join('\n');
}
