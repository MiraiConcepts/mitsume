import {
  CENTER_SLOT,
  GRID,
  SLOT,
  boundsOf,
  overlaps,
  placeBlock,
} from './canvas-math';

import type { Point, Rect, Size } from './canvas-math';

/** The canvas's dots are this far apart. */
const DOT = GRID / 2;
/** Between a section's top or bottom edge and its cards: two dots. */
const PAD = 2 * DOT;
/** At either side; at the left that is where the title and the words start.
 * Under its cards too: that is what is seen over them, the bar being over
 * the top of the box. */
const SIDE = 22;
export const CARD_GAP = GRID / 2;
/**
 * Between sections you see a square, every way: over one there is also its bar
 * (see BAR_RISE, 32), so one that stands higher needs more here. Whole squares,
 * as zoomed out only every other dot is there to line up with.
 */
export const BOX_GAP: Point = { x: GRID, y: 2 * GRID };
const each = (gap: number | Point): Point =>
  typeof gap === 'number' ? { x: gap, y: gap } : gap;

/**
 * How far a section's box reaches beyond its cards, the same at both sides
 * and over and under them. Its far edges are where that puts them, on a dot
 * or not: made up to the next one, there was more room at the right and
 * under than at the left and over.
 */
export const BOX_PAD = { x: SIDE, y: PAD, under: SIDE } as const;

/**
 * Up to the next dot. A length that is on one but for the last decimals, as
 * that of cards being moved is (their places are then not whole numbers),
 * stays on it: made up to the next, a box in your hand was now a dot larger
 * and now not, from one frame to the next.
 */
const onDot = (length: number): number =>
  Math.ceil((length - 1e-6) / DOT) * DOT;

/** The box around a section's cards; null without any. */
export const boxAround = (cards: readonly Rect[]): Rect | null => {
  const all = boundsOf(cards);
  return (
    all && {
      x: all.x - SIDE,
      y: all.y - PAD,
      w: Math.ceil(all.w - 1e-6) + 2 * SIDE,
      h: Math.ceil(all.h - 1e-6) + PAD + SIDE,
    }
  );
};

/** Whether no box is over another: then each is kept clear of the rest. */
export const isTidy = (boxes: readonly Rect[]): boolean =>
  boxes.every((box, i) => !boxes.slice(i + 1).some((b) => overlaps(box, b)));

/**
 * Sections together make a block this many times as wide as tall, not a
 * square one: a screen is wider than it is tall, and a section is itself
 * wide, so that two of them go side by side and not under each other.
 */
const WIDE = 2;

/** Where a new box goes among the others. */
export const placeBox = (size: Size, others: readonly Rect[]): Rect =>
  placeBlock(size, others, others, BOX_GAP, WIDE);

type Way = 'left' | 'right' | 'up' | 'down';

/** Which way `other` goes to get clear of `box`, which was `was` before. */
const wayOut = (box: Rect, was: Rect | null, other: Rect): Way => {
  if (was) {
    if (other.x >= was.x + was.w) return 'right';
    if (other.y >= was.y + was.h) return 'down';
    if (other.x + other.w <= was.x) return 'left';
    if (other.y + other.h <= was.y) return 'up';
  }
  const far: [Way, number][] = [
    ['right', box.x + box.w - other.x],
    ['down', box.y + box.h - other.y],
    ['left', other.x + other.w - box.x],
    ['up', other.y + other.h - box.y],
  ];
  return far.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
};

const pushed = (other: Rect, box: Rect, way: Way, gap: Point): Rect => {
  if (way === 'right') return { ...other, x: Math.ceil(box.x + box.w) + gap.x };
  if (way === 'down') return { ...other, y: Math.ceil(box.y + box.h) + gap.y };
  if (way === 'left')
    return { ...other, x: Math.floor(box.x - other.w) - gap.x };
  return { ...other, y: Math.floor(box.y - other.h) - gap.y };
};

