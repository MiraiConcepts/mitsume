/*
 * RNGH requires gesture objects (and therefore the callbacks inside them) to
 * stay REFERENTIALLY STABLE while a gesture runs: a recreated gesture detaches
 * the active handler mid-drag. Hence stable callbacks that read what is current
 * through a ref, as they run on events and not in render.
 */
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  runOnJS,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ArchiveIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import {
  FOCUS_ZOOM_MAX,
  HOME_ZOOM,
  boundsOf,
  chooseFocusTarget,
  fitCamera,
  focusCamera,
  inView,
  resizeRect,
  resizeRectFree,
  resizeSide,
  screenToWorld,
  roomAcross,
  snap,
  tallest,
  topLeftCamera,
} from '@/notes/canvas-math';
import { toggleTask } from '@/notes/markdown';
import { narrowest } from '@/notes/fit-text';
import { BOX_PAD, boxAround } from '@/notes/section-boxes';
import { fadeOf, useTimeLeft } from '@/notes/use-time-left';
import { isFileItem, isTextItem } from '@/notes/types';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import { loadCamera, loadPinned, savePinned } from '@/notes/viewport-memory';
import { easeOut } from '@/utils/ease-out';
import { webCursor } from '@/utils/web-cursor';

import { CanvasDots } from './canvas-dots';
import { CanvasItem } from './canvas-item';
import { GhostRect } from './ghost-rect';
import { HighlightRing } from './highlight-ring';
import { SectionBox } from './section-box';
import { BAR_RISE, CardBar } from './card-bar';
import { SelectionChrome } from './selection-chrome';
import { useCamera } from './use-camera';
import { useCanvasHotkeys } from './use-hotkeys';
import { usePhotoSpot } from './use-photo-spot';
import { wroteNote } from './use-undo-last';
import { useWheel } from './use-wheel';
import { ZoomControl } from './zoom-control';

import type {
  Camera,
  Corner,
  Point,
  Rect,
  Side,
  Size,
} from '@/notes/canvas-math';
import type { NotesStore } from '@/notes/store';
import type { CanvasItem as CanvasItemData, CanvasItems } from '@/notes/types';
import type { PlacePhotos } from './use-paste';
import type { ComponentProps } from 'react';
import type * as Y from 'yjs';

const WHEEL_ZOOM_SENSITIVITY = 0.002;
/** ctrl+wheel = trackpad pinch (small continuous deltas) — needs more gain. */
const PINCH_WHEEL_SENSITIVITY = 0.01;
/**
 * Pixels per wheel delta by WheelEvent.deltaMode: pixel, line (Firefox mice).
 * Page mode falls back to the viewport height.
 */
const WHEEL_UNIT: Record<number, number> = { 0: 1, 1: 16 };
const ZOOM_STEP = 1.25;
/** How wide, in screen px, the camera makes a video that starts playing. */
const VIDEO_WIDTH = 720;
/**
 * Frames in a row with no card resized, for the canvas to be as it stays.
 * Cards say how tall they are in more than one burst, a few frames apart on a
 * busy device: shown between two, the canvas was seen to fit itself again.
 */
const CALM_FRAMES = 8;
/** It is shown after this many whatever happens. */
const MOST_FRAMES = 40;
/**
 * Under this much zoom, in percent, cards are too small to do anything with:
 * a press goes to the section it is in.
 */
const FAR = 50;
/** How long revealed photos stay ringed. */
const HIGHLIGHT_MS = 1600;
/** Distinguishes a drag from a click so taps can reach items/deselection. */
const PAN_MIN_DISTANCE = 4;
/** A press no longer than this is a press, not a hold. */
const HOLD_MS = 350;
const nothing = () => {};
/** Release → snapped-grid ease. */
const SETTLE = { duration: 120, easing: easeOut };

/**
 * Photos to point out: `go` takes you to them; otherwise the camera stays
 * where it is unless they are out of view.
 */
export type Reveal = { ids: string[]; go: boolean };

/** Asked for in the leaf's menu; `everything` is also what you arranged. */
export type Tidying = { leafId: string; everything: boolean };

/** How much of the canvas a photo you go to takes up, at most. */
const PHOTO_SHARE = 0.6;

/**
 * How far to zoom in on a card: a photo to a good part of the canvas, but only
 * as far as it has detail to show.
 */
const closest = (item: CanvasItemData, viewport: Size): number =>
  isTextItem(item) || isFileItem(item)
    ? FOCUS_ZOOM_MAX
    : Math.max(
        FOCUS_ZOOM_MAX,
        Math.min(
          item.displayW / item.w,
          (viewport.w * PHOTO_SHARE) / item.w,
          (viewport.h * PHOTO_SHARE) / item.h
        )
      );

/** The camera on revealed photos, as close as `most` at most. */
const revealCamera = (
  { ids, go }: Reveal,
  items: CanvasItems,
  viewport: Size,
  now: Camera,
  fits: boolean
): {
  camera: Camera;
  focus: { rect: Rect; most: (size: Size) => number };
} | null => {
  const shown = ids.map((id) => items[id]).filter(Boolean);
  const rect = boundsOf(shown);
  // The auto-fit brings them into view by itself.
  if (!rect || !(go || (!fits && !inView(now, viewport, rect)))) return null;
  const most = (size: Size) =>
    Math.max(...shown.map((item) => closest(item, size)));
  return {
    camera: focusCamera(viewport, rect, go ? most(viewport) : now.zoom),
    focus: { rect, most },
  };
};

