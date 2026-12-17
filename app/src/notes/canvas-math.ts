/**
 * Pure 2D camera + grid math for the notes canvas.
 * Convention: screen = world * zoom + (camera.x, camera.y), so the camera is
 * the translate applied to a top-left-origin scaled layer.
 */

export const GRID = 32;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
/**
 * The zoom the readout calls 100%: two rings around the centre fit a
 * typical window, and the auto-fit never zooms in past it.
 */
export const HOME_ZOOM = 0.65;

/**
 * A zoom as the readout shows it (HOME_ZOOM reads 100%). A worklet, like
 * clampZoom and projectDecay: the camera calls them on the UI thread natively.
 */
export const zoomPercent = (zoom: number): number => {
  'worklet';
  return Math.round((zoom / HOME_ZOOM) * 100);
};

export type Camera = { x: number; y: number; zoom: number };
export type Point = { x: number; y: number };
export type Size = { w: number; h: number };
export type Rect = { x: number; y: number; w: number; h: number };

export const snap = (v: number): number => Math.round(v / GRID) * GRID;

/** Snap a length to the grid, never below one cell. */
export const snapSize = (v: number): number => Math.max(GRID, snap(v));

export const clampZoom = (zoom: number): number => {
  'worklet';
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
};

export const screenToWorld = (camera: Camera, p: Point): Point => ({
  x: (p.x - camera.x) / camera.zoom,
  y: (p.y - camera.y) / camera.zoom,
});

export const worldToScreen = (camera: Camera, p: Point): Point => ({
  x: p.x * camera.zoom + camera.x,
  y: p.y * camera.zoom + camera.y,
});

/**
 * Zoom keeping the world point under `p` (viewport coords) fixed on screen:
 * t' = p − (p − t)·(z'/z).
 */
export const zoomAtPoint = (
  camera: Camera,
  p: Point,
  rawZoom: number
): Camera => {
  const zoom = clampZoom(rawZoom);
  const ratio = zoom / camera.zoom;
  return {
    x: p.x - (p.x - camera.x) * ratio,
    y: p.y - (p.y - camera.y) * ratio,
    zoom,
  };
};

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * Aspect-locked corner resize: the horizontal drag component drives a snapped
 * width (one degree of freedom), height follows the exact aspect ratio, and
 * the rect's opposite corner stays fixed.
 */
export const resizeRect = (
  rect: Rect,
  corner: Corner,
  dxWorld: number
): Rect => {
  const aspect = rect.h / rect.w;
  const sign = corner === 'ne' || corner === 'se' ? 1 : -1;
  const w = snapSize(rect.w + sign * dxWorld);
  const h = Math.max(1, Math.round(w * aspect));
  return {
    x: corner === 'nw' || corner === 'sw' ? rect.x + (rect.w - w) : rect.x,
    y: corner === 'nw' || corner === 'ne' ? rect.y + (rect.h - h) : rect.y,
    w,
    h,
  };
};

/**
 * Free (unsnapped) aspect-locked corner resize — the mid-gesture twin of
 * resizeRect: the image follows the pointer exactly; the grid is enforced
 * only on release (resizeRect). Width still floors at one cell.
 */
export const resizeRectFree = (
  rect: Rect,
  corner: Corner,
  dxWorld: number
): Rect => {
  const aspect = rect.h / rect.w;
  const sign = corner === 'ne' || corner === 'se' ? 1 : -1;
  const w = Math.max(GRID, rect.w + sign * dxWorld);
  const h = Math.max(1, w * aspect);
  return {
    x: corner === 'nw' || corner === 'sw' ? rect.x + (rect.w - w) : rect.x,
    y: corner === 'nw' || corner === 'ne' ? rect.y + (rect.h - h) : rect.y,
    w,
    h,
  };
};

/** reanimated withDecay's deceleration — per-millisecond velocity retention. */
export const DECAY_DECELERATION = 0.998;
/** Screen-px inset an image is nudged inside on a focused fling landing. */
export const FOCUS_MARGIN = 48;
/** Candidate search: landing viewport expanded by this fraction per side. */
export const FOCUS_SEARCH_FACTOR = 0.5;
/** Max landing correction per axis, as a fraction of the viewport size. */
export const FOCUS_MAX_PULL = 0.5;

/**
 * Rest displacement of a decay released at `velocity` (px/s) — the integral
 * of withDecay's velocity curve v(t) = v0 · d^t (t in ms).
 */