/** So boxes shoving each other about can't go on for ever. */
const MOST_PUSHES = 500;

/**
 * The boxes once those that box `at`, grown from `was` or moved, now covers
 * have made way, and shoved along any in their way in turn. It stays itself.
 * Cards make way for each other just so, `gap` apart. With `apart`, one that
 * is nearer than `gap` is in the way as much as one that is covered: sections
 * are never put right up against each other.
 */
export const makeRoom = (
  boxes: readonly Rect[],
  at: number,
  was: Rect | null,
  between: number | Point = BOX_GAP,
  apart = false
): Rect[] => {
  const next = [...boxes];
  const gap = each(between);
  const reach = apart ? gap : { x: 0, y: 0 };
  const inTheWay = (box: Rect, other: Rect) =>
    overlaps(
      {
        x: box.x - reach.x,
        y: box.y - reach.y,
        w: box.w + 2 * reach.x,
        h: box.h + 2 * reach.y,
      },
      other
    );
  const movers: { i: number; way: Way | null }[] = [{ i: at, way: null }];
  let pushes = 0;
  for (let mover = movers.shift(); mover; mover = movers.shift()) {
    const { i, way } = mover;
    for (let j = 0; j < next.length; j += 1) {
      if (j === i || j === at || !inTheWay(next[i], next[j])) continue;
      if ((pushes += 1) > MOST_PUSHES) return next;
      const to = way ?? wayOut(next[i], was, next[j]);
      next[j] = pushed(next[j], next[i], to, gap);
      movers.push({ i: j, way: to });
    }
  }
  return next;
};

/** A card to lay out; `words` for a note, not a link, a photo or the like. */
export type Sized = Size & { words: boolean };

/** More columns than this are never needed to come out square. */
const MOST_COLUMNS = 12;

/** Less for a block that is square, but not by leaving much of it empty. */
const costOf = ({ w, h }: Size): number => Math.max(w, h) + Math.sqrt(w * h);

/**
 * Lays out things in this many columns of one width, each going to the highest
 * place there is, left first. Wide ones take up more than one.
 */
const inColumns = (
  sizes: readonly Size[],
  spans: readonly number[],
  columns: number
): Rect[] => {
  const ends = Array.from({ length: columns }, () => 0);
  return sizes.map(({ w, h }, i) => {
    let at = 0;
    let y = Infinity;
    for (let column = 0; column + spans[i] <= columns; column += 1) {
      const top = Math.max(...ends.slice(column, column + spans[i]));
      if (top < y) [at, y] = [column, top];
    }
    ends.fill(y + Math.ceil(h) + CARD_GAP, at, at + spans[i]);
    return { x: at * (SLOT + CARD_GAP), y, w, h };
  });
};

/**
 * A section as one card: its notes under each other as one list, with nothing
 * between them, and beside that its links, photos and files, both in their
 * order. Those are in as many columns as have it all come out square and full.
 */
export const arrangeCards = (cards: readonly Sized[]): Rect[] => {
  let down = 0;
  const notes: Rect[] = [];
  for (const { w, h } of cards.filter(({ words }) => words)) {
    notes.push({ x: 0, y: down, w, h });
    down += Math.ceil(h);
  }
  const list = boundsOf(notes);
  const beside = list ? onDot(list.w) + CARD_GAP : 0;

  const media = cards.filter(({ words }) => !words);
  const spans = media.map(({ w }) =>
    Math.max(1, Math.ceil((w + CARD_GAP) / (SLOT + CARD_GAP)))
  );
  const fewest = Math.max(1, ...spans);
  const most = Math.max(
    fewest,
    Math.min(
      MOST_COLUMNS,
      spans.reduce((a, b) => a + b, 0)
    )
  );
  let best: Rect[] = [];
  let least = Infinity;
  for (let columns = fewest; columns <= most; columns += 1) {
    const rects = inColumns(media, spans, columns).map((rect) => ({
      ...rect,
      x: rect.x + beside,
    }));
    const all = boundsOf([...notes, ...rects]);
    const cost = all ? costOf(all) : 0;
    if (cost < least) [best, least] = [rects, cost];
  }
  let [note, other] = [0, 0];
  return cards.map(({ words }) => (words ? notes[note++] : best[other++]));
};