/** A section on the canvas. */
type Section = {
  /** Its first chunk's. */
  id: string;
  ids: string[];
  /** Where it starts in the notes; none when they show nothing of it. */
  note: string | undefined;
};

/** The sections with something on the canvas. */
function sectionsOf(
  store: NotesStore,
  canvasId: string,
  items: CanvasItems
): Section[] {
  return store.sections(canvasId).flatMap((chunks) => {
    const ids = chunks.filter((id) => items[id]);
    if (ids.length === 0) return [];
    const note = ids.find((id) => {
      const item = items[id];
      return isTextItem(item) || !item.hidden;
    });
    return [{ id: chunks[0], ids, note }];
  });
}

/** Their boxes: what is to be in view when everything is. */
const framed = (sections: Section[], items: CanvasItems): Rect[] =>
  sections.map(({ ids }) => boxAround(ids.map((id) => items[id]))!);

/** The camera on all of these boxes, each with its bar on top of it. */
const fitAll = (viewport: Size, boxes: readonly Rect[]): Camera =>
  fitCamera(viewport, withBars(boxes));

const withBars = (boxes: readonly Rect[]): Rect[] =>
  boxes.map((box) => ({
    ...box,
    y: box.y - BAR_RISE,
    h: box.h + BAR_RISE,
  }));

/**
 * Where the camera is when the canvas opens, known before anything is drawn:
 * put right afterwards, the cards would be seen to jump.
 */
function openingCamera(
  canvasId: string,
  viewport: Size,
  items: CanvasItems,
  sections: Section[],
  autoFit: boolean,
  reveal: Reveal | null
): Camera {
  const home = { x: viewport.w / 2, y: viewport.h / 2, zoom: HOME_ZOOM };
  const pinned = loadPinned(canvasId);
  const fit = fitAll(viewport, framed(sections, items));
  // One left further out than all of it, as it could be once, opens on that.
  const saved = autoFit && pinned ? loadCamera(canvasId) : null;
  // A phone's opens on all of it too when there are sections to choose from.
  const camera =
    !autoFit && sections.length < 2
      ? home
      : saved && saved.zoom >= fit.zoom
        ? saved
        : fit;
  if (!reveal) return camera;
  const fits = autoFit && !pinned;
  return revealCamera(reveal, items, viewport, camera, fits)?.camera ?? camera;
}

/** An in-flight item drag/resize (ephemeral — committed to Yjs on drop). */
type Interaction =
  | { kind: 'move'; dx: number; dy: number }
  | { kind: 'resize'; corner: Corner; dx: number }
  /** `h` is what its text needs at the width it has by now. */
  | { kind: 'stretch'; side: Side; dx: number; h?: number };

/** No card is narrower than its words, or its video, can do with. */
const leastOf = (item: CanvasItemData): number | undefined =>
  isTextItem(item) ? narrowest(item.text) : undefined;

/** Its width alone. */
function stretched(
  item: CanvasItemData,
  { side, dx, h = item.h }: Extract<Interaction, { kind: 'stretch' }>,
  snapped: boolean
): Rect {
  const { x, y, w } = item;
  return resizeSide({ x, y, w, h }, side, dx, snapped, leastOf(item));
}

/** A section being dragged: how far so far. */
/** `to`: let go, and easing onto the squares it will be on. */
type SectionDrag = {
  id: string;
  dx: number;
  dy: number;
  to?: { dx: number; dy: number };
};
/** How long a section takes to be set down. */
const SET_DOWN_MS = 160;
/** How long the others take to get out of its way, once it is. */
const MAKE_WAY_MS = 220;
/**
 * Cards on their way to where they were shoved: how far back each still is,
 * of which `left` (from 1 to 0) is still to go.
 */
type Shove = {
  by: Record<string, { dx: number; dy: number }>;
  left: number;
  /** The section they make way for: it stays over them until they have. */
  over: { id: string; ids: readonly string[] } | null;
};

/** Mid-gesture rect: follows the pointer EXACTLY (grid applies on release). */
function freeRect(item: CanvasItemData, g: Interaction | null): Rect {
  if (!g) return { x: item.x, y: item.y, w: item.w, h: item.h };
  if (g.kind === 'move')
    return { x: item.x + g.dx, y: item.y + g.dy, w: item.w, h: item.h };
  if (g.kind === 'stretch') return stretched(item, g, false);
  return resizeRectFree(item, g.corner, g.dx, leastOf(item));
}

/** The snapped rect a gesture commits (and the ghost previews). */
function commitRect(item: CanvasItemData, g: Interaction): Rect {
  if (g.kind === 'move')
    return {
      x: snap(item.x + g.dx),
      y: snap(item.y + g.dy),
      w: item.w,
      h: item.h,
    };
  if (g.kind === 'stretch') return stretched(item, g, true);
  return resizeRect(item, g.corner, g.dx, leastOf(item));
}

/** The canvas, once it is known how large it is: see openingCamera. */
export function CanvasView(
  props: Omit<ComponentProps<typeof Canvas>, 'viewport'>
) {
  const [viewport, setViewport] = useState<Size | null>(null);
  const ref = useRef<View>(null);
  const measured = (w: number, h: number) => {
    if (w <= 0 || h <= 0) return;
    // The two ways of measuring can differ by a fraction.
    setViewport((was) =>
      was && Math.abs(was.w - w) < 1 && Math.abs(was.h - h) < 1 ? was : { w, h }
    );
  };
  // Before the first frame; onLayout would hear it only after.
  useLayoutEffect(() => {
    // A DOM element on web, and on Android much like one.
    const el = ref.current as unknown as HTMLElement | null;
    const box = el?.getBoundingClientRect?.();
    if (box) measured(box.width, box.height);
  }, []);
  return (
    <View
      ref={ref}
      style={styles.root}
      onLayout={({ nativeEvent: { layout } }) =>
        measured(layout.width, layout.height)
      }
    >
      {viewport && <Canvas {...props} viewport={viewport} />}
    </View>
  );
}

