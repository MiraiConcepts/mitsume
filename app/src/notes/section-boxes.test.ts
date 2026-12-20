import { GRID, overlaps } from './canvas-math';
import { arrangeSections, boxAround, isTidy, makeRoom } from './section-boxes';

/** Between two sections. */
const GAP = (3 * GRID) / 2;

const box = (x: number, y: number, w = 320, h = 320) => ({ x, y, w, h });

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

describe('arrangeSections', () => {
  it('puts sections in even columns, each with its note over its photo', () => {
    const photos = [130, 0, 160, 0, 0, 256, 0, 192, 88, 0];
    const sections = photos.map((h, i) => [
      ...(h ? [{ id: `photo-${i}`, w: 192, h, words: false }] : []),
      { id: `note-${i}`, w: 192, h: 43, words: true },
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
      expect(w).toBe(256);
      expect((x - boxes[0].x) % (256 + GAP)).toBe(0);
    }
    expect(places.get('photo-0')!.x).toBe(places.get('note-0')!.x);
    expect(places.get('photo-0')!.y - places.get('note-0')!.y).toBe(59);
    // No holes: in a column each starts right under the one before it.
    for (const column of new Set(boxes.map(({ x }) => x))) {
      const down = boxes.filter(({ x }) => x === column);
      down
        .slice(1)
        .forEach(({ y }, i) => expect(y - (down[i].y + down[i].h)).toBe(GAP));
    }
  });
});