export const projectDecay = (velocity: number): number => {
  'worklet';
  return velocity / (1000 * Math.log(1 / DECAY_DECELERATION));
};

/** Minimal translation putting [pos, pos+size] inside the margin box. */
const nudge = (pos: number, size: number, span: number): number => {
  if (size > span - 2 * FOCUS_MARGIN) return 0; // oversized: leave the axis
  if (pos < FOCUS_MARGIN) return FOCUS_MARGIN - pos;
  const limit = span - FOCUS_MARGIN;
  if (pos + size > limit) return limit - (pos + size);
  return 0;
};

/**
 * Content-aware fling landing: given the camera where a pan release would
 * naturally rest, find the item nearest the landing viewport and return the
 * minimally corrected camera that brings it fully into view (FOCUS_MARGIN
 * inset). Null ⇒ keep the natural landing: no item near enough, the nearest
 * one is already fully visible, or every fix exceeds FOCUS_MAX_PULL.
 * Candidates are tried nearest-first, so an over-cap pull to one item can
 * still fall through to a neighbour. Translation only — zoom is unchanged.
 */
export const chooseFocusTarget = (
  natural: Camera,
  viewport: Size,
  items: readonly Rect[]
): Camera | null => {
  if (viewport.w <= 0 || viewport.h <= 0) return null;
  const topLeft = screenToWorld(natural, { x: 0, y: 0 });
  const worldW = viewport.w / natural.zoom;
  const worldH = viewport.h / natural.zoom;
  const cx = topLeft.x + worldW / 2;
  const cy = topLeft.y + worldH / 2;
  const reach = 0.5 + FOCUS_SEARCH_FACTOR;
  const candidates = items
    .map((rect) => ({
      rect,
      dx: rect.x + rect.w / 2 - cx,
      dy: rect.y + rect.h / 2 - cy,
    }))
    .filter(
      (c) =>
        Math.abs(c.dx) <= worldW * reach && Math.abs(c.dy) <= worldH * reach
    )
    .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
  for (const { rect } of candidates) {
    const dx = nudge(
      rect.x * natural.zoom + natural.x,
      rect.w * natural.zoom,
      viewport.w
    );
    const dy = nudge(
      rect.y * natural.zoom + natural.y,
      rect.h * natural.zoom,
      viewport.h
    );
    if (dx === 0 && dy === 0) return null; // nearest content already framed
    if (
      Math.abs(dx) <= viewport.w * FOCUS_MAX_PULL &&
      Math.abs(dy) <= viewport.h * FOCUS_MAX_PULL
    )
      return { x: natural.x + dx, y: natural.y + dy, zoom: natural.zoom };
  }
  return null;
};

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Side of a ring slot: a new text card, 6 × 6 grid cells. */
export const SLOT = 192;
/** Slot to slot: a card plus a one-cell gap, so every slot stays on the grid. */
const SLOT_PITCH = SLOT + GRID;

/** The slot `col` across and `row` down from the centre one. */
const slotRect = (col: number, row: number): Rect => ({
  x: col * SLOT_PITCH - SLOT / 2,
  y: row * SLOT_PITCH - SLOT / 2,
  w: SLOT,
  h: SLOT,
});

/** The middle of every canvas, where the first card goes. */
export const CENTER_SLOT = slotRect(0, 0);

/**
 * The slots of ring `ring` (0 = the centre one, 1 = the eight around it) in
 * fill order: top-middle first, then clockwise.
 */
export const ringSlots = (ring: number): Rect[] => {
  if (ring === 0) return [CENTER_SLOT];
  const cells: [number, number][] = [];
  for (let col = -ring; col < ring; col += 1) cells.push([col, -ring]);
  for (let row = -ring; row < ring; row += 1) cells.push([ring, row]);
  for (let col = ring; col > -ring; col -= 1) cells.push([col, ring]);
  for (let row = ring; row > -ring; row -= 1) cells.push([-ring, row]);
  const top = cells.findIndex(([col, row]) => col === 0 && row === -ring);
  return [...cells.slice(top), ...cells.slice(0, top)].map(([col, row]) =>
    slotRect(col, row)
  );
};

/**
 * Where a new text card lands: the first slot, ring by ring outward from the
 * centre, that no card overlaps. Cards moved off their slots free them, and
 * any card sitting on one fills it, so the canvas crowds in around the
 * middle whatever has been dragged where. Always ends: past the farthest
 * card every slot is free.
 */
