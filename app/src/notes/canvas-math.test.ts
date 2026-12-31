import {
  CENTER_SLOT,
  DECAY_DECELERATION,
  FIT_MARGIN,
  FOCUS_MARGIN,
  FOCUS_ZOOM_MAX,
  GRID,
  HOME_ZOOM,
  SLOT,
  LONG_WIDTH,
  ZOOM_MAX,
  ZOOM_MIN,
  boundsOf,
  chooseFocusTarget,
  clampZoom,
  enlargeCard,
  fitCamera,
  focusCamera,
  growCard,
  inView,
  keptZooming,
  overlaps,
  placeBlock,
  projectDecay,
  resizeRect,
  resizeRectFree,
  resizeSide,
  roomAcross,
  screenToWorld,
  snap,
  snapSize,
  tallest,
  textCardSize,
  topLeftCamera,
  worldToScreen,
  zoomAtPoint,
  zoomPercent,
} from './canvas-math';

import type { Rect } from './canvas-math';

/** The slot `col` across and `row` down from the centre one. */
const slot = (col: number, row: number): Rect => ({
  x: CENTER_SLOT.x + col * (SLOT + GRID),
  y: CENTER_SLOT.y + row * (SLOT + GRID),
  w: SLOT,
  h: SLOT,
});

describe('snap', () => {
  it('rounds to the nearest grid multiple', () => {
    expect(snap(0)).toBe(0);
    expect(snap(15)).toBe(0);
    expect(snap(16)).toBe(GRID);
    expect(snap(-17)).toBe(-GRID);
    expect(snap(95)).toBe(3 * GRID);
  });

  it('snapSize never drops below one cell', () => {
    expect(snapSize(1)).toBe(GRID);
    expect(snapSize(0)).toBe(GRID);
    expect(snapSize(100)).toBe(96);
  });
});

describe('clampZoom', () => {
  it('clamps to the zoom range', () => {
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(100)).toBe(ZOOM_MAX);
    expect(clampZoom(1)).toBe(1);
  });
});

