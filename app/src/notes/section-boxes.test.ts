import { GRID, overlaps } from './canvas-math';
import {
  arrangeCards,
  arrangeSections,
  boxAround,
  isTidy,
  makeRoom,
  placeBox,
} from './section-boxes';

/** Between two sections: beside one, and over or under it with its bar. */
const GAP = GRID;
const GAP_DOWN = GRID + GAP;

const box = (x: number, y: number, w = 320, h = 320) => ({ x, y, w, h });

describe('arrangeCards', () => {
  const note = (h = 64, w = 192) => ({ w, h, words: true });
  const link = { w: 192, h: 192, words: false };
  const photo = { w: 192, h: 128, words: false };

  it('has the notes as one list, and links and photos beside it', () => {
    // A note, its link, a note, its link, four more lines and a photo.
    const cards = [note(), link, note(), link, note(192, 224), photo];
    const rects = arrangeCards(cards);
    expect(rects.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [240, 0],
      [0, 64],
      [240, 208],
      [0, 128],
      [240, 416],
    ]);
  });

  it('puts many photos in more columns, all of them clear of the list', () => {
    const cards = [note(320), ...Array.from({ length: 8 }, () => photo)];
    const [list, ...photos] = arrangeCards(cards);
    expect(new Set(photos.map(({ x }) => x)).size).toBeGreaterThan(1);
    for (const { x } of photos) expect(x).toBeGreaterThanOrEqual(list.w + 16);
    expect(isTidy([list, ...photos])).toBe(true);
  });

  it('has notes alone in one column, and photos alone in a block', () => {
    expect(arrangeCards([note(), note(), note()])).toEqual([
      { x: 0, y: 0, w: 192, h: 64 },
      { x: 0, y: 64, w: 192, h: 64 },
      { x: 0, y: 128, w: 192, h: 64 },
    ]);
    const four = arrangeCards([link, link, link, link]);
    expect(four.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [208, 0],
      [0, 208],
      [208, 208],
    ]);
  });
});

describe('makeRoom', () => {
  it('shoves along the boxes in the way of one that grew, and no others', () => {
    const was = box(0, 0);
    const grown = box(0, 0, 640);
    const [first, next, after, under] = makeRoom(
      [grown, box(384, 0), box(768, 0), box(0, 384)],
      0,
      was
    );
    expect(first).toEqual(grown);
    expect(next).toEqual(box(640 + GAP, 0));
    expect(after).toEqual(box(640 + 2 * GAP + 320, 0));
    expect(under).toEqual(box(0, 384));
  });

  it('clears the way for one dropped on others', () => {
    const boxes = [box(100, 100), box(0, 0), box(320, 320), box(0, 400)];
    const next = makeRoom(boxes, 0, null);
    expect(next[0]).toEqual(boxes[0]);
    expect(isTidy(next)).toBe(true);
    expect(overlaps(next[0], next[1])).toBe(false);
  });
});

describe('makeRoom, apart', () => {
  it('moves off a box that one was set down right against', () => {
    const [set, beside] = makeRoom(
      [box(320, 0), box(0, 0)],
      0,
      box(2000, 2000),
      undefined,
      true
    );
    expect(set).toEqual(box(320, 0));
    expect(beside).toEqual(box(-GAP, 0));
  });

  it('lets one be set down right over another: that one goes down', () => {
    // Just over it, nearer than boxes are kept, and not quite in line.
    const [set, under] = makeRoom(
      [box(32, -352), box(0, 0)],
      0,
      null,
      undefined,
      true
    );
    expect(set).toEqual(box(32, -352));
    expect(under).toEqual(box(0, -32 + GAP_DOWN));
  });

  it('leaves one that is as far off as boxes are kept', () => {
    const boxes = [box(320 + GAP, 0), box(0, 0)];
    expect(makeRoom(boxes, 0, null, undefined, true)).toEqual(boxes);
  });
});

