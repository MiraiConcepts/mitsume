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

/**
 * Where zooming from `was` to `zoom` may bring the camera along one axis, on
 * its way from `from` to `to`: what is on the canvas (`lo` to `hi`) stays
 * `near` and `end` clear of the window's edges, or reaches past both of them.
 * A camera that was already further out than that is let be, but less and less
 * so on the way out to `floor`, where all of it is on screen.
 */
export const keptZooming = (
  {
    from,
    to,
    was,
    zoom,
  }: { from: number; to: number; was: number; zoom: number },
  {
    lo,
    hi,
    span,
    near,
    end,
  }: { lo: number; hi: number; span: number; near: number; end: number },
  floor: number
): number => {
  'worklet';
  const bounds = (z: number) => {
    const a = near - lo * z;
    const b = span - end - hi * z;
    return { least: Math.min(a, b), most: Math.max(a, b) };
  };
  const before = bounds(was);
  const left =
    zoom < was && was > floor
      ? (Math.max(zoom, floor) - floor) / (was - floor)
      : 1;
  const under = Math.min(0, from - before.least) * left;
  const over = Math.max(0, from - before.most) * left;
  const now = bounds(zoom);
  return Math.max(now.least + under, Math.min(now.most + over, to));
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
  dxWorld: number,
  least = GRID
): Rect => {
  const aspect = rect.h / rect.w;
  const sign = corner === 'ne' || corner === 'se' ? 1 : -1;
  const w = Math.max(
    Math.min(rect.w, least),
    snapSize(rect.w + sign * dxWorld)
  );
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
 * only on release (resizeRect). Width still floors at one cell, or `least`.
 */
export const resizeRectFree = (
  rect: Rect,
  corner: Corner,
  dxWorld: number,
  least = GRID
): Rect => {
  const aspect = rect.h / rect.w;
  const sign = corner === 'ne' || corner === 'se' ? 1 : -1;
  const w = Math.max(GRID, Math.min(rect.w, least), rect.w + sign * dxWorld);
  const h = Math.max(1, w * aspect);
  return {
    x: corner === 'nw' || corner === 'sw' ? rect.x + (rect.w - w) : rect.x,
    y: corner === 'nw' || corner === 'ne' ? rect.y + (rect.h - h) : rect.y,
    w,
    h,
  };
};

export type Side = 'w' | 'e';

/** Narrower, a note has hardly a word to a line. */
export const NARROWEST = 4 * GRID;

/**
 * Resize from a side: only the width changes, down to `least` (or what it is,
 * if that is less), and the other side stays fixed. Follows the pointer, or
 * with `snapped` goes by the grid. The height is the card's text's to say.
 */
export const resizeSide = (
  rect: Rect,
  side: Side,
  dxWorld: number,
  snapped = false,
  least = NARROWEST
): Rect => {
  const wanted = rect.w + (side === 'e' ? dxWorld : -dxWorld);
  const w = Math.max(
    Math.min(rect.w, least),
    snapped ? snapSize(wanted) : wanted
  );
  return { ...rect, x: side === 'w' ? rect.x + rect.w - w : rect.x, w };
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

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Side of a ring slot: a new text card, 6 × 6 grid cells. */
export const SLOT = 192;
/** Slot to slot: a card plus a one-cell gap, so every slot stays on the grid. */
const SLOT_PITCH = SLOT + GRID;

/** How tall a note of one line is: its card is no taller than its text. */
export const LINE_CARD = 47;

/** Where the first card of a canvas goes: around its middle. */
export const CENTER_SLOT: Rect = {
  x: -SLOT / 2,
  y: -SLOT / 2,
  w: SLOT,
  h: SLOT,
};

/**
 * Where something of `size` goes next to the things it belongs with: the
 * place, to the right of or below one of them, that keeps them together in
 * the squarest block, filled row by row. It covers none of `taken`, and stays
 * `gap` clear of them (one number, or one each way). Nothing sticks out above or to the left, so a block
 * grows from its top left corner. With nothing there yet, the middle. With
 * `wide` over 1 the block it keeps is not square but that many times as wide
 * as tall: things go side by side sooner than under each other.
 */
export const placeBlock = (
  { w, h }: Size,
  group: readonly Rect[],
  taken: readonly Rect[] = group,
  gap: number | Point = GRID,
  wide = 1
): Rect => {
  const clearance = typeof gap === 'number' ? { x: gap, y: gap } : gap;
  const frame = boundsOf(group) ?? boundsOf(taken);
  if (!frame) return { x: CENTER_SLOT.x, y: CENTER_SLOT.y, w, h };
  const after = (from: number, ends: number[], by: number) =>
    [...new Set([from, ...ends.map((end) => Math.ceil(end) + by)])]
      .filter((v) => v >= from)
      .sort((a, b) => a - b);
  const xs = after(
    frame.x,
    taken.map((rect) => rect.x + rect.w),
    clearance.x
  );
  const ys = after(
    frame.y,
    taken.map((rect) => rect.y + rect.h),
    clearance.y
  );
  let best: Rect | null = null;
  let least = Infinity;
  for (const y of ys)
    for (const x of xs) {
      // Placed further along or down, it would only stick out more.
      const side = Math.max(
        frame.w / wide,
        frame.h,
        (x + w - frame.x) / wide,
        y + h - frame.y
      );
      if (side >= least) continue;
      const clear = {
        x: x - clearance.x,
        y: y - clearance.y,
        w: w + 2 * clearance.x,
        h: h + 2 * clearance.y,
      };
      if (taken.some((rect) => overlaps(clear, rect))) continue;
      least = side;
      best = { x, y, w, h };
    }
  // Below all of them there is always room.
  return best!;
};

/** What the auto-fit makes room for with no cards yet. */
const FIT_MIN_HALF = SLOT_PITCH + SLOT / 2;
const FIT_MIN: Rect = {
  x: -FIT_MIN_HALF,
  y: -FIT_MIN_HALF,
  w: 2 * FIT_MIN_HALF,
  h: 2 * FIT_MIN_HALF,
};
/** Screen px kept clear around the fitted frame. */
export const FIT_MARGIN = 48;

/**
 * The auto-fit camera: every card (or box) in view, from the window's top left
 * corner on and as large as fits, at most HOME_ZOOM. With none yet, that
 * corner is where the first one goes.
 */
export const fitCamera = (viewport: Size, items: readonly Rect[]): Camera =>
  topLeftCamera(
    items,
    focusCamera(viewport, boundsOf(items) ?? FIT_MIN, HOME_ZOOM).zoom
  );

/** How much of the canvas there is across a window at 100%, in its margins. */
export const roomAcross = (viewport: Size): number =>
  (viewport.w - 2 * FIT_MARGIN) / HOME_ZOOM;

/** The camera at this zoom with all of these from the top left corner on. */
export const topLeftCamera = (
  items: readonly Rect[],
  zoom: number = HOME_ZOOM
): Camera => {
  const all = boundsOf(items);
  // A section's box starts a square before its cards.
  const { x, y } = all ?? { x: CENTER_SLOT.x - GRID, y: CENTER_SLOT.y - GRID };
  return { x: FIT_MARGIN - x * zoom, y: FIT_MARGIN - y * zoom, zoom };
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
 * stops there, and the rest is only in the notes. So does one whose width you
 * chose (`sized`).
 */
export const textCardSize = (
  width: number,
  needed: number,
  sized = false
): Size =>
  !sized && width === SLOT && needed > tallest(SLOT)
    ? { w: LONG_WIDTH, h: LONG_WIDTH }
    : { w: width, h: Math.min(needed, tallest(width)) };

/**
 * A card changing height to `h`, and the cards it shoves: everything under it
 * in its column moves down by as much as it needs to stay clear. Shrinking
 * leaves them where they are.
 */
export const growCard = (
  card: Rect,
  h: number,
  others: readonly { id: string; rect: Rect }[]
): { rect: Rect; moves: { id: string; y: number }[] } => {
  const under = others.filter(
    ({ rect }) =>
      rect.x < card.x + card.w &&
      card.x < rect.x + rect.w &&
      rect.y >= card.y + card.h
  );
  const short = card.y + h + GRID / 2 - Math.min(...under.map((u) => u.rect.y));
  const by = Math.min(Math.ceil(short), h - card.h);
  return {
    rect: { ...card, h },
    moves: by > 0 ? under.map(({ id, rect }) => ({ id, y: rect.y + by })) : [],
  };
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

/**
 * Where a card goes when it becomes `size`, larger than it was: it grows
 * right, left, or the same ways upward, if that covers no other card, and
 * moves to the nearest free place in their block if it can't.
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
  return grown ?? placeBlock({ w, h }, others);
};
