/* eslint-disable react-hooks/immutability --
 * The CameraApi methods mutate reanimated shared values (`sv.value = …`) —
 * the library's documented API. They are created once inside useMemo but run
 * ONLY in event context (gesture callbacks, wheel handler), never during
 * render; the rule can't see through the closures.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import {
  ZOOM_MIN,
  clampZoom,
  keptZooming,
  projectDecay,
  zoomPercent as percentOf,
} from '@/notes/canvas-math';
import { saveCameraDebounced, saveCameraNow } from '@/notes/viewport-memory';
import { easeOut } from '@/utils/ease-out';

import type { Camera, Point, Rect, Size } from '@/notes/canvas-math';
import type { SharedValue } from 'react-native-reanimated';

const GLIDE_MS = 140;
/** Gliding onto a double-clicked card, or to all of them. */
const FLY_MS = 320;
/** Focused landing: slight underdamp (ζ≈0.9) — carry past, come back. */
const FOCUS_SPRING = { mass: 1, damping: 24, stiffness: 180 };

/** What there is on the canvas, and the window it is seen through. */
type Reach = { x0: number; x1: number; y0: number; y1: number } & Size;

/** Left between what is on the canvas and the window's edge, on the screen. */
const EDGE = 48;
/**
 * At the foot more: the zoom control floats there, 40 tall and 16 off the
 * edge, and what is on the canvas stops 16 short of it.
 */
const FOOT = 72;

/**
 * Where a pan may bring the camera along one axis, for what is on the canvas
 * (`lo` to `hi`, in its own measure) never to be cut off for nothing. While
 * all of it fits in the window it stays in whole, free to be put anywhere
 * there. Larger than the window, it can be gone over from end to end, and no
 * further: the window is never off it. EDGE is kept clear either way, or
 * `end` at the far edge. A camera already past that may come back, but go
 * no further out.
 */
const kept = (
  from: number,
  to: number,
  zoom: number,
  lo: number,
  hi: number,
  span: number,
  end: number = EDGE
): number => {
  'worklet';
  // Its near end at the window's near edge, and its far end at the far one.
  const near = EDGE - lo * zoom;
  const far = span - end - hi * zoom;
  const least = Math.min(from, near, far);
  const most = Math.max(from, near, far);
  return Math.max(least, Math.min(most, to));
};

export type CameraApi = {
  /**
   * Immediate pan (1:1 during a drag, or a scroll): no further than keeps
   * some of what is on the canvas in sight (see setReach).
   */
  panBy: (dx: number, dy: number) => void;
  /**
   * Momentum after a pan release (px/s): decays with friction, or — when the
   * resolver turns the projected rest camera into a content-framing one —
   * springs onto that target with the release velocity. Either way it comes
   * to rest no further than a pan would stop.
   */
  fling: (
    vx: number,
    vy: number,
    resolveTarget?: (naturalEnd: Camera) => Camera | null
  ) => void;
  /**
   * What is on the canvas and how large the window is: a pan never cuts
   * off what would fit, nor leaves what doesn't. Null with nothing on it.
   * Zooming out goes no further than `floor`, where all of it is in sight.
   */
  setReach: (content: Rect | null, viewport: Size, floor: number) => void;
  /** Direct anchored zoom (trackpad/touch pinch — continuous input). */
  pinchAt: (anchor: Point, scaleChange: number) => void;
  /** Animated anchored zoom by a factor (mouse-wheel ticks compound). */
  glideZoomBy: (anchor: Point, factor: number) => void;
  /** Animated anchored zoom to an absolute value (buttons / reset). */
  glideZoomTo: (anchor: Point, zoom: number) => void;
  /** Cancel pan momentum (before a new drag/pinch takes over). */
  stopPan: () => void;
  /** Cancel every camera animation. */
  stopAll: () => void;
  /**
   * Glide to any camera, pan and zoom together. Rides the zoom anchoring:
   * it picks the one screen point that, zoomed about, lands exactly on
   * the target (a pure pan, when the zoom doesn't change, eases t itself).
   */
  flyTo: (target: Camera) => void;
  /** Plain-JS camera for imperative math (paste placement, gesture ÷ zoom). */
  snapshot: () => Camera;
};