export const placeInRings = (others: readonly Rect[]): Rect => {
  for (let ring = 0; ; ring += 1) {
    const slot = ringSlots(ring).find(
      (rect) => !others.some((other) => overlaps(rect, other))
    );
    if (slot) return slot;
  }
};

/**
 * The least the auto-fit frames: the first ring around the centre slot. A
 * desktop window shows two rings anyway (HOME_ZOOM caps the zoom); a phone
 * would shrink cards to unreadable framing empty ones.
 */
const FIT_MIN_HALF = SLOT_PITCH + SLOT / 2;
/** Screen px kept clear around the fitted frame. */
export const FIT_MARGIN = 48;

/**
 * The auto-fit camera: centre slot in the middle of the viewport, zoomed to
 * show every card and never less than one ring, at most HOME_ZOOM. Each axis
 * reaches as far out as the farthest card on that side or the other, so the
 * middle stays put while a wide viewport still uses its width.
 */
export const fitCamera = (viewport: Size, items: readonly Rect[]): Camera => {
  let halfW = FIT_MIN_HALF;
  let halfH = FIT_MIN_HALF;
  for (const rect of items) {
    halfW = Math.max(halfW, Math.abs(rect.x), Math.abs(rect.x + rect.w));
    halfH = Math.max(halfH, Math.abs(rect.y), Math.abs(rect.y + rect.h));
  }
  const zoom = clampZoom(
    Math.min(
      HOME_ZOOM,
      (viewport.w - 2 * FIT_MARGIN) / (2 * halfW),
      (viewport.h - 2 * FIT_MARGIN) / (2 * halfH)
    )
  );
  return { x: viewport.w / 2, y: viewport.h / 2, zoom };
};

/** The most a focused card is zoomed to: its text at full size. */
export const FOCUS_ZOOM_MAX = 1;

/**
 * The camera that brings one card front and centre: its middle in the
 * middle of the viewport, as large as fits with the margin, but never past
 * `most` (a small card isn't blown up to fill a big window).
 */
export const focusCamera = (
  viewport: Size,
  rect: Rect,
  most: number = FOCUS_ZOOM_MAX
): Camera => {
  const zoom = clampZoom(
    Math.min(
      most,
      (viewport.w - 2 * FIT_MARGIN) / rect.w,
      (viewport.h - 2 * FIT_MARGIN) / rect.h
    )
  );
  return {
    x: viewport.w / 2 - (rect.x + rect.w / 2) * zoom,
    y: viewport.h / 2 - (rect.y + rect.h / 2) * zoom,
    zoom,
  };
};

/** What a note too long for a slot's width is widened to: two slots. */
export const LONG_WIDTH = 2 * SLOT + GRID;

/** The tallest a text card gets, to stay readable with all of it in sight. */
export const tallest = (width: number): number => Math.max(3 * SLOT, 2 * width);

/**
 * The size of a text card for text that needs it `needed` tall. One of a
 * slot's width gets a second slot when it would be too long; any other just
 * stops there, and the rest is only in the notes.
 */
export const textCardSize = (width: number, needed: number): Size =>
  width === SLOT && needed > tallest(SLOT)
    ? { w: LONG_WIDTH, h: LONG_WIDTH }
    : { w: width, h: Math.min(needed, tallest(width)) };

/**
 * A card changing height to `h`, and the cards it shoves: like a column
 * layout, everything beyond it in its column moves by the change, so
 * nothing ends up covered. Cards above the centre slot's row grow (and push)
 * upward, the rest downward, so the middle row stays where it is. Shrinking
 * pulls the same cards back.
 */
export const growCard = (
  card: Rect,
  h: number,
  others: readonly { id: string; rect: Rect }[]
): { rect: Rect; moves: { id: string; y: number }[] } => {
  const delta = h - card.h;
  const up = card.y < CENTER_SLOT.y;
  const inColumn = (rect: Rect) =>
    rect.x < card.x + card.w && card.x < rect.x + rect.w;
  const beyond = (rect: Rect) =>
    up ? rect.y + rect.h <= card.y : rect.y >= card.y + card.h;
  return {
    rect: { ...card, y: up ? card.y - delta : card.y, h },
    moves: others
      .filter(({ rect }) => inColumn(rect) && beyond(rect))
      .map(({ id, rect }) => ({ id, y: rect.y + (up ? -delta : delta) })),
  };
};

