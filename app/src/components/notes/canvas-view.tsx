/* eslint-disable react-hooks/refs --
 * RNGH requires gesture objects (and therefore the callbacks inside them) to
 * stay REFERENTIALLY STABLE while a gesture runs — a recreated gesture
 * detaches the active handler mid-drag. The documented pattern is stable
 * callbacks reading current values through a ref; those reads happen in
 * event context, not render, which the react-hooks/refs rule can't see
 * through the closures. Disabled file-wide with that understanding.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  Easing,
  cancelAnimation,
  runOnJS,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { TrashIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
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
  snap,
} from '@/notes/canvas-math';
import { toggleTask } from '@/notes/markdown';
import { isTextItem } from '@/notes/types';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import { loadPinned, savePinned } from '@/notes/viewport-memory';
import { useTheme } from '@/hooks/use-theme';
import { webCursor } from '@/utils/web-cursor';

import { CanvasItem } from './canvas-item';
import { DotGrid } from './dot-grid';
import { GhostRect } from './ghost-rect';
import { HighlightRing } from './highlight-ring';
import { SelectionChrome } from './selection-chrome';
import { useCamera } from './use-camera';
import { useCanvasHotkeys } from './use-hotkeys';
import { usePhotoSpot } from './use-photo-spot';
import { useWheel } from './use-wheel';
import { ZoomControl } from './zoom-control';

import type { Corner, Rect, Size } from '@/notes/canvas-math';
import type { NotesStore } from '@/notes/store';
import type { CanvasItem as CanvasItemData, CanvasItems } from '@/notes/types';
import type { PlacePhotos } from './use-paste';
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
/** How long revealed photos stay ringed. */
const HIGHLIGHT_MS = 1600;
/** Distinguishes a drag from a click so taps can reach items/deselection. */
const PAN_MIN_DISTANCE = 4;
/** Release → snapped-grid ease. */
const SETTLE = { duration: 120, easing: Easing.out(Easing.cubic) };

/**
 * Photos to point out: `go` takes you to them; otherwise the camera stays
 * where it is unless they are out of view.
 */
export type Reveal = { ids: string[]; go: boolean };

/** An in-flight item drag/resize (ephemeral — committed to Yjs on drop). */
type Interaction =
  | { kind: 'move'; dx: number; dy: number }
  | { kind: 'resize'; corner: Corner; dx: number };

/** Mid-gesture rect: follows the pointer EXACTLY (grid applies on release). */
function freeRect(item: CanvasItemData, g: Interaction | null): Rect {
  if (!g) return { x: item.x, y: item.y, w: item.w, h: item.h };
  if (g.kind === 'move')
    return { x: item.x + g.dx, y: item.y + g.dy, w: item.w, h: item.h };
  return resizeRectFree(item, g.corner, g.dx);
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
  return resizeRect(item, g.corner, g.dx);
}

/**
 * The infinite pan/zoom surface. Camera lives on reanimated shared values
 * (use-camera: withDecay fling with content-aware spring landings, withTiming
 * zoom glide, exact cursor anchoring). Everything renders in SCREEN space —
 * grid, items, ghost,
 * chrome each derive their frame from the camera via animated styles; there
 * is no transformed container (Android would clip its children's touch
 * targets). Items free-follow the pointer mid-gesture, preview their snapped
 * landing spot as a ghost, and ease into the committed grid rect on release.
 * Mounted afresh per canvas (see OpenLeaf's key).
 */
