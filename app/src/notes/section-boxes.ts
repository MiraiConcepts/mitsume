import {
  CENTER_SLOT,
  GRID,
  SLOT,
  boundsOf,
  overlaps,
  placeBlock,
} from './canvas-math';

import type { Point, Rect, Size } from './canvas-math';

/** The canvas's dots are this far apart: a box's edges are all on them. */
const DOT = GRID / 2;
/** Between a section's edge and its cards, and between those. */
const PAD = DOT;
/** At its sides more: words reach a card's own edge. */
const SIDE = GRID;
export const CARD_GAP = GRID / 2;
/** Between sections: room for the clip that sticks up from each. */
const BOX_GAP = (3 * GRID) / 2;

/**
 * How far a section's box reaches beyond its cards: `dot` is what their
 * width and height are made up to first, so that its far edges are on dots.
 */
export const BOX_PAD = { x: SIDE, y: PAD, dot: DOT } as const;

/** Up to the next dot. */
const onDot = (length: number): number => Math.ceil(length / DOT) * DOT;

/** The box around a section's cards; null without any. */
export const boxAround = (cards: readonly Rect[]): Rect | null => {
  const all = boundsOf(cards);
  return (
    all && {
      x: all.x - SIDE,
      y: all.y - PAD,
      w: onDot(all.w) + 2 * SIDE,
      h: onDot(all.h) + 2 * PAD,
    }
  );
};

/** Whether no box is over another: then each is kept clear of the rest. */
export const isTidy = (boxes: readonly Rect[]): boolean =>
  boxes.every((box, i) => !boxes.slice(i + 1).some((b) => overlaps(box, b)));

/** Where a new box goes among the others. */
export const placeBox = (size: Size, others: readonly Rect[]): Rect =>
  placeBlock(size, others, others, BOX_GAP);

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

const pushed = (other: Rect, box: Rect, way: Way, gap: number): Rect => {
  if (way === 'right') return { ...other, x: Math.ceil(box.x + box.w) + gap };
  if (way === 'down') return { ...other, y: Math.ceil(box.y + box.h) + gap };
  if (way === 'left') return { ...other, x: Math.floor(box.x - other.w) - gap };
  return { ...other, y: Math.floor(box.y - other.h) - gap };
};

/** So boxes shoving each other about can't go on for ever. */
const MOST_PUSHES = 500;

/**
 * The boxes once those that box `at`, grown from `was` or moved, now covers
 * have made way, and shoved along any in their way in turn. It stays itself.
 * Cards make way for each other just so, `gap` apart.
 */
export const makeRoom = (
  boxes: readonly Rect[],
  at: number,
  was: Rect | null,
  gap: number = BOX_GAP
): Rect[] => {
  const next = [...boxes];
  const movers: { i: number; way: Way | null }[] = [{ i: at, way: null }];
  let pushes = 0;
  for (let mover = movers.shift(); mover; mover = movers.shift()) {
    const { i, way } = mover;
    for (let j = 0; j < next.length; j += 1) {
      if (j === i || j === at || !overlaps(next[i], next[j])) continue;
      if ((pushes += 1) > MOST_PUSHES) return next;
      const to = way ?? wayOut(next[i], was, next[j]);
      next[j] = pushed(next[j], next[i], to, gap);
      movers.push({ i: j, way: to });
    }
  }
  return next;
};

/** A card to lay out; `words` for a note, rather than a photo or the like. */
export type Sized = Size & { words: boolean };

/** More columns than this are never needed to come out square. */
const MOST_COLUMNS = 12;

/**
 * Lays out things in columns of one width, each going to the highest place
 * there is, left first: in as many columns as come out square and full. Wide ones
 * take up more than one. Those from `from` on start below all before them.
 */
const inColumns = (
  sizes: readonly Size[],
  width: number,
  gap: number,
  from = 0
): Rect[] => {
  const spans = sizes.map(({ w }) =>
    Math.max(1, Math.ceil((w + gap) / (width + gap)))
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
    const ends = Array.from({ length: columns }, () => 0);
    const rects = sizes.map(({ w, h }, i): Rect => {
      if (i === from) ends.fill(Math.max(...ends));
      let at = 0;
      let y = Infinity;
      for (let column = 0; column + spans[i] <= columns; column += 1) {
        const top = Math.max(...ends.slice(column, column + spans[i]));
        if (top < y) [at, y] = [column, top];
      }
      ends.fill(y + Math.ceil(h) + gap, at, at + spans[i]);
      return { x: at * (width + gap), y, w, h };
    });
    const all = boundsOf(rects);
    // Square, but not by leaving much of it empty.
    const cost = all ? Math.max(all.w, all.h) + Math.sqrt(all.w * all.h) : 0;
    if (cost < least) [best, least] = [rects, cost];
  }
  return best;
};

/** A section as one card: its notes, and under them its photos. */
export const arrangeCards = (cards: readonly Sized[]): Rect[] => {
  const order = [
    ...cards.filter(({ words }) => words),
    ...cards.filter(({ words }) => !words),
  ];
  const rects = inColumns(
    order,
    SLOT,
    CARD_GAP,
    order.findIndex(({ words }) => !words)
  );
  return cards.map((card) => rects[order.indexOf(card)]);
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

/** Every section arranged, and all of them in even columns. */
export const arrangeSections = (
  sections: readonly ToArrange[]
): Map<string, Point> => {
  const places = new Map<string, Point>();
  const arranged = sections.map(({ cards, keep }) => {
    if (!keep) return arrangeCards(cards);
    const { x, y } = boundsOf(cards)!;
    return cards.map((card) => ({ ...card, x: card.x - x, y: card.y - y }));
  });
  const boxes = inColumns(
    arranged.map((rects) => boxAround(rects)!),
    SLOT + 2 * SIDE,
    BOX_GAP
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