/**
 * The canvas camera on reanimated shared values (screen = world·zoom + t).
 * Motion comes from the library: withDecay for fling momentum (retargeted to
 * withSpring when the caller's resolver finds content near the projected
 * landing — see chooseFocusTarget), withTiming for wheel/button zoom glides —
 * all rAF-driven, so they suspend in hidden documents (which is also why they
 * can't run under a headless/backgrounded verification pane; see the
 * feel-pass plan). Cursor anchoring stays EXACT
 * under any easing: a reaction applies the zoom invariant incrementally per
 * frame — t = anchor − (anchor − t)·(z/zPrev) — which is zoomAtPoint's step
 * form. Persistence piggybacks on a reaction into the existing debounced save.
 */
export function useCamera(
  canvasId: string,
  initial: Camera
): {
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  zoomPercent: number;
  api: CameraApi;
} {
  const tx = useSharedValue(initial.x);
  const ty = useSharedValue(initial.y);
  const zoom = useSharedValue(initial.zoom);
  const anchorX = useSharedValue(0);
  const anchorY = useSharedValue(0);
  const reach = useSharedValue<Reach | null>(null);
  const floor = useSharedValue(ZOOM_MIN);
  // On its way to a card it was sent to (see flyTo): that may be at the edge
  // of all there is, and is brought to the middle all the same.
  const flying = useSharedValue(false);
  const [zoomPercent, setZoomPercent] = useState(percentOf(initial.zoom));

  // Exact anchoring: every zoom change (glide frame or pinch event) shifts the
  // translation so the world point under the anchor stays fixed on screen.
  useAnimatedReaction(
    () => zoom.value,
    (z, prev) => {
      if (prev === null || z === prev) return;
      const r = z / prev;
      const x = anchorX.value - (anchorX.value - tx.value) * r;
      const y = anchorY.value - (anchorY.value - ty.value) * r;
      // Zooming out about a far corner would leave nothing in sight either.
      const all = flying.value ? null : reach.value;
      tx.value = all
        ? keptZooming(
            { from: tx.value, to: x, was: prev, zoom: z },
            { lo: all.x0, hi: all.x1, span: all.w, near: EDGE, end: EDGE },
            floor.value
          )
        : x;
      ty.value = all
        ? keptZooming(
            { from: ty.value, to: y, was: prev, zoom: z },
            { lo: all.y0, hi: all.y1, span: all.h, near: EDGE, end: FOOT },
            floor.value
          )
        : y;
    }
  );

  // Mirror the rounded percentage for the ZoomControl label.
  useAnimatedReaction(
    () => percentOf(zoom.value),
    (pct, prev) => {
      if (prev !== null && pct !== prev) runOnJS(setZoomPercent)(pct);
    }
  );

  // Persist the viewport whenever the camera moves (debounced in JS).
  useAnimatedReaction(
    () => [tx.value, ty.value, zoom.value] as const,
    (cam, prev) => {
      if (prev !== null)
        runOnJS(saveCameraDebounced)(canvasId, {
          x: cam[0],
          y: cam[1],
          zoom: cam[2],
        });
    }
  );

  const api = useMemo<CameraApi>(() => {
    // Wheel ticks compound into one glide target; reset when the glide lands.
    let glideTarget: number | null = null;
    const clearGlideTarget = () => {
      glideTarget = null;
    };
    // Already further out than all of it, it may stay there, but go no further.
    const within = (target: number) =>
      Math.max(Math.min(floor.value, zoom.value), clampZoom(target));
    const landed = () => {
      flying.value = false;
    };
    const startGlide = (anchor: Point, target: number) => {
      flying.value = false;
      cancelAnimation(tx);
      cancelAnimation(ty);
      anchorX.value = anchor.x;
      anchorY.value = anchor.y;
      glideTarget = within(target);
      zoom.value = withTiming(
        glideTarget,
        { duration: GLIDE_MS, easing: easeOut },
        (finished) => {
          if (finished) runOnJS(clearGlideTarget)();
        }
      );
    };
    return {
      panBy: (dx, dy) => {
        const all = reach.value;
        const [x, y, z] = [tx.value, ty.value, zoom.value];
        tx.value = all ? kept(x, x + dx, z, all.x0, all.x1, all.w) : x + dx;
        ty.value = all
          ? kept(y, y + dy, z, all.y0, all.y1, all.h, FOOT)
          : y + dy;
      },
      fling: (vx, vy, resolveTarget) => {
        const all = reach.value;
        const [x, y, z] = [tx.value, ty.value, zoom.value];
        const target = resolveTarget?.({
          x: x + projectDecay(vx),
          y: y + projectDecay(vy),
          zoom: z,
        });
        if (target) {
          // Onto the card near where it would have stopped, within bounds.
          const to = {
            x: all ? kept(x, target.x, z, all.x0, all.x1, all.w) : target.x,
            y: all
              ? kept(y, target.y, z, all.y0, all.y1, all.h, FOOT)
              : target.y,
          };
          tx.value = withSpring(to.x, { ...FOCUS_SPRING, velocity: vx });
          ty.value = withSpring(to.y, { ...FOCUS_SPRING, velocity: vy });
          return;
        }
        const far = Number.MAX_SAFE_INTEGER;
        // As far each way as a pan from here could go.
        const between = (
          from: number,
          lo: number,
          hi: number,
          span: number,
          end?: number
        ): [number, number] => [
          kept(from, -far, z, lo, hi, span, end),
          kept(from, far, z, lo, hi, span, end),
        ];
        tx.value = withDecay({
          velocity: vx,
          clamp: all ? between(x, all.x0, all.x1, all.w) : undefined,
        });
        ty.value = withDecay({
          velocity: vy,
          clamp: all ? between(y, all.y0, all.y1, all.h, FOOT) : undefined,
        });
      },
      setReach: (content, viewport, least) => {
        floor.value = least;
        reach.value = content && {
          x0: content.x,
          x1: content.x + content.w,
          y0: content.y,
          y1: content.y + content.h,
          ...viewport,
        };
      },
      pinchAt: (anchor, scaleChange) => {
        flying.value = false;
        cancelAnimation(tx);
        cancelAnimation(ty);
        cancelAnimation(zoom);
        glideTarget = null;
        anchorX.value = anchor.x;
        anchorY.value = anchor.y;
        zoom.value = within(zoom.value * scaleChange);
      },
      glideZoomBy: (anchor, factor) => {
        startGlide(anchor, (glideTarget ?? zoom.value) * factor);
      },
      glideZoomTo: (anchor, target) => {
        startGlide(anchor, target);
      },
      stopPan: () => {
        cancelAnimation(tx);
        cancelAnimation(ty);
      },
      stopAll: () => {
        flying.value = false;
        cancelAnimation(tx);
        cancelAnimation(ty);
        cancelAnimation(zoom);
        glideTarget = null;
      },
      flyTo: (target) => {
        cancelAnimation(tx);
        cancelAnimation(ty);
        cancelAnimation(zoom);
        glideTarget = null;
        const timing = { duration: FLY_MS, easing: easeOut };
        const r = target.zoom / zoom.value;
        if (Math.abs(r - 1) < 1e-3) {
          tx.value = withTiming(target.x, timing);
          ty.value = withTiming(target.y, timing);
          return;
        }
        // Zooming about A maps t to A + (t − A)·r; solve for t → target.
        anchorX.value = (target.x - r * tx.value) / (1 - r);
        anchorY.value = (target.y - r * ty.value) / (1 - r);
        flying.value = true;
        zoom.value = withTiming(target.zoom, timing, (finished) => {
          // Cut short, whatever did that has said so itself.
          if (finished) runOnJS(landed)();
        });
      },
      snapshot: () => ({ x: tx.value, y: ty.value, zoom: zoom.value }),
    };
    // Shared values are stable per mount; canvasId is fixed via key-remount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Final save on unmount (canvas switch).
  useEffect(
    () => () => {
      saveCameraNow(canvasId, {
        x: tx.value,
        y: ty.value,
        zoom: zoom.value,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canvasId]
  );

  return { tx, ty, zoom, zoomPercent, api };
}