/** Whether a section's cards are just as arrangeCards puts them. */
export const isArranged = (
  cards: readonly (Rect & { words: boolean })[]
): boolean => {
  const is = boundsOf(cards);
  const would = arrangeCards(cards);
  const at = boundsOf(would);
  return (
    !is ||
    !at ||
    cards.every(
      ({ x, y }, i) =>
        Math.abs(x - is.x - (would[i].x - at.x)) < 1 &&
        Math.abs(y - is.y - (would[i].y - at.y)) < 1
    )
  );
};

/** A section to arrange; one to `keep` has its cards stay as they are. */
export type ToArrange = {
  cards: readonly (Sized & Point & { id: string })[];
  keep: boolean;
};

/**
 * Boxes of any widths put together `gap` apart, in their order: each goes to
 * the highest place there is for it within some width, left first, and of
 * the widths tried (each one the first few side by side) the one is kept
 * whose block comes out nearest `wide` times as wide as tall, and full.
 * Columns of one width left a wide box much further from the next than `gap`.
 * With `room` that is the width, however tall it gets.
 */
const packed = (
  sizes: readonly Size[],
  gap: Point,
  wide: number,
  room?: number
): Rect[] => {
  const within = (most: number): Rect[] => {
    const rects: Rect[] = [];
    for (const { w, h } of sizes) {
      let best: Point | null = null;
      for (const x of [0, ...rects.map((rect) => rect.x + rect.w + gap.x)]) {
        if (x > 0 && x + w > most) continue;
        // Under all that is over this stretch, or `gap` to either side.
        const y = Math.max(
          0,
          ...rects
            .filter(
              (rect) => x < rect.x + rect.w + gap.x && rect.x < x + w + gap.x
            )
            .map((rect) => rect.y + Math.ceil(rect.h) + gap.y)
        );
        if (!best || y < best.y || (y === best.y && x < best.x))
          best = { x, y };
      }
      rects.push({ ...best!, w, h });
    }
    return rects;
  };
  if (room !== undefined) return within(room);
  let best: Rect[] = [];
  let least = Infinity;
  let across = -gap.x;
  for (const { w } of sizes) {
    across += w + gap.x;
    const rects = within(across);
    const all = boundsOf(rects)!;
    const side = all.w / wide;
    const cost = Math.max(side, all.h) + Math.sqrt(side * all.h);
    if (cost < least) [best, least] = [rects, cost];
  }
  return best;
};

/**
 * Every section arranged, and all of them packed together: no wider than
 * `room`, when there is one, but for a section that is wider by itself.
 */
export const arrangeSections = (
  sections: readonly ToArrange[],
  room?: number
): Map<string, Point> => {
  const places = new Map<string, Point>();
  const arranged = sections.map(({ cards, keep }) => {
    if (!keep) return arrangeCards(cards);
    const { x, y } = boundsOf(cards)!;
    return cards.map((card) => ({ ...card, x: card.x - x, y: card.y - y }));
  });
  const boxes = packed(
    arranged.map((rects) => boxAround(rects)!),
    BOX_GAP,
    WIDE,
    room
  );
  // The first one's first card goes in the middle.
  sections.forEach(({ cards }, i) =>
    cards.forEach(({ id }, j) =>
      places.set(id, {
        x: CENTER_SLOT.x + boxes[i].x + arranged[i][j].x,
        y: CENTER_SLOT.y + boxes[i].y + arranged[i][j].y,
      })
    )
  );
  return places;
};