describe('arrangeSections', () => {
  it('puts sections in even columns, with no holes', () => {
    const heights = [130, 43, 160, 43, 43, 256, 43, 192, 88, 43];
    const sections = heights.map((h, i) => [
      { id: `note-${i}`, w: 192, h, words: true },
    ]);
    const places = arrangeSections(
      sections.map((cards) => ({
        cards: cards.map((card) => ({ ...card, x: 0, y: 0 })),
        keep: false,
      }))
    );
    const boxes = sections.map(
      (cards) =>
        boxAround(cards.map(({ id, w, h }) => ({ ...places.get(id)!, w, h })))!
    );
    expect(isTidy(boxes)).toBe(true);
    for (const { x, w } of boxes) {
      // As much at the right as at the left.
      expect(w).toBe(192 + 2 * 22);
      expect((x - boxes[0].x) % (236 + GAP)).toBe(0);
    }
    // No holes: in a column each starts right under the one before it.
    for (const column of new Set(boxes.map(({ x }) => x))) {
      const down = boxes.filter(({ x }) => x === column);
      down
        .slice(1)
        .forEach(({ y }, i) =>
          expect(y - (down[i].y + down[i].h)).toBe(GAP_DOWN)
        );
    }
  });
});

describe('arrangeSections, wide ones', () => {
  it('puts two wide sections side by side, one gap apart', () => {
    const sections = [272, 416].map((h, i) => ({
      cards: [{ id: `note-${i}`, x: 0, y: 0, w: 560, h, words: true }],
      keep: false,
    }));
    const places = arrangeSections(sections);
    const [first, second] = sections.map(
      ({ cards: [card] }) => boxAround([{ ...card, ...places.get(card.id)! }])!
    );
    expect(second.y).toBe(first.y);
    expect(second.x - (first.x + first.w)).toBe(GAP);
  });
});

describe('boxAround', () => {
  it('is the same size wherever its cards are, between whole places too', () => {
    const card = { x: 0, y: 0, w: 560, h: 208 };
    const still = boxAround([card])!;
    for (const by of [0.1, 0.3, 17.7, 123.456, -98.7654321]) {
      const moved = boxAround([{ ...card, x: card.x + by, y: card.y + by }])!;
      expect([moved.w, moved.h]).toEqual([still.w, still.h]);
    }
  });
});

describe('placeBox', () => {
  it('puts a second wide section beside the first, not under it', () => {
    const first = { x: 0, y: 0, w: 624, h: 272 };
    const next = placeBox({ w: 624, h: 416 }, [first]);
    expect(next.y).toBe(0);
    expect(next.x).toBeGreaterThanOrEqual(first.w);
  });

  it('starts a row under them once the block is wide enough', () => {
    const row = [
      { x: 0, y: 0, w: 624, h: 272 },
      { x: 672, y: 0, w: 624, h: 416 },
    ];
    const next = placeBox({ w: 624, h: 272 }, row);
    expect(next.x).toBe(0);
    expect(next.y).toBeGreaterThanOrEqual(272);
  });
});

describe('arrangeSections, in a window', () => {
  const sections = Array.from({ length: 9 }, (_, i) => ({
    cards: [{ id: `note-${i}`, x: 0, y: 0, w: 192, h: 64, words: true }],
    keep: false,
  }));
  const boxesIn = (room: number) => {
    const places = arrangeSections(sections, room);
    return sections.map(
      ({ cards: [card] }) => boxAround([{ ...card, ...places.get(card.id)! }])!
    );
  };

  it('fills it across, and goes on downwards', () => {
    for (const [room, columns] of [
      [3 * 236 + 2 * GAP, 3],
      [3 * 236 + 2 * GAP - 1, 2],
      [100, 1],
    ]) {
      const boxes = boxesIn(room);
      expect(isTidy(boxes)).toBe(true);
      expect(new Set(boxes.map(({ x }) => x)).size).toBe(columns);
    }
  });
});