/** Up to the next grid line. */
const snapUp = (v: number): number => Math.ceil(v / GRID) * GRID;

/** Only settles ties: of places as near the anchor, the one nearer the middle. */
const CENTER_PULL = 0.01;

/**
 * Where photos pasted together land: one slot wide each at their own aspect,
 * in a block of a few columns, as near as there is room to `anchor` (the
 * middle of the canvas without one), on the side of the middle. Nothing is
 * covered and nothing else moves. Same order as `sizes`.
 */
export const placePhotos = (
  sizes: readonly Size[],
  anchor: Rect | null,
  others: readonly Rect[]
): Rect[] => {
  const columns = Math.min(sizes.length, sizes.length > 4 ? 3 : 2);
  // Each photo goes to the shortest column so far; tops stay on the grid.
  const heights = Array.from({ length: columns }, () => 0);
  const block = sizes.map((size): Rect => {
    const column = heights.indexOf(Math.min(...heights));
    const y = heights[column];
    const h = Math.max(1, Math.round((SLOT * size.h) / size.w));
    heights[column] += snapUp(h) + GRID;
    return { x: column * SLOT_PITCH, y, w: SLOT, h };
  });
  const w = columns * SLOT_PITCH - GRID;
  const h = Math.max(...heights) - GRID;
  const target = anchor ?? { x: -w / 2, y: -h / 2 };
  // A cell of air on every side.
  const free = (x: number, y: number) =>
    !others.some((other) =>
      overlaps(
        { x: x - GRID, y: y - GRID, w: w + 2 * GRID, h: h + 2 * GRID },
        other
      )
    );

  // Columns keep to the slots', rows to the grid. Look wider until there is
  // room: past the farthest card there always is.
  for (let reach = 2 * SLOT_PITCH; ; reach *= 2) {
    let best: { x: number; y: number } | null = null;
    let least = Infinity;
    const left = Math.ceil((target.x - reach + SLOT / 2) / SLOT_PITCH);
    const right = Math.floor((target.x + reach + SLOT / 2) / SLOT_PITCH);
    const bottom = target.y + reach;
    for (let col = left; col <= right; col += 1) {
      const x = col * SLOT_PITCH - SLOT / 2;
      for (let y = snapUp(target.y - reach); y <= bottom; y += GRID) {
        const cost =
          Math.hypot(x - target.x, y - target.y) +
          CENTER_PULL * Math.hypot(x + w / 2, y + h / 2);
        if (cost >= least || !free(x, y)) continue;
        least = cost;
        best = { x, y };
      }
    }
    if (best) {
      const { x, y } = best;
      return block.map((rect) => ({ ...rect, x: rect.x + x, y: rect.y + y }));
    }
  }
};

/** The smallest rect around all of them; null when there are none. */
export const boundsOf = (rects: readonly Rect[]): Rect | null => {
  if (rects.length === 0) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
};

/** Whether all of `rect` is on screen. */
export const inView = (camera: Camera, viewport: Size, rect: Rect): boolean => {
  const { x, y } = worldToScreen(camera, rect);
  return (
    x >= 0 &&
    y >= 0 &&
    x + rect.w * camera.zoom <= viewport.w &&
    y + rect.h * camera.zoom <= viewport.h
  );
};

/** A video card's width: two slots and the gap between them. */
export const WIDE = SLOT_PITCH + SLOT;

/**
 * Where a card goes when it becomes `size`, larger than it was: it grows
 * right, left, or the same ways upward, if that covers no other card, and
 * moves to the first free place out from the centre if it can't.
 */
export const enlargeCard = (
  card: Rect,
  { w, h }: Size,
  others: readonly Rect[]
): Rect => {
  const free = (rect: Rect) => !others.some((other) => overlaps(rect, other));
  const left = card.x + card.w - w;
  // Up to the grid line, so the top edge lands on one like every card's.
  const up = Math.floor((card.y + card.h - h) / GRID) * GRID;
  const grown = [
    { x: card.x, y: card.y, w, h },
    { x: left, y: card.y, w, h },
    { x: card.x, y: up, w, h },
    { x: left, y: up, w, h },
  ].find(free);
  if (grown) return grown;
  for (let ring = 0; ; ring += 1) {
    const slot = ringSlots(ring).find(({ x, y }) => free({ x, y, w, h }));
    if (slot) return { x: slot.x, y: slot.y, w, h };
  }
};
