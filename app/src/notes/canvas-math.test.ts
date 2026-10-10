import {
  CENTER_SLOT,
  DECAY_DECELERATION,
  FIT_MARGIN,
  FOCUS_MARGIN,
  GRID,
  HOME_ZOOM,
  ZOOM_MAX,
  ZOOM_MIN,
  chooseFocusTarget,
  clampZoom,
  fitCamera,
  focusCamera,
  FOCUS_ZOOM_MAX,
  growCard,
  placeImage,
  placeInRings,
  projectDecay,
  resizeRect,
  resizeRectFree,
  ringSlots,
  screenToWorld,
  snap,
  snapSize,
  worldToScreen,
  zoomAtPoint,
  zoomPercent,
} from './canvas-math';

import type { Rect } from './canvas-math';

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

describe('ringSlots', () => {
  it('rings the centre slot with 8, then 16, square slots on the grid', () => {
    expect(ringSlots(1)).toHaveLength(8);
    expect(ringSlots(2)).toHaveLength(16);
    for (const slot of [CENTER_SLOT, ...ringSlots(1), ...ringSlots(2)]) {
      expect(slot.w).toBe(slot.h);
      expect(Math.abs(slot.x % GRID)).toBe(0);
      expect(Math.abs(slot.y % GRID)).toBe(0);
    }
  });

  it('starts at the top middle and goes clockwise', () => {
    const [top, topRight, right] = ringSlots(1);
    expect(top.x).toBe(CENTER_SLOT.x);
    expect(top.y).toBeLessThan(CENTER_SLOT.y);
    expect(topRight.x).toBeGreaterThan(CENTER_SLOT.x);
    expect(topRight.y).toBe(top.y);
    expect(right.y).toBe(CENTER_SLOT.y);
    expect(ringSlots(1).at(-1)).toMatchObject({ y: top.y });
  });

  it('never overlaps the centre or another slot', () => {
    const all = [CENTER_SLOT, ...ringSlots(1), ...ringSlots(2)];
    const keys = new Set(all.map((r) => `${r.x},${r.y}`));
    expect(keys.size).toBe(all.length);
    for (const slot of ringSlots(1))
      expect(
        Math.max(
          Math.abs(slot.x - CENTER_SLOT.x),
          Math.abs(slot.y - CENTER_SLOT.y)
        )
      ).toBeGreaterThanOrEqual(CENTER_SLOT.w + GRID);
  });
});

describe('placeInRings', () => {
  const [first, second, third] = ringSlots(1);

  it('fills the first ring in order', () => {
    expect(placeInRings([])).toEqual(first);
    expect(placeInRings([first])).toEqual(second);
    expect(placeInRings([first, second])).toEqual(third);
  });

  it('refills a slot a card was moved off', () => {
    const movedAway = { ...first, x: 5000, y: 5000 };
    expect(placeInRings([movedAway, second])).toEqual(first);
  });

  it('skips a slot any card overlaps, even partly', () => {
    const nudged = { ...first, x: first.x + 2 * GRID };
    expect(placeInRings([nudged])).toEqual(third);
  });

  it('moves out to the next ring once one is full', () => {
    expect(placeInRings(ringSlots(1))).toEqual(ringSlots(2)[0]);
  });
});

describe('fitCamera', () => {
  const viewport = { w: 1000, h: 800 };
  const firstRing = ringSlots(1);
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

  it('keeps the centre slot in the middle of the viewport', () => {
    expect(fitCamera(viewport, [])).toMatchObject({ x: 500, y: 400 });
  });

  it('always frames at least the first ring, even with no cards', () => {
    const camera = fitCamera({ w: 360, h: 700 }, []);
    for (const slot of firstRing) expect(fits(camera, slot)).toBe(true);
  });

  it('frames two rings at 100% in a desktop-sized canvas', () => {
    const camera = fitCamera(viewport, []);
    expect(camera.zoom).toBe(HOME_ZOOM);
  });

  it('zooms out to reach a card far from the centre', () => {
    const far = { x: 2000, y: -1500, w: 192, h: 192 };
    const camera = fitCamera(viewport, [far]);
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

describe('growCard', () => {
  const [top, , right] = ringSlots(1);
  const below = (rect: Rect, rows: number) => ({
    ...rect,
    y: rect.y + rows * (rect.h + GRID),
  });

  it('grows down from the centre row, pushing its column down', () => {
    const under = { id: 'under', rect: below(right, 1) };
    const aside = { id: 'aside', rect: { ...right, x: right.x + 500 } };
    const { rect, moves } = growCard(right, right.h + 64, [under, aside]);
    expect(rect).toEqual({ ...right, h: right.h + 64 });
    expect(moves).toEqual([{ id: 'under', y: under.rect.y + 64 }]);
  });

  it('grows up above the centre, clear of the centre slot', () => {
    const over = { id: 'over', rect: below(top, -1) };
    const { rect, moves } = growCard(top, top.h + 64, [over]);
    expect(rect.y + rect.h).toBe(top.y + top.h);
    expect(rect.y + rect.h).toBeLessThanOrEqual(CENTER_SLOT.y);
    expect(moves).toEqual([{ id: 'over', y: over.rect.y - 64 }]);
  });

  it('pulls the column back when it shrinks', () => {
    const tall = { ...right, h: right.h + 64 };
    const under = { id: 'under', rect: below(tall, 1) };
    const { moves } = growCard(tall, right.h, [under]);
    expect(moves).toEqual([{ id: 'under', y: under.rect.y - 64 }]);
  });
});

describe('placeImage', () => {
  const [first, second] = ringSlots(1);

  it('takes the next free slot, one slot wide at its own aspect', () => {
    const { rect, moves } = placeImage({ w: 400, h: 200 }, [
      { id: 'a', rect: first },
    ]);
    expect(rect).toEqual({ ...second, h: second.w / 2 });
    expect(moves).toEqual([]);
  });

  it('shoves its column when taller than square', () => {
    const [, , right] = ringSlots(1);
    const under = { ...right, y: right.y + right.h + GRID };
    const taken = ringSlots(1)
      .slice(0, 2)
      .map((rect, i) => ({ id: `t${i}`, rect }));
    const { rect, moves } = placeImage({ w: 100, h: 200 }, [
      ...taken,
      { id: 'under', rect: under },
    ]);
    expect(rect).toEqual({ ...right, h: right.w * 2 });
    expect(moves).toContainEqual({ id: 'under', y: under.y + right.w });
  });
});
