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

/** A zoom as the readout shows it (HOME_ZOOM reads 100%). */
export const zoomPercent = (zoom: number): number =>
  Math.round((zoom / HOME_ZOOM) * 100);
/** Long-edge cap (world px) for newly pasted images. */
export const PASTE_MAX_EDGE = 640;

export type Camera = { x: number; y: number; zoom: number };
export type Point = { x: number; y: number };
export type Size = { w: number; h: number };
export type Rect = { x: number; y: number; w: number; h: number };

export const snap = (v: number): number => Math.round(v / GRID) * GRID;

/** Snap a length to the grid, never below one cell. */
export const snapSize = (v: number): number => Math.max(GRID, snap(v));

export const clampZoom = (zoom: number): number =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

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
export const projectDecay = (velocity: number): number =>
  velocity / (1000 * Math.log(1 / DECAY_DECELERATION));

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

/**
 * World size for a pasted image: long edge capped at PASTE_MAX_EDGE, width
 * snapped to the grid with height following the exact aspect ratio (strict
 * aspect lock beats double-snapped drift).
 */
export const imageSizeFor = (natural: Size): Size => {
  const cap = Math.min(1, PASTE_MAX_EDGE / Math.max(natural.w, natural.h));
  const w = snapSize(natural.w * cap);
  return { w, h: Math.max(1, Math.round(w * (natural.h / natural.w))) };
};

/**
 * World rect for an image pasted onto the canvas: imageSizeFor, centered in
 * the viewport with the top-left corner snapped.
 */
export const pasteRectFor = (
  natural: Size,
  viewport: Size,
  camera: Camera
): Rect => {
  const { w, h } = imageSizeFor(natural);
  const center = screenToWorld(camera, {
    x: viewport.w / 2,
    y: viewport.h / 2,
  });
  return { x: snap(center.x - w / 2), y: snap(center.y - h / 2), w, h };
};

/** Next grid line at or below v (bottoms of aspect-locked images are off-grid). */
const snapUp = (v: number): number => Math.ceil(v / GRID) * GRID;

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Where a card added from the notes lands: one grid cell below `anchor` (the
 * card of the chunk above it), or at the origin when there is none, then
 * pushed down past any card it would cover. "The origin" is one cell in from
 * the world origin, so a first card isn't flush against the canvas edge.
 * Snapped, so it sits on the grid like everything else.
 */
export const placeBelow = (
  anchor: Rect | null,
  size: Size,
  others: readonly Rect[]
): Rect => {
  const rect = {
    x: anchor ? snap(anchor.x) : GRID,
    y: anchor ? snapUp(anchor.y + anchor.h + GRID) : GRID,
    w: size.w,
    h: size.h,
  };
  // Each pass clears one blocker; bounded so a pathological layout can't spin.
  for (let pass = 0; pass <= others.length; pass += 1) {
    const blocker = others.find((other) => overlaps(rect, other));
    if (!blocker) break;
    rect.y = snapUp(blocker.y + blocker.h + GRID);
  }
  return rect;
};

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

/** The middle of every canvas: the logo's slot, never given to a card. */
export const CENTER_SLOT = slotRect(0, 0);

/**
 * The slots of ring `ring` (1 = the eight around the centre) in fill order:
 * top-middle first, then clockwise.
 */
export const ringSlots = (ring: number): Rect[] => {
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
  for (let ring = 1; ; ring += 1) {
    const slot = ringSlots(ring).find(
      (rect) => !others.some((other) => overlaps(rect, other))
    );
    if (slot) return slot;
  }
};

/** The least the auto-fit frames: two rings around the centre slot. */
const FIT_MIN_HALF = 2 * SLOT_PITCH + SLOT / 2;
/** Screen px kept clear around the fitted frame. */
export const FIT_MARGIN = 48;

/**
 * The auto-fit camera: centre slot in the middle of the viewport, zoomed to
 * show every card and never less than two rings, at most HOME_ZOOM. Each axis
 * reaches as far out as the farthest card on that side or the other, so the
 * logo stays centred while a wide viewport still uses its width.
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

/**
 * A card changing height to `h`, and the cards it shoves: like a column
 * layout, everything beyond it in its column moves by the change, so
 * nothing ends up covered. It grows away from the centre — cards above the
 * centre slot's row grow (and push) upward, the rest downward — so the
 * centre slot, which never moves, is never covered either. Shrinking pulls
 * the same cards back.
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