/**
 * The infinite pan/zoom surface. Camera lives on reanimated shared values
 * (use-camera: withDecay fling with content-aware spring landings, withTiming
 * zoom glide, exact cursor anchoring). Everything renders in SCREEN space —
 * dots, items, ghost,
 * chrome each derive their frame from the camera via animated styles; there
 * is no transformed container (Android would clip its children's touch
 * targets). Items free-follow the pointer mid-gesture, preview their snapped
 * landing spot as a ghost, and ease into the committed grid rect on release.
 * Mounted afresh per canvas (see OpenLeaf's key).
 */
function Canvas({
  viewport,
  canvasId,
  store,
  undoManager,
  selectedId,
  allSelected,
  onSelect,
  onArchive,
  photosAfter,
  reveal,
  onRevealed,
  onShowInNotes,
  autoFit = true,
  onSpotlight,
  onReadOn,
  onOpenSection,
  tidying,
  onTidy,
}: {
  /** Its size on screen. */
  viewport: Size;
  canvasId: string;
  store: NotesStore;
  /** Scoped to this canvas; the same one for as long as it's mounted. */
  undoManager: Y.UndoManager;
  /** The selected card, shared with the notes. */
  selectedId: string | null;
  /** Every card is. */
  allSelected: boolean;
  /** Must be referentially stable (the gesture handlers hold on to it). */
  onSelect: (id: string | null) => void;
  onArchive: (id: string) => void;
  /** Places photos pasted while a card is being edited. */
  photosAfter: (id: string) => PlacePhotos;
  /** Photos to point out; `onRevealed` once that's done. */
  reveal: Reveal | null;
  onRevealed: () => void;
  /** Puts a photo taken out of the notes back in them. */
  onShowInNotes: (id: string) => void;
  /** A card was double-clicked: show its note in the notes too. */
  onSpotlight?: (id: string) => void;
  /** A card too long for the canvas: to the rest of it, in the notes. */
  onReadOn: (id: string) => void;
  /** To the section this one starts, in the notes. */
  onOpenSection: (id: string) => void;
  /** Until it is done, which is for `onTidy` to do. */
  tidying: Tidying | null;
  /** Puts each section's cards together, and them all across this `room`. */
  onTidy: (tidying: Tidying, room: number) => void;
  /**
   * Keep every card in view until the camera is moved. Off on a phone,
   * where fitting shrinks cards past reading: it opens at 100% on the
   * centre instead, and Fit zooms out once.
   */
  autoFit?: boolean;
}) {
  // Until you move the camera yourself it keeps every card in view (see the
  // auto-fit effect); moving it pins it, and Fit lets go again.
  const [pinned, setPinnedState] = useState(() => loadPinned(canvasId));
  const [panning, setPanning] = useState(false);
  // The text card being edited on the canvas (double-click; blur or Esc ends).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [interaction, setInteractionState] = useState<Interaction | null>(null);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const viewportRef = useRef<View>(null);

  const allItems = useYSnapshot<CanvasItems>(store.itemsMapFor(canvasId));
  // An empty note has no card until you type into it (its slot stays held),
  // except the one being edited here.
  const items = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(allItems).filter(
          ([id, item]) =>
            !(isTextItem(item) && item.text === '' && id !== editingId)
        )
      ),
    [allItems, editingId]
  );
  const order = useYSnapshot<string[]>(store.chunkListFor(canvasId));
  const sections = useMemo(
    () => sectionsOf(store, canvasId, items),
    // The order of the notes says which cards are in which.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, canvasId, items, order]
  );
  const frames = useMemo(() => framed(sections, items), [sections, items]);
  const [opening] = useState(() =>
    openingCamera(canvasId, viewport, items, sections, autoFit, reveal)
  );
  const { tx, ty, zoom, zoomPercent, api } = useCamera(canvasId, opening);
  const far = sections.length > 1 && zoomPercent < FAR;
  // A pan, by whatever means, stops with some of the cards still in sight.
  useEffect(() => {
    const all = boundsOf(frames);
    // Each has its bar on top of it.
    api.setReach(
      all && { ...all, y: all.y - BAR_RISE, h: all.h + BAR_RISE },
      viewport,
      fitAll(viewport, frames).zoom
    );
  }, [api, frames, viewport]);
  // A section being dragged, by its first chunk.
  const [dragging, setDraggingState] = useState<SectionDrag | null>(null);
  // Sections making way for one just set down: they glide, they don't jump.
  const [shove, setShove] = useState<Shove | null>(null);
  const shoving = useRef(0);

  // The one in-flight settle animation (single interacting item at a time).
  const settle = {
    x: useSharedValue(0),
    y: useSharedValue(0),
    w: useSharedValue(0),
    h: useSharedValue(0),
  };
  const settleRef = useRef(settle);

  // Current values for the stable gesture handlers; synced every render.
  // selectedId/interaction are also written SYNCHRONOUSLY by the handlers so
  // a begin→change sequence within one frame never reads stale values.
  const live = useRef({
    items,
    sections,
    far,
    dragging,
    selectedId,
    interaction,
    viewport,
    pinned,
    // Opened on all of it, and until you move it yourself: it still follows.
    fresh: false,
  });
  // What the camera was last brought to, until you move it yourself.
  const focused = useRef<{
    rect: Rect;
    most: (viewport: Size) => number;
  } | null>(null);
  useEffect(() => {
    live.current.items = items;
    live.current.sections = sections;
    live.current.far = far;
    live.current.viewport = viewport;
    live.current.selectedId = selectedId;
  });

  // Stable handler set shared by items and chrome (identity never changes).
  const handlers = useMemo(() => {
    const setPinned = (next: boolean) => {
      if (next) live.current.fresh = false;
      if (live.current.pinned === next) return;
      live.current.pinned = next;
      setPinnedState(next);
      savePinned(canvasId, next);
    };
    const s = settleRef.current;
    const setSelected = (id: string | null) => {
      live.current.selectedId = id;
      onSelect(id);
    };
    const setInteraction = (next: Interaction | null) => {
      live.current.interaction = next;
      setInteractionState(next);
    };
    const setDragging = (next: SectionDrag | null) => {
      live.current.dragging = next;
      setDraggingState(next);
    };
    const clearSettle = () => setSettlingId(null);
    const cancelSettle = () => {
      cancelAnimation(s.x);
      cancelAnimation(s.y);
      cancelAnimation(s.w);
      cancelAnimation(s.h);
      setSettlingId(null);
    };
    const startSettle = (id: string, from: Rect, to: Rect) => {
      s.x.value = from.x;
      s.y.value = from.y;
      s.w.value = from.w;
      s.h.value = from.h;
      setSettlingId(id);
      s.x.value = withTiming(to.x, SETTLE, (finished) => {
        if (finished) runOnJS(clearSettle)();
      });
      s.y.value = withTiming(to.y, SETTLE);
      s.w.value = withTiming(to.w, SETTLE);
      s.h.value = withTiming(to.h, SETTLE);
    };
    return {
      /** You moved the camera: stop fitting the cards. */
      pin: () => {
        focused.current = null;
        setPinned(true);
      },
      unpin: () => setPinned(false),
      select: (id: string | null) => {
        setSelected(id);
        if (id === null) setEditingId(null);
      },
      begin: (id: string) => {
        cancelSettle();
        setSelected(id);
        undoManager.stopCapturing();
      },
      beginSelected: () => {
        cancelSettle();
        undoManager.stopCapturing();
      },
      moveBy: (changeX: number, changeY: number) => {
        const g = live.current.interaction;
        const z = zoom.value;
        const dx = changeX / z;
        const dy = changeY / z;
        setInteraction(
          g?.kind === 'move'
            ? { ...g, dx: g.dx + dx, dy: g.dy + dy }
            : { kind: 'move', dx, dy }
        );
      },
      resizeBy: (corner: Corner, changeX: number) => {
        const g = live.current.interaction;
        const dx = changeX / zoom.value;
        setInteraction(
          g?.kind === 'resize' && g.corner === corner
            ? { ...g, dx: g.dx + dx }
            : { kind: 'resize', corner, dx }
        );
      },
      stretchBy: (side: Side, changeX: number) => {
        const g = live.current.interaction;
        const dx = changeX / zoom.value;
        setInteraction(
          g?.kind === 'stretch' && g.side === side
            ? { ...g, dx: g.dx + dx }
            : { kind: 'stretch', side, dx }
        );
      },
      /** As wide as its words: undoes a stretch you don't want any more. */
      fitSelected: () => {
        const { selectedId: id } = live.current;
        if (!id) return;
        undoManager.stopCapturing();
        store.fitCard(canvasId, id);
      },
      /** The card being stretched is to be this high by now. */
      follow: (_id: string, h: number) => {
        const g = live.current.interaction;
        if (g?.kind === 'stretch' && g.h !== h) setInteraction({ ...g, h });
      },
      end: () => {
        const { selectedId: id, interaction: g, items: current } = live.current;
        setInteraction(null);
        if (!id || !g) return;
        const item = current[id];
        if (!item) return;
        const free = freeRect(item, g);
        const commit = commitRect(item, g);
        if (
          commit.x !== item.x ||
          commit.y !== item.y ||
          commit.w !== item.w ||
          commit.h !== item.h
        )
          store.moveCard(canvasId, id, commit);
        // Ease from the released free rect into the snapped one.
        if (
          free.x !== commit.x ||
          free.y !== commit.y ||
          free.w !== commit.w ||
          free.h !== commit.h
        )
          startSettle(id, free, commit);
      },
      cancel: () => {
        if (live.current.interaction) setInteraction(null);
      },
      beginSection: (id: string) => {
        // One still being set down is where it was going, at once.
        const before = live.current.dragging;
        if (before?.to && (before.to.dx || before.to.dy))
          store.moveSection(canvasId, before.id, before.to.dx, before.to.dy);
        cancelSettle();
        setSelected(null);
        setEditingId(null);
        undoManager.stopCapturing();
        setDragging({ id, dx: 0, dy: 0 });
      },
      moveSectionBy: (changeX: number, changeY: number) => {
        const drag = live.current.dragging;
        if (!drag || drag.to) return;
        setDragging({
          ...drag,
          dx: drag.dx + changeX / zoom.value,
          dy: drag.dy + changeY / zoom.value,
        });
      },
      endSection: () => {
        const drag = live.current.dragging;
        if (!drag || drag.to) return;
        // Set down: it eases onto its squares, and only then is it there.
        const to = { dx: snap(drag.dx), dy: snap(drag.dy) };
        const began = Date.now();
        setDragging({ ...drag, to });
        const step = () => {
          const now = live.current.dragging;
          if (now?.id !== drag.id || now.to !== to) return;
          const t = Math.min(1, (Date.now() - began) / SET_DOWN_MS);
          const eased = 1 - (1 - t) ** 3;
          if (t < 1) {
            setDragging({
              ...now,
              dx: drag.dx + (to.dx - drag.dx) * eased,
              dy: drag.dy + (to.dy - drag.dy) * eased,
            });
            requestAnimationFrame(step);
            return;
          }
          const placed = () =>
            store.itemsMapFor(canvasId).toJSON() as Record<
              string,
              { x: number; y: number }
            >;
          const before = placed();
          if (to.dx || to.dy)
            store.moveSection(canvasId, drag.id, to.dx, to.dy);
          setDragging(null);
          // Whatever else that moved starts from where it was.
          const own = live.current.sections.find(({ id }) => id === drag.id);
          const by: Shove['by'] = {};
          for (const [id, now] of Object.entries(placed())) {
            const was = before[id];
            if (!was || own?.ids.includes(id)) continue;
            if (Math.abs(was.x - now.x) >= 1 || Math.abs(was.y - now.y) >= 1)
              by[id] = { dx: was.x - now.x, dy: was.y - now.y };
          }
          if (Object.keys(by).length === 0) return;
          const run = (shoving.current += 1);
          const from = Date.now();
          const over = own ? { id: own.id, ids: own.ids } : null;
          setShove({ by, left: 1, over });
          const glide = () => {
            if (shoving.current !== run) return;
            const t = Math.min(1, (Date.now() - from) / MAKE_WAY_MS);
            setShove(t < 1 ? { by, left: (1 - t) ** 3, over } : null);
            if (t < 1) requestAnimationFrame(glide);
          };
          requestAnimationFrame(glide);
        };
        requestAnimationFrame(step);
      },
      cancelSection: () => {
        const drag = live.current.dragging;
        if (drag && !drag.to) setDragging(null);
      },
    };
  }, [undoManager, store, canvasId, zoom, onSelect]);

  // Scrolling pans and modifiers zoom — the Figma/Miro convention, so a
  // trackpad's two-finger scroll moves the board (macOS adds the momentum).
  const onWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      handlers.pin();
      const el = viewportRef.current as unknown as HTMLElement | null;
      if (!el || !('getBoundingClientRect' in el)) return;
      const rect = el.getBoundingClientRect();
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (e.ctrlKey) {
        // Trackpad pinch: continuous input, apply directly.
        api.pinchAt(point, Math.exp(-e.deltaY * PINCH_WHEEL_SENSITIVITY));
      } else if (e.metaKey) {
        // Cmd + mouse wheel: glide toward the compounded target.
        api.glideZoomBy(point, Math.exp(-e.deltaY * WHEEL_ZOOM_SENSITIVITY));
      } else {
        api.stopAll();
        const unit = WHEEL_UNIT[e.deltaMode] ?? rect.height;
        let dx = e.deltaX * unit;
        let dy = e.deltaY * unit;
        // Shift + mouse wheel scrolls sideways (most browsers already swap).
        if (e.shiftKey && dx === 0) [dx, dy] = [dy, 0];
        api.panBy(-dx, -dy);
      }
    },
    [api, handlers]
  );
  useWheel(viewportRef, onWheel);

  const open = useRef(onOpenSection);
  useEffect(() => {
    open.current = onOpenSection;
  });
  // The box last pressed, lit for a moment; `at` makes a repeat count.
  const [pressed, setPressed] = useState<{ id: string; at: number } | null>(
    null
  );
  useEffect(() => {
    if (!pressed) return;
    const timer = setTimeout(() => setPressed(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [pressed]);

  // Background gestures write straight to the camera shared values.
  const backgroundGesture = useMemo(() => {
    const sectionAt = (point: Point) => {
      const { items: cards, sections: all } = live.current;
      // With only one there is nowhere to go.
      if (all.length < 2) return undefined;
      const { x, y } = screenToWorld(api.snapshot(), point);
      return all.find(({ ids }) => {
        const box = boxAround(ids.map((id) => cards[id]))!;
        return (
          x >= box.x && y >= box.y && x <= box.x + box.w && y <= box.y + box.h
        );
      });
    };
    // A drag is the canvas's own, wherever it starts: a section moves by its
    // bar alone (see CardBar).
    const pan = Gesture.Pan()
      .minDistance(PAN_MIN_DISTANCE)
      .runOnJS(true)
      .onStart(() => {
        if (live.current.dragging) return;
        api.stopAll();
        handlers.pin();
        setPanning(true);
      })
      .onChange((e) => {
        if (live.current.dragging) handlers.moveSectionBy(e.changeX, e.changeY);
        else api.panBy(e.changeX, e.changeY);
      })
      // Let go while moving, it glides on and slows to a stop, by mouse as
      // by finger, never past where a pan would stop. Every release resolves
      // a content-aware landing: if a card sits near where the momentum
      // would rest, the camera springs it into view.
      .onEnd((e) => {
        if (live.current.dragging) return handlers.endSection();
        api.fling(e.velocityX, e.velocityY, (natural) =>
          chooseFocusTarget(
            natural,
            live.current.viewport,
            Object.values(live.current.items)
          )
        );
      })
      .onFinalize(() => {
        setPanning(false);
        handlers.cancelSection();
      });
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => {
        api.stopAll();
        handlers.pin();
      })
      .onChange((e) =>
        api.pinchAt({ x: e.focalX, y: e.focalY }, e.scaleChange)
      );
    // Clicking empty canvas (reaches the background only) clears selection.
    // With none, or with the cards too small to press, it is for the section.
    const deselect = Gesture.Tap()
      .maxDuration(HOLD_MS)
      // Not a swipe across the canvas.
      .maxDistance(2 * PAN_MIN_DISTANCE)
      .runOnJS(true)
      .onEnd((e, success) => {
        if (!success) return;
        const { selectedId: id, far: small } = live.current;
        handlers.select(null);
        const section = id && !small ? undefined : sectionAt(e);
        if (!section?.note) return;
        setPressed({ id: section.id, at: Date.now() });
        open.current(section.note);
      });
    return Gesture.Simultaneous(pan, pinch, deselect);
  }, [api, handlers]);

  // Added while editing a card: they go after its note.
  usePhotoSpot(
    useCallback(
      () => (editingId ? photosAfter(editingId) : null),
      [editingId, photosAfter]
    ),
    'text'
  );

  useCanvasHotkeys({
    onDelete: () => {
      if (selectedId) onArchive(selectedId);
    },
    onUndo: () => undoManager.undo(),
    onRedo: () => undoManager.redo(),
  });

  // Auto-fit: while unpinned, every card added, moved or removed (and every
  // viewport resize) reframes the canvas. It opens that way already.
  // It holds still while all of them are in view as it is.
  // Whether the cards are there to be seen yet (see `settled`).
  const shown = useRef(false);
  const fitted = useRef({ pinned, viewport, camera: opening });
  // Only a canvas that opened with everything in sight keeps it there: one
  // that opened on the card you came from stays on that.
  useEffect(() => {
    const all = boundsOf(frames);
    live.current.fresh = all !== null && inView(opening, viewport, all);
    // On opening only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const was = fitted.current;
    const same = was.pinned === pinned && was.viewport === viewport;
    was.pinned = pinned;
    was.viewport = viewport;
    const all = boundsOf(frames);
    if (!autoFit) {
      // A phone's that opened on all its sections, and wasn't moved since,
      // goes after them when a change takes one out of sight. (Before they
      // are shown, that is put right at once: see showAll.)
      const follows = shown.current && live.current.fresh && frames.length > 1;
      if (follows && all && !inView(api.snapshot(), viewport, all))
        api.flyTo(fitAll(viewport, frames));
      return;
    }
    if (pinned) return;
    if (same && (!all || inView(was.camera, viewport, all))) return;
    was.camera = fitAll(viewport, frames);
    api.flyTo(was.camera);
  }, [autoFit, pinned, viewport, frames, api]);
  // Where it doesn't fit itself, a canvas that changes size (the keyboard goes,
  // or the screen is turned) keeps what you were looking at in the middle.
  const sized = useRef<Size | null>(null);
  useEffect(() => {
    const was = sized.current;
    sized.current = viewport;
    if (!was || (was.w === viewport.w && was.h === viewport.h)) return;
    if (focused.current) {
      const { rect, most } = focused.current;
      api.flyTo(focusCamera(viewport, rect, most(viewport)));
    } else if (!autoFit)
      api.panBy((viewport.w - was.w) / 2, (viewport.h - was.h) / 2);
  }, [viewport, autoFit, api]);
  // Points out photos, once they and the canvas are there to be seen.
  const opened = useRef(false);
  const seen = useRef<Reveal | null>(null);
  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    if (!reveal || seen.current === reveal) return;
    if (!reveal.ids.some((id) => items[id])) return;
    seen.current = reveal;
    const fits = autoFit && !live.current.pinned;
    const to = revealCamera(reveal, items, viewport, api.snapshot(), fits);
    if (!to) return;
    handlers.pin();
    // It opened there.
    if (!first) api.flyTo(to.camera);
    if (reveal.go) focused.current = to.focus;
  }, [reveal, items, viewport, autoFit, api, handlers]);
  useEffect(() => {
    if (!reveal) return;
    const timer = setTimeout(onRevealed, HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [reveal, onRevealed]);

  const fitOnce = () => {
    focused.current = null;
    api.flyTo(fitAll(viewport, frames));
  };
  const tidyUp = useEffectEvent((asked: Tidying) => {
    onTidy(asked, roomAcross(viewport));
    focused.current = null;
    const now = store.itemsMapFor(canvasId).toJSON() as CanvasItems;
    const boxes = framed(sectionsOf(store, canvasId, now), now);
    // At 100% whatever there is: with more than the window is tall it stays
    // on the top of it, and isn't fitted again, which would zoom out.
    if (fitAll(viewport, boxes).zoom < HOME_ZOOM) handlers.pin();
    else handlers.unpin();
    fitted.current.camera = topLeftCamera(withBars(boxes));
    api.flyTo(fitted.current.camera);
  });

  // Double-click: glide the card front and centre, show its note in the
  // notes, and (a text card) start editing it right there.
  const spotlight = useRef(onSpotlight);
  spotlight.current = onSpotlight;
  const focusItem = useCallback(
    (id: string) => {
      const item = live.current.items[id];
      if (!item) return;
      handlers.pin();
      const { viewport: size } = live.current;
      const most = (next: Size) => closest(item, next);
      api.flyTo(focusCamera(size, item, most(size)));
      focused.current = { rect: item, most };
      handlers.select(id);
      // One that is cut short is written in where all of it is.
      if (isTextItem(item) && item.h < tallest(item.w)) setEditingId(id);
      spotlight.current?.(id);
    },
    [api, handlers]
  );
  // A video starts playing: come close enough to watch it.
  const playItem = useCallback(
    (id: string) => {
      const item = live.current.items[id];
      if (!item) return;
      handlers.pin();
      const most = () => VIDEO_WIDTH / item.w;
      api.flyTo(focusCamera(live.current.viewport, item, most()));
      focused.current = { rect: item, most };
      handlers.select(id);
    },
    [api, handlers]
  );
  // A card just broken off, to go to once it's on the canvas: it may have
  // landed out of view.
  const following = useRef<string | null>(null);
  const editItem = useCallback(
    (id: string, text: string) => {
      // A break on the card splits it: the new card takes the rest, and
      // editing carries on there.
      const split = store.typeChunk(canvasId, id, text);
      wroteNote();
      if (!split) return;
      following.current = split;
      handlers.select(split);
      setEditingId(split);
    },
    [store, canvasId, handlers]
  );
  useEffect(() => {
    const item = following.current && items[following.current];
    if (!item) return;
    following.current = null;
    api.flyTo(focusCamera(live.current.viewport, item));
  }, [items, api]);
  // Only the card that lost focus: another may have taken over the editing.
  const endEdit = useCallback(
    (id: string) => setEditingId((now) => (now === id ? null : now)),
    []
  );
  const toggleItem = useCallback(
    (id: string, line: number) => {
      const item = live.current.items[id];
      if (item && isTextItem(item))
        store.setChunkText(canvasId, id, toggleTask(item.text, line));
    },
    [store, canvasId]
  );

  const resized = useRef(0);
  const fitHeight = useCallback(
    (id: string, h: number, w?: number) => {
      resized.current += 1;
      if (w === undefined) store.setCardHeight(canvasId, id, h);
      else store.setCardSize(canvasId, id, { w, h });
    },
    [store, canvasId]
  );
  // A phone's canvas that opened with all its sections in sight still has
  // them there once its cards are measured, which shoves some about: put
  // right before any is shown, so nothing is seen to move.
  const showAll = useRef(() => {});
  showAll.current = () => {
    const now = live.current;
    if (autoFit || !now.fresh || now.sections.length < 2) return;
    const boxes = framed(now.sections, now.items);
    const all = boundsOf(boxes);
    if (!all || inView(api.snapshot(), now.viewport, all)) return;
    const camera = fitAll(now.viewport, boxes);
    api.stopAll();
    tx.value = camera.x;
    ty.value = camera.y;
    zoom.value = camera.zoom;
  };
  // What you wrote with the canvas closed is only measured here, and can move
  // other cards: they are kept out of sight for the moment that takes.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let frames = 0;
    let calm = 0;
    let before = resized.current;
    let next = requestAnimationFrame(function look() {
      calm = resized.current === before ? calm + 1 : 0;
      before = resized.current;
      frames += 1;
      if (calm >= CALM_FRAMES || frames >= MOST_FRAMES) {
        showAll.current();
        shown.current = true;
        setSettled(true);
      } else next = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(next);
  }, []);
  // Once its cards are measured, when the canvas opened for it.
  const tidied = useRef<Tidying | null>(null);
  useEffect(() => {
    if (!tidying || !settled || tidied.current === tidying) return;
    tidied.current = tidying;
    tidyUp(tidying);
  }, [tidying, settled]);

  const viewportCenter = () => ({ x: viewport.w / 2, y: viewport.h / 2 });
  const zoomStep = (direction: 1 | -1) => {
    handlers.pin();
    api.glideZoomBy(
      viewportCenter(),
      direction === 1 ? ZOOM_STEP : 1 / ZOOM_STEP
    );
  };
  const zoomReset = () => {
    handlers.pin();
    api.glideZoomTo(viewportCenter(), HOME_ZOOM);
  };

  const sorted = Object.values(items).sort(
    (a, b) => a.z - b.z || a.id.localeCompare(b.id)
  );
  const selectedItem = selectedId ? (items[selectedId] ?? null) : null;
  // Where a card is drawn: with the pointer while it, or its section, is
  // being dragged.
  const dragged = dragging && sections.find(({ id }) => id === dragging.id);
  const placeOf = (item: CanvasItemData): Rect => {
    if (item.id === selectedId) return freeRect(item, interaction);
    const { x, y, w, h } = item;
    if (dragging && dragged?.ids.includes(item.id))
      return { x: x + dragging.dx, y: y + dragging.dy, w, h };
    const back = shove?.by[item.id];
    return back
      ? { x: x + back.dx * shove.left, y: y + back.dy * shove.left, w, h }
      : { x, y, w, h };
  };
  const amongOthers =
    selectedId !== null &&
    (sections.find(({ ids }) => ids.includes(selectedId))?.ids.length ?? 0) > 1;
  const panBy = useCallback(
    (changeX: number, changeY: number) => {
      handlers.pin();
      api.panBy(changeX, changeY);
    },
    [handlers, api]
  );
  const times = useTimeLeft(store, canvasId, allItems);
  const titles = useMemo(
    () => store.sectionTitles(canvasId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- allItems says when
    [store, canvasId, allItems]
  );
  const boxes = sections.map((section) => ({
    ...section,
    rect: boxAround(section.ids.map((id) => placeOf(items[id])))!,
  }));
  const noteSelected =
    Platform.OS !== 'web' &&
    !editingId &&
    selectedItem &&
    isTextItem(selectedItem);
  const chromeRect = selectedItem ? freeRect(selectedItem, interaction) : null;
  const ghost =
    selectedItem && interaction ? commitRect(selectedItem, interaction) : null;

  return (
    <ThemedView style={styles.root}>
      <View
        ref={viewportRef}
        style={[styles.viewport, webCursor(panning ? 'grabbing' : 'grab')]}
      >
        <CanvasDots
          size={viewport}
          start={opening}
          tx={tx}
          ty={ty}
          zoom={zoom}
        />
        <GestureDetector gesture={backgroundGesture}>
          <View
            style={[
              styles.surface,
              far && [styles.overCards, webCursor('pointer')],
            ]}
            collapsable={false}
          />
        </GestureDetector>
        {settled &&
          boxes.map(({ id, rect }) => (
            <SectionBox
              key={id}
              rect={rect}
              lit={id === pressed?.id || id === dragging?.id}
              lifted={id === dragging?.id && !dragging.to}
              over={id === (dragging ?? shove?.over)?.id}
              fade={fadeOf(times?.get(id))}
              tx={tx}
              ty={ty}
              zoom={zoom}
            />
          ))}
        {sorted.map((item) => (
          <CanvasItem
            key={item.id}
            item={item}
            hidden={!settled}
            fade={fadeOf(times?.get(item.id))}
            raised={(dragged ?? shove?.over)?.ids.includes(item.id) ?? false}
            rect={placeOf(item)}
            settling={item.id === settlingId}
            settle={settle}
            tx={tx}
            ty={ty}
            zoom={zoom}
            // Pressed, it is selected; dragged, the canvas goes with it. Only
            // its bar moves it.
            onBegin={handlers.begin}
            onMoveBy={panBy}
            onEnd={nothing}
            onCancel={nothing}
            // Not while it's being dragged, resized or eased into place:
            // its height then belongs to the gesture.
            stretching={
              item.id === selectedId && interaction?.kind === 'stretch'
            }
            onFitHeight={
              item.id === selectedId && interaction?.kind === 'stretch'
                ? handlers.follow
                : (item.id === selectedId && interaction) ||
                    item.id === settlingId
                  ? undefined
                  : fitHeight
            }
            onDoubleTap={focusItem}
            editing={item.id === editingId}
            onEdit={editItem}
            onEditEnd={endEdit}
            onToggle={toggleItem}
            onPlay={playItem}
            onReadOn={onReadOn}
          />
        ))}
        {settled &&
          (allSelected ? Object.keys(items) : reveal?.ids)?.map((id) =>
            // The selection already has a border of its own.
            items[id] && id !== selectedId ? (
              <HighlightRing
                key={id}
                rect={items[id]}
                tx={tx}
                ty={ty}
                zoom={zoom}
              />
            ) : null
          )}
        {ghost && (
          <GhostRect
            rect={ghost}
            tx={tx}
            ty={ty}
            zoom={zoom}
            color={theme.textSecondary}
          />
        )}
        {settled &&
          boxes.map(({ id, rect }) => (
            <CardBar
              key={id}
              id={id}
              rect={rect}
              title={titles.get(id)?.title}
              days={times?.get(id)?.days}
              fade={fadeOf(times?.get(id))}
              // Another one in your hand goes over it.
              under={
                (dragging ?? shove?.over) != null &&
                id !== (dragging ?? shove?.over)?.id
              }
              tx={tx}
              ty={ty}
              zoom={zoom}
              onBegin={handlers.beginSection}
              onMoveBy={handlers.moveSectionBy}
              onEnd={handlers.endSection}
              onCancel={handlers.cancelSection}
            />
          ))}
        {/* One of several in its section: it has a bar of its own. */}
        {settled && selectedItem && chromeRect && !editingId && amongOthers && (
          <CardBar
            id={selectedItem.id}
            rect={chromeRect}
            own
            tx={tx}
            ty={ty}
            zoom={zoom}
            onBegin={handlers.begin}
            onMoveBy={handlers.moveBy}
            onEnd={handlers.end}
            onCancel={handlers.cancel}
          />
        )}
        {settled && selectedItem && chromeRect && (
          <SelectionChrome
            rect={chromeRect}
            // Alone in its section, it is the card you see: all of it.
            outset={amongOthers ? undefined : BOX_PAD}
            settling={selectedId !== null && selectedId === settlingId}
            settle={settle}
            tx={tx}
            ty={ty}
            zoom={zoom}
            action={
              selectedItem && !isTextItem(selectedItem) && selectedItem.hidden
                ? {
                    label: 'Show in notes',
                    onPress: () => onShowInNotes(selectedItem.id),
                  }
                : undefined
            }
          />
        )}
        {/* No key for it there. For a photo or file it is in the bar. */}
        {noteSelected && (
          <Tap
            accessibilityLabel="Archive card"
            onPress={() => onArchive(selectedItem.id)}
            style={[
              styles.archive,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
              },
            ]}
          >
            <ArchiveIcon size={20} />
          </Tap>
        )}
        <ZoomControl
          percent={zoomPercent}
          onStep={zoomStep}
          onReset={zoomReset}
          onFit={!autoFit ? fitOnce : pinned ? handlers.unpin : undefined}
        />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  archive: {
    position: 'absolute',
    left: Spacing.three,
    bottom: Spacing.three,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    // With the zoom control, over every card.
    zIndex: 1_000_001,
  },
  root: {
    flex: 1,
  },
  viewport: {
    flex: 1,
    overflow: 'hidden',
  },
  // Where cards are too small to press, the canvas takes what is for them.
  overCards: {
    zIndex: 999_997,
  },
  surface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
