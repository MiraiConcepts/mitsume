import { GRID, LONG_WIDTH, NARROWEST, SLOT, tallest } from './canvas-math';
import { soleLink } from './links';
import { parseMarkdown } from './markdown';

import type { Size } from './canvas-math';
import type { Block } from './markdown';

/** A text card's letters. They never shrink to fit. */
export const CARD_FONT = 25;
/** As in the notes: 26 for letters of 16. */
export const CARD_LINE = 1.625;
export const HEADING_SCALE = { 1: 1.5, 2: 1.3, 3: 1.15 } as const;
/** A task's box, and the room after it, for letters of size 1: as in the notes. */
export const TASK_BOX = 1.1;
export const TASK_GAP = 0.55;
/** Above and below its words. */
export const CARD_PADDING = 4;

/** Our font's letters are all this wide, for their size; CJK ones are square. */
const LETTER = 0.54;
/** But for what a field shows in place of signs (see showBoxes). */
const BLANK: Record<string, number> = { '\u2006': 0.025, '\u200B': 0 };
const SQUARE =
  /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\p{Extended_Pictographic}]/u;
/** How wide a text is on one line, for a font of size 1. */
export const lettersWidth = (text: string): number =>
  [...text].reduce(
    (sum, c) => sum + (BLANK[c] ?? (SQUARE.test(c) ? 1 : LETTER)),
    0
  );

/** What is before a line's words, as CardMarkdown draws it. */
const leadOf = (block: Block): number => {
  if (block.kind === 'task')
    return (block.indent + TASK_BOX + TASK_GAP) * CARD_FONT;
  if (block.kind === 'bullet') return block.indent * CARD_FONT + CARD_FONT + 8;
  if (block.kind === 'ordered')
    return (
      block.indent * CARD_FONT +
      Math.max(CARD_FONT, lettersWidth(block.marker) * CARD_FONT) +
      8
    );
  return block.kind === 'quote' ? 15 : 0;
};

/** How many lines these words take up in this much room. */
function linesOf(words: string, room: number, font: number): number {
  let lines = 1;
  let used = 0;
  for (const word of words.split(/(?<=\s)/)) {
    const wide = lettersWidth(word.trimEnd()) * font;
    if (used > 0 && used + wide > room) {
      lines += 1;
      used = 0;
    }
    const full = lettersWidth(word) * font;
    if (wide > room) {
      // Broken over as many lines as it needs; the next goes on after it.
      lines += Math.ceil(wide / room) - 1;
      used = (wide % Math.max(room, 1)) + full - wide;
    } else used += full;
  }
  return lines;
}

/** How high a picture of a page or a video is on a card this wide. */
export const pictureHeight = (width: number): number =>
  Math.round((width * 9) / 16);
/** Under it, its title and site: a new card is then exactly square. */
const LINK_WORDS = 84;

/** How high a link's card is, by its width alone; a video's is no other. */
export const linkHeight = (width: number): number =>
  pictureHeight(width) + LINK_WORDS;

/** The card of a link, as it comes. */
export const LINK_SIZE: Size = { w: SLOT, h: linkHeight(SLOT) };

const rowsOf = (text: string) =>
  parseMarkdown(text).map((block) => ({
    words:
      block.kind === 'blank' ? '' : block.inline.map((i) => i.text).join(''),
    lead: leadOf(block),
    font:
      CARD_FONT * (block.kind === 'heading' ? HEADING_SCALE[block.level] : 1),
  }));

/** In whole squares; a little over, for a letter that is wider than most. */
const squares = (width: number): number => Math.ceil((width + 2) / GRID) * GRID;

/**
 * How narrow you can make a note's card: its longest word still fits on a
 * line. One longer than a slot, like an address, is broken instead.
 */
export function narrowest(text: string): number {
  if (soleLink(text)) return NARROWEST;
  const longest = Math.max(
    ...rowsOf(text).map(
      ({ words, lead, font }) =>
        lead + Math.max(...words.split(/\s+/).map(lettersWidth)) * font
    )
  );
  return Math.min(SLOT, Math.max(NARROWEST, squares(longest)));
}

/**
 * The size that suits a note: as wide as its longest line, though no less than
 * a slot or more than two, and as high as that then needs. The height is
 * worked out, so that others can make way at once; the card corrects it by
 * what it measures.
 */
export function fitText(text: string): Size {
  if (soleLink(text)) return LINK_SIZE;
  const rows = rowsOf(text);
  const longest = Math.max(
    ...rows.map(({ words, lead, font }) => lead + lettersWidth(words) * font)
  );
  const w = Math.min(LONG_WIDTH, Math.max(SLOT, squares(longest)));
  const h = rows.reduce(
    (sum, { words, lead, font }) =>
      sum + linesOf(words, w - lead, font) * font * CARD_LINE,
    2 * CARD_PADDING
  );
  return { w, h: Math.min(Math.round(h), tallest(w)) };
}