export function CanvasView({
  canvasId,
  store,
  undoManager,
  selectedId,
  allSelected,
  onSelect,
  onDelete,
  photosAfter,
  reveal,
  onRevealed,
  onShowInNotes,
  autoFit = true,
  onSpotlight,
}: {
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
  onDelete: (id: string) => void;
  /** Places photos pasted while a card is being edited. */
  photosAfter: (id: string) => PlacePhotos;
  /** Photos to point out; `onRevealed` once that's done. */
  reveal: Reveal | null;
  onRevealed: () => void;
  /** Puts a photo taken out of the notes back in them. */
  onShowInNotes: (id: string) => void;
  /** A card was double-clicked: show its note in the notes too. */
  onSpotlight?: (id: string) => void;
  /**
   * Keep every card in view until the camera is moved. Off on a phone,
   * where fitting shrinks cards past reading: it opens at 100% on the
   * centre instead, and Fit zooms out once.
   */
  autoFit?: boolean;
}) {
  const theme = useTheme();
  const { tx, ty, zoom, zoomPercent, api } = useCamera(canvasId);
  // Until you move the camera yourself it keeps every card in view (see the
  // auto-fit effect); moving it pins it, and Fit lets go again.
  const [pinned, setPinnedState] = useState(() => loadPinned(canvasId));
  const [viewport, setViewport] = useState<Size>({ w: 0, h: 0 });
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
  const live = useRef({ items, selectedId, interaction, viewport, pinned });
  useEffect(() => {
    live.current.items = items;
    live.current.viewport = viewport;
    live.current.selectedId = selectedId;
  });

  // Stable handler set shared by items and chrome (identity never changes).
  const handlers = useMemo(() => {
    const setPinned = (next: boolean) => {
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
      pin: () => setPinned(true),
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
          store.updateItem(canvasId, id, commit);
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

  // Background gestures write straight to the camera shared values.
  const backgroundGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(PAN_MIN_DISTANCE)
      .runOnJS(true)
      .onStart(() => {
        api.stopAll();
        handlers.pin();
        setPanning(true);
      })
      .onChange((e) => api.panBy(e.changeX, e.changeY))
      // Every release resolves a content-aware landing: if an image sits near
      // where the momentum would rest, the camera springs it into view.
      .onEnd((e) =>
        api.fling(e.velocityX, e.velocityY, (natural) =>
          chooseFocusTarget(
            natural,
            live.current.viewport,
            Object.values(live.current.items)
          )
        )
      )
      .onFinalize(() => setPanning(false));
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
    const deselect = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (success) handlers.select(null);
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
      if (selectedId) onDelete(selectedId);
    },
    onUndo: () => undoManager.undo(),
    onRedo: () => undoManager.redo(),
  });

  // Auto-fit: while unpinned, every card added, moved or removed (and every
  // viewport resize) reframes the canvas — at once on open, eased after.
  const fitted = useRef(false);
  useEffect(() => {
    if (viewport.w <= 0 || viewport.h <= 0) return;
    if (!autoFit) {
      if (!fitted.current)
        api.fitTo(
          { x: viewport.w / 2, y: viewport.h / 2, zoom: HOME_ZOOM },
          false
        );
      fitted.current = true;
      return;
    }
    if (pinned) return;
    api.fitTo(fitCamera(viewport, Object.values(items)), fitted.current);
    fitted.current = true;
  }, [autoFit, pinned, viewport, items, api]);
  // Points out photos, once they and the canvas are there to be seen.
  const opened = useRef(false);
  const seen = useRef<Reveal | null>(null);
  useEffect(() => {
    if (viewport.w <= 0 || viewport.h <= 0) return;
    const opening = !opened.current;
    opened.current = true;
    if (!reveal || seen.current === reveal) return;
    const frame = boundsOf(reveal.ids.map((id) => items[id]).filter(Boolean));
    if (!frame) return;
    seen.current = reveal;
    const now = api.snapshot();
    // The auto-fit brings them into view by itself.
    const fits = autoFit && !live.current.pinned;
    if (reveal.go || (!fits && !inView(now, viewport, frame))) {
      handlers.pin();
      const camera = focusCamera(
        viewport,
        frame,
        reveal.go ? FOCUS_ZOOM_MAX : now.zoom
      );
      if (opening) api.fitTo(camera, false);
      else api.flyTo(camera);
    }
  }, [reveal, items, viewport, autoFit, api, handlers]);
  useEffect(() => {
    if (!reveal) return;
    const timer = setTimeout(onRevealed, HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [reveal, onRevealed]);

  const fitOnce = () =>
    api.fitTo(fitCamera(viewport, Object.values(items)), true);

  // Double-click: glide the card front and centre, show its note in the
  // notes, and (a text card) start editing it right there.
  const spotlight = useRef(onSpotlight);
  spotlight.current = onSpotlight;
  const focusItem = useCallback(
    (id: string) => {
      const item = live.current.items[id];
      if (!item) return;
      handlers.pin();
      api.flyTo(focusCamera(live.current.viewport, item));
      handlers.select(id);
      if (isTextItem(item)) setEditingId(id);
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
      api.flyTo(focusCamera(live.current.viewport, item, VIDEO_WIDTH / item.w));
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

  const fitHeight = useCallback(
    (id: string, h: number, w?: number) =>
      w === undefined
        ? store.setCardHeight(canvasId, id, h)
        : store.setCardSize(canvasId, id, { w, h }),
    [store, canvasId]
  );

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
  const chromeRect = selectedItem ? freeRect(selectedItem, interaction) : null;
  const ghost =
    selectedItem && interaction ? commitRect(selectedItem, interaction) : null;

  return (
    <ThemedView style={styles.root}>
      <View
        ref={viewportRef}
        style={[styles.viewport, webCursor(panning ? 'grabbing' : 'grab')]}
        onLayout={(e) =>
          setViewport({
            w: e.nativeEvent.layout.width,
            h: e.nativeEvent.layout.height,
          })
        }
      >
        <DotGrid tx={tx} ty={ty} zoom={zoom} />
        <GestureDetector gesture={backgroundGesture}>
          <View style={styles.surface} collapsable={false} />
        </GestureDetector>
        {sorted.map((item) => (
          <CanvasItem
            key={item.id}
            item={item}
            rect={
              item.id === selectedId
                ? freeRect(item, interaction)
                : { x: item.x, y: item.y, w: item.w, h: item.h }
            }
            settling={item.id === settlingId}
            settle={settle}
            tx={tx}
            ty={ty}
            zoom={zoom}
            onBegin={handlers.begin}
            onMoveBy={handlers.moveBy}
            onEnd={handlers.end}
            onCancel={handlers.cancel}
            // Not while it's being dragged, resized or eased into place:
            // its height then belongs to the gesture.
            onFitHeight={
              (item.id === selectedId && interaction) || item.id === settlingId
                ? undefined
                : fitHeight
            }
            onDoubleTap={focusItem}
            editing={item.id === editingId}
            onEdit={editItem}
            onEditEnd={endEdit}
            onToggle={toggleItem}
            onPlay={playItem}
          />
        ))}
        {(allSelected ? Object.keys(items) : reveal?.ids)?.map((id) =>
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
        {chromeRect && (
          <SelectionChrome
            rect={chromeRect}
            settling={selectedId !== null && selectedId === settlingId}
            settle={settle}
            tx={tx}
            ty={ty}
            zoom={zoom}
            onBegin={handlers.beginSelected}
            onResizeBy={handlers.resizeBy}
            onEnd={handlers.end}
            onCancel={handlers.cancel}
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
        {/* No key for it there. Not on the card, as a file's is too small. */}
        {Platform.OS !== 'web' && selectedItem && !editingId && (
          <Tap
            accessibilityLabel="Delete card"
            onPress={() => onDelete(selectedItem.id)}
            style={[
              styles.delete,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
              },
            ]}
          >
            <TrashIcon size={20} color={theme.textSecondary} />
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
  delete: {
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
  surface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