describe('screenToWorld / worldToScreen', () => {
  it('round-trips a point through the camera', () => {
    const camera = { x: 120, y: -60, zoom: 1.5 };
    const p = { x: 333, y: 77 };
    const back = worldToScreen(camera, screenToWorld(camera, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });
});

describe('zoomAtPoint', () => {
  it('keeps the world point under the cursor fixed', () => {
    const camera = { x: 100, y: 50, zoom: 1 };
    const cursor = { x: 300, y: 200 };
    const before = screenToWorld(camera, cursor);
    const zoomed = zoomAtPoint(camera, cursor, 2);
    const after = screenToWorld(zoomed, cursor);
    expect(zoomed.zoom).toBe(2);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('holds the invariant when the requested zoom is clamped', () => {
    const camera = { x: -40, y: 10, zoom: 2 };
    const cursor = { x: 10, y: 500 };
    const before = screenToWorld(camera, cursor);
    const zoomed = zoomAtPoint(camera, cursor, 999);
    const after = screenToWorld(zoomed, cursor);
    expect(zoomed.zoom).toBe(ZOOM_MAX);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
});

describe('resizeRect', () => {
  const rect = { x: 64, y: 96, w: 128, h: 64 };

  it('se: grows width to the snapped size, height follows aspect, origin fixed', () => {
    const r = resizeRect(rect, 'se', 70); // 128+70=198 → snaps to 192
    expect(r).toEqual({ x: 64, y: 96, w: 192, h: 96 });
  });

  it('nw: opposite corner stays fixed (x/y shift by the delta)', () => {
    const r = resizeRect(rect, 'nw', 64); // dragging left edge right → shrink
    expect(r.w).toBe(64);
    expect(r.h).toBe(32);
    // bottom-right corner unchanged:
    expect(r.x + r.w).toBe(rect.x + rect.w);
    expect(r.y + r.h).toBe(rect.y + rect.h);
  });

  it('never shrinks below one grid cell', () => {
    const r = resizeRect(rect, 'se', -1000);
    expect(r.w).toBe(GRID);
    expect(r.h).toBeGreaterThanOrEqual(1);
  });

  it('ne: keeps bottom-left fixed', () => {
    const r = resizeRect(rect, 'ne', 64); // 128+64=192 exact
    expect(r.w).toBe(192);
    expect(r.x).toBe(rect.x);
    expect(r.y + r.h).toBe(rect.y + rect.h);
  });
});

describe('resizeRectFree', () => {
  const rect = { x: 64, y: 96, w: 128, h: 64 };

  it('follows the pointer exactly (no snapping), aspect locked', () => {
    const r = resizeRectFree(rect, 'se', 70);
    expect(r.w).toBeCloseTo(198);
    expect(r.h).toBeCloseTo(99);
    expect(r.x).toBe(64);
    expect(r.y).toBe(96);
  });

  it('keeps the opposite corner fixed for nw', () => {
    const r = resizeRectFree(rect, 'nw', 30);
    expect(r.x + r.w).toBeCloseTo(rect.x + rect.w);
    expect(r.y + r.h).toBeCloseTo(rect.y + rect.h);
  });

  it('floors at one grid cell', () => {
    const r = resizeRectFree(rect, 'se', -1000);
    expect(r.w).toBe(GRID);
  });
});

describe('resizeSide', () => {
  const rect = { x: 64, y: 96, w: 256, h: 100 };

  it('changes the width alone, the other side fixed', () => {
    expect(resizeSide(rect, 'e', 70)).toEqual({ ...rect, w: 326 });
    expect(resizeSide(rect, 'w', 70)).toEqual({ ...rect, x: 134, w: 186 });
  });

  it('goes by the grid when let go', () => {
    expect(resizeSide(rect, 'e', 70, true).w).toBe(320);
    const left = resizeSide(rect, 'w', -70, true);
    expect(left.w).toBe(320);
    expect(left.x + left.w).toBe(rect.x + rect.w);
  });

  it('stays wide enough to read, and never jumps wider for it', () => {
    expect(resizeSide(rect, 'e', -1000).w).toBe(4 * GRID);
    const slim = { ...rect, w: 64 };
    expect(resizeSide(slim, 'e', -1000).w).toBe(64);
  });
});

describe('a long note', () => {
  it('is widened by itself, unless you chose its width', () => {
    expect(textCardSize(SLOT, 5000).w).toBeGreaterThan(SLOT);
    expect(textCardSize(SLOT, 5000, true).w).toBe(SLOT);
  });
});

describe('projectDecay', () => {
  it('matches the decay curve integral (~0.4995·v for d=0.998)', () => {
    expect(DECAY_DECELERATION).toBe(0.998); // reanimated withDecay default
    expect(projectDecay(1000)).toBeCloseTo(499.5, 0);
  });

  it('is odd-symmetric and zero at rest', () => {
    expect(projectDecay(0)).toBe(0);
    expect(projectDecay(-800)).toBeCloseTo(-projectDecay(800));
  });
});

describe('chooseFocusTarget', () => {
  // Landing viewport at zoom 1 covers world [0..800]×[0..600];
  // margin box [48..752]×[48..552]; per-axis pull cap 400/300.
  const viewport = { w: 800, h: 600 };
  const natural = { x: 0, y: 0, zoom: 1 };

  it('returns null on an empty canvas', () => {
    expect(chooseFocusTarget(natural, viewport, [])).toBeNull();
  });

  it('returns null before the viewport has been measured', () => {
    const items = [{ x: 100, y: 100, w: 50, h: 50 }];
    expect(chooseFocusTarget(natural, { w: 0, h: 0 }, items)).toBeNull();
  });

  it('returns null when the nearest image is already fully in view', () => {
    const items = [{ x: 100, y: 100, w: 200, h: 150 }];
    expect(chooseFocusTarget(natural, viewport, items)).toBeNull();
  });

  it('keeps the natural landing when the nearest image is framed, even if a farther one is clipped', () => {
    const items = [
      { x: 300, y: 250, w: 100, h: 100 }, // framed, nearest
      { x: 900, y: 280, w: 120, h: 40 }, // clipped, farther
    ];
    expect(chooseFocusTarget(natural, viewport, items)).toBeNull();
  });

  it('nudges a half-clipped image inside the margin (overshoot correction)', () => {
    const items = [{ x: 700, y: 200, w: 200, h: 150 }];
    // right edge 900 → margin limit 752 ⇒ dx = −148, y already fine
    expect(chooseFocusTarget(natural, viewport, items)).toEqual({
      x: -148,
      y: 0,
      zoom: 1,
    });
  });

  it('pulls a just-off-screen image into view (undershoot correction)', () => {
    const items = [{ x: 850, y: 200, w: 100, h: 100 }];
    // right edge 950 → 752 ⇒ dx = −198
    expect(chooseFocusTarget(natural, viewport, items)).toEqual({
      x: -198,
      y: 0,
      zoom: 1,
    });
  });

  it('ignores images beyond the search reach', () => {
    const items = [{ x: 1450, y: 250, w: 100, h: 100 }]; // center 1100px out
    expect(chooseFocusTarget(natural, viewport, items)).toBeNull();
  });

  it('gives up rather than pull more than the cap', () => {
    const items = [{ x: 1100, y: 200, w: 100, h: 100 }]; // needs a 448px pull
    expect(chooseFocusTarget(natural, viewport, items)).toBeNull();
  });

  it('falls through to a neighbour when the nearest needs an over-cap pull', () => {
    const items = [
      { x: 380, y: -270, w: 40, h: 40 }, // nearest, needs dy=318 > 300 cap
      { x: 900, y: 280, w: 120, h: 40 }, // farther, dx=−268 fits
    ];
    expect(chooseFocusTarget(natural, viewport, items)).toEqual({
      x: -268,
      y: 0,
      zoom: 1,
    });
  });

  it('leaves an axis alone when the image is wider than the viewport', () => {
    const items = [{ x: -100, y: 700, w: 1000, h: 100 }];
    // x oversized (1000 > 800−2·margin) ⇒ untouched; bottom 800 → 552 ⇒ −248
    expect(chooseFocusTarget(natural, viewport, items)).toEqual({
      x: 0,
      y: -248,
      zoom: 1,
    });
  });

  it('frames in screen space at any zoom', () => {
    const zoomed = { x: -200, y: 0, zoom: 2 };
    const items = [{ x: 380, y: 50, w: 100, h: 100 }];
    // screen rect x 560..760 → right limit 752 ⇒ dx = −8; y fits
    expect(chooseFocusTarget(zoomed, viewport, items)).toEqual({
      x: -208,
      y: 0,
      zoom: 2,
    });
  });

  it('honors the margin exactly', () => {
    const items = [{ x: -60, y: 200, w: 100, h: 100 }];
    const target = chooseFocusTarget(natural, viewport, items);
    // left edge lands exactly on the margin: −60 + dx = FOCUS_MARGIN
    expect(target).toEqual({ x: FOCUS_MARGIN + 60, y: 0, zoom: 1 });
  });
});

describe('placeBlock', () => {
  const square = { w: SLOT, h: SLOT };
  const fill = (sizes: { w: number; h: number }[]) => {
    const placed: Rect[] = [];
    for (const size of sizes) placed.push(placeBlock(size, placed));
    return placed;
  };

  it('starts in the middle, and fills a square row by row', () => {
    expect(fill(Array.from({ length: 6 }, () => square))).toEqual([
      slot(0, 0),
      slot(1, 0),
      slot(0, 1),
      slot(1, 1),
      slot(2, 0),
      slot(2, 1),
    ]);
  });

  it('keeps tall photos added one at a time in a block, not a strip', () => {
    const placed = fill(Array.from({ length: 20 }, () => ({ w: 192, h: 416 })));
    const { w, h } = boundsOf(placed)!;
    expect(Math.max(w, h) / Math.min(w, h)).toBeLessThan(1.5);
    placed.forEach((a, i) =>
      placed.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false))
    );
  });

  it('refills a place, and covers nothing that is not in its group', () => {
    const group = [slot(0, 0), slot(1, 1)];
    expect(placeBlock(square, group)).toEqual(slot(1, 0));
    expect(placeBlock(square, group, [...group, slot(1, 0)])).toEqual(
      slot(0, 1)
    );
  });
});

describe('fitCamera', () => {
  const viewport = { w: 1000, h: 800 };
  const fits = (camera: ReturnType<typeof fitCamera>, rect: Rect) => {
    const left = rect.x * camera.zoom + camera.x;
    const top = rect.y * camera.zoom + camera.y;
    return (
      left >= FIT_MARGIN - 0.01 &&
      top >= FIT_MARGIN - 0.01 &&
      left + rect.w * camera.zoom <= viewport.w - FIT_MARGIN + 0.01 &&
      top + rect.h * camera.zoom <= viewport.h - FIT_MARGIN + 0.01
    );
  };

  it('puts cards at the top left, however few', () => {
    const card = { x: -112, y: -112, w: 448, h: 320 };
    const { x, y, zoom } = fitCamera(viewport, [card]);
    expect(zoom).toBe(HOME_ZOOM);
    expect(x + card.x * zoom).toBeCloseTo(FIT_MARGIN);
    expect(y + card.y * zoom).toBeCloseTo(FIT_MARGIN);
  });

  it('has what is as wide as the room there is at 100%, however tall', () => {
    const w = roomAcross(viewport);
    expect(fitCamera(viewport, [{ x: 0, y: 0, w, h: 100 }]).zoom).toBeCloseTo(
      HOME_ZOOM
    );
    const { x, y, zoom } = topLeftCamera([{ x: 64, y: 32, w, h: 9000 }]);
    expect(zoom).toBe(HOME_ZOOM);
    expect(64 * zoom + x).toBeCloseTo(FIT_MARGIN);
    expect(32 * zoom + y).toBeCloseTo(FIT_MARGIN);
  });

  it('fits a wide row of cards from edge to edge', () => {
    const aside = { x: 0, y: 0, w: 4000, h: 500 };
    const { x, zoom } = fitCamera(viewport, [aside]);
    expect(x).toBeCloseTo(FIT_MARGIN);
    expect(4000 * zoom).toBeCloseTo(1000 - 2 * FIT_MARGIN);
  });

  it('has the first card go to the top left with no cards yet', () => {
    const { x, y, w, h } = slot(0, 0);
    const box = { x: x - GRID, y: y - GRID, w: w + 2 * GRID, h: h + 2 * GRID };
    const empty = fitCamera(viewport, []);
    expect(empty).toEqual(fitCamera(viewport, [box]));
  });

  it('frames two rings at 100% in a desktop-sized canvas', () => {
    const camera = fitCamera(viewport, []);
    expect(camera.zoom).toBe(HOME_ZOOM);
  });

  it('zooms out to reach a card far from the centre', () => {
    const far = { x: 2000, y: -1500, w: 192, h: 192 };
    const camera = fitCamera(viewport, [slot(0, 0), far]);
    expect(camera.zoom).toBeLessThan(fitCamera(viewport, []).zoom);
    expect(fits(camera, far)).toBe(true);
  });

  it('never zooms in past the 100% of the readout', () => {
    expect(fitCamera({ w: 5000, h: 5000 }, []).zoom).toBe(HOME_ZOOM);
    expect(zoomPercent(HOME_ZOOM)).toBe(100);
  });
});

describe('focusCamera', () => {
  const viewport = { w: 1000, h: 800 };
  const card = { x: 448, y: -96, w: 192, h: 192 };

  it('puts the card in the middle of the viewport', () => {
    const camera = focusCamera(viewport, card);
    const midX = (card.x + card.w / 2) * camera.zoom + camera.x;
    const midY = (card.y + card.h / 2) * camera.zoom + camera.y;
    expect(midX).toBeCloseTo(500);
    expect(midY).toBeCloseTo(400);
  });

  it('stops at full size for a small card', () => {
    expect(focusCamera(viewport, card).zoom).toBe(FOCUS_ZOOM_MAX);
  });

  it('zooms out to fit a tall card with the margin', () => {
    const tall = { ...card, h: 1600 };
    const camera = focusCamera(viewport, tall);
    expect(tall.h * camera.zoom).toBeLessThanOrEqual(800 - 2 * 48 + 0.01);
  });
});

describe('keptZooming', () => {
  const axis = { lo: -2000, hi: 1000, span: 1000, near: 48, end: 48 };
  const floor = (1000 - 96) / 3000;
  /** Zooms about `anchor` in small steps, as a pinch does. */
  const run = (from: number, was: number, to: number, anchor: number) => {
    let t = from;
    let z = was;
    for (let i = 1; i <= 50; i += 1) {
      const zoom = was + ((to - was) * i) / 50;
      const next = anchor - ((anchor - t) * zoom) / z;
      t = keptZooming({ from: t, to: next, was: z, zoom }, axis, floor);
      z = zoom;
    }
    return t;
  };

  it('has all of it on screen once zoomed out, whatever it was about', () => {
    for (const anchor of [0, 300, 1000])
      // The last one starts off the end of it, as going to a card can.
      for (const from of [500, 2048, 2500]) {
        const t = run(from, 1, floor, anchor);
        expect(axis.lo * floor + t).toBeCloseTo(48);
        expect(axis.hi * floor + t).toBeCloseTo(952);
      }
  });

  it('keeps what is under the pointer there where nothing is in the way', () => {
    const t = run(500, 1, 2, 300);
    expect(t).toBeCloseTo(300 - (300 - 500) * 2);
  });

  it('does not jump when it starts off the end of it', () => {
    const next = keptZooming(
      { from: 2500, to: 2498, was: 1, zoom: 0.999 },
      axis,
      floor
    );
    expect(Math.abs(next - 2500)).toBeLessThan(5);
  });
});

describe('growCard', () => {
  const right = slot(1, 0);
  const below = (rect: Rect, rows: number) => ({
    ...rect,
    y: rect.y + rows * (rect.h + GRID),
  });

  it('grows down, pushing its column down', () => {
    const under = { id: 'under', rect: below(right, 1) };
    const aside = { id: 'aside', rect: { ...right, x: right.x + 500 } };
    const { rect, moves } = growCard(right, right.h + 64, [under, aside]);
    expect(rect).toEqual({ ...right, h: right.h + 64 });
    expect(moves).toEqual([{ id: 'under', y: under.rect.y + 48 }]);
    // As far as it needs: half a cell clear.
    expect(growCard(right, right.h + 8, [under]).moves).toEqual([]);
  });

  it('moves nothing when it shrinks', () => {
    const under = { id: 'under', rect: below(right, 1) };
    expect(growCard(right, right.h - 64, [under]).moves).toEqual([]);
  });
});

describe('inView', () => {
  const viewport = { w: 800, h: 600 };
  it('is all of the rect or nothing', () => {
    const camera = { x: 400, y: 300, zoom: 0.5 };
    expect(inView(camera, viewport, CENTER_SLOT)).toBe(true);
    expect(inView(camera, viewport, { ...CENTER_SLOT, x: 700 })).toBe(false);
    expect(inView(camera, viewport, { ...CENTER_SLOT, y: -650 })).toBe(false);
  });
});

describe('enlargeCard', () => {
  const size = { w: LONG_WIDTH, h: 274 };
  const [centre, top, right] = [slot(0, 0), slot(0, -1), slot(1, 0)];
  const hits = (a: Rect, b: Rect) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('stays put when there is room to the right', () => {
    expect(enlargeCard(centre, size, [])).toEqual({
      x: centre.x,
      y: centre.y,
      ...size,
    });
  });

  it('grows left when the right is taken', () => {
    const rect = enlargeCard(centre, size, [right]);
    expect(rect.x + rect.w).toBe(centre.x + centre.w);
    expect(rect.y).toBe(centre.y);
  });

  it('grows up from above another card', () => {
    const rect = enlargeCard(top, size, [centre]);
    expect(rect.x).toBe(top.x);
    expect(rect.y + rect.h).toBeLessThanOrEqual(top.y + top.h);
    expect(hits(rect, centre)).toBe(false);
  });

  it('moves out of a crowd rather than cover a card', () => {
    const others = [-1, 0, 1].flatMap((row) =>
      [-1, 0, 1].filter((col) => col || row).map((col) => slot(col, row))
    );
    const rect = enlargeCard(centre, size, others);
    expect(others.some((other) => hits(rect, other))).toBe(false);
    expect(snap(rect.x)).toBe(rect.x);
    expect(snap(rect.y)).toBe(rect.y);
  });
});

describe('textCardSize', () => {
  it('shows all of a note that fits', () => {
    expect(textCardSize(SLOT, 320)).toEqual({ w: SLOT, h: 320 });
    expect(textCardSize(SLOT, 3 * SLOT)).toEqual({ w: SLOT, h: 3 * SLOT });
  });

  it('widens a long one, then stops it', () => {
    const { w } = textCardSize(SLOT, 5000);
    expect(w).toBe(LONG_WIDTH);
    expect(textCardSize(w, 2500)).toEqual({ w, h: 2 * w });
    expect(textCardSize(w, 640)).toEqual({ w, h: 640 });
  });

  it('leaves a width you chose', () => {
    expect(textCardSize(320, 5000)).toEqual({ w: 320, h: tallest(320) });
  });
});
