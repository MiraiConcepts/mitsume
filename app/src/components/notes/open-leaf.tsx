import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import { restoreBlobs } from '@/notes/delete-item';
import { copyImage } from '@/notes/copy-image';
import { leafUndo } from '@/notes/leaf-undo';
import { soleLink } from '@/notes/links';
import { saveOriginal } from '@/notes/save-original';
import { canShare, sharePhoto } from '@/notes/share-photo';
import { isFileItem, isTextItem } from '@/notes/types';
import { copyText } from '@/utils/copy-text';
import { flash } from '@/utils/flash';

import { CanvasView } from './canvas-view';
import { DIVIDER, Notepad } from './notepad';
import { PhotoViewer } from './photo-viewer';
import { PicturePicker } from './picture-picker';
import { SearchOver } from './search-over';
import { actionsFor } from './photo-actions';
import { PhotoMenu } from './photo-menu';
import { useCardKeys } from './use-card-keys';
import { usePhotoMenu } from './use-photo-menu';
import { NOTES_ID, useSelectAll } from './use-select-all';
import { usePhotoSpot } from './use-photo-spot';
import { useUndoLast } from './use-undo-last';

import type { Reveal, Tidying } from './canvas-view';
import type { Spotlight } from './notepad';
import type { PhotoAction } from './photo-actions';
import type { PhotoMenuAt } from './use-photo-menu';
import type { PlacePhotos } from './use-paste';
import type { Half } from './use-select-all';

import type { NotesStore } from '@/notes/store';
import type { CanvasItem, ImageItem } from '@/notes/types';

/**
 * The selected card, shared by both halves, and the half it was selected in:
 * that one's keys apply (the arrows walk the notes, say).
 */
type Selection = {
  id: string;
  in: 'notes' | 'canvas';
};

/** On an undo step: that the undo key takes it back, also in the notes. */
const STEP = 'step';

/**
 * An open leaf: its notes, its canvas or both, and what the two share — the
 * selection, adding photos, archiving a card, and undoing those. Mount with
 * key={leafId} — a fresh instance per leaf.
 */
export function OpenLeaf({
  leafId,
  store,
  showNotes,
  showCanvas,
  autoFit,
  onView,
  tidying,
  onTidied,
  onActions,
  goTo,
  onArrived,
}: {
  leafId: string;
  store: NotesStore;
  showNotes: boolean;
  showCanvas: boolean;
  /** See CanvasView. */
  autoFit: boolean;
  /** Where only one half shows: switch to this one. */
  onView: (view: 'notes' | 'canvas') => void;
  /** The canvas is to be tidied; `onTidied` once it is. */
  tidying: Tidying | null;
  onTidied: () => void;
  /** What can be done to the selected photo or file, for the bar. */
  onActions: (actions: PhotoAction[] | null) => void;
  /**
   * A note found by searching, to open at or go to; `onArrived` (stable) once
   * it is taken.
   */
  goTo: Spotlight | null;
  onArrived: () => void;
}) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectedId = selection?.id ?? null;
  // Every card, or a section of the notes (its chunks), instead of one card.
  const [all, setAll] = useState<{ half: Half; ids: string[] } | null>(null);
  // The note you were last in, whose section that is.
  const lastNote = useRef<string | null>(null);
  // The half you were last in, for keys pressed with nothing selected.
  const lastIn = useRef<Half>('notes');
  const selectIn = useCallback((half: Half, id: string | null) => {
    lastIn.current = half;
    setAll(null);
    setSelection(id === null ? null : { id, in: half });
  }, []);
  const selectInNotes = useCallback(
    (id: string | null) => {
      if (id !== null) lastNote.current = id;
      selectIn('notes', id);
    },
    [selectIn]
  );
  const enterNote = useCallback(
    (id: string | null) => {
      lastNote.current = id;
      selectIn('notes', null);
    },
    [selectIn]
  );
  const selectOnCanvas = useCallback(
    (id: string | null) => selectIn('canvas', id),
    [selectIn]
  );

  // Undo/redo of canvas steps, archiving from either half included.
  // Kept when the leaf closes, for when it is opened again.
  const [leaf] = useState(() => leafUndo(store, leafId));
  const undoManager = leaf.manager;

  useEffect(() => {
    const restore = () => void restoreBlobs(store);
    undoManager.on('stack-item-popped', restore);
    return () => undoManager.off('stack-item-popped', restore);
  }, [undoManager, store]);

  // Undo takes back the latest step, so a step can offer it only until there
  // is another, or until the leaf closes.
  const last = useRef<{ undo: () => void } | null>(null);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    const outdated = () => {
      last.current = null;
    };
    const events = [
      'stack-item-added',
      'stack-item-updated',
      'stack-item-popped',
    ] as const;
    events.forEach((event) => undoManager.on(event, outdated));
    return () => {
      closed.current = true;
      events.forEach((event) => undoManager.off(event, outdated));
      outdated();
    };
  }, [undoManager]);
  // How often a note was written in: what was archived before the last time is
  // not taken back ahead of that writing.
  const { writes } = leaf;
  const takeBack = useCallback(
    function undo(): boolean {
      const at = undoManager.undoStack.at(-1)?.meta.get(STEP);
      if (at === undefined) return false;
      undoManager.undo();
      // Several archived in a row come back one by one.
      const before = undoManager.undoStack.at(-1)?.meta.get(STEP);
      last.current = before === at ? { undo } : null;
      return true;
    },
    [undoManager]
  );
  // With the caret in no note: whatever was done last, writing or a step.
  const older = useCallback(
    () => leaf.undoLatest(() => void (takeBack() || undoManager.undo())),
    [leaf, takeBack, undoManager]
  );
  const newer = useCallback(() => leaf.redoLatest(), [leaf]);
  useUndoLast(last, older, newer, writes);

  /** Does one undoable step: the undo key takes it back (see useUndoLast). */
  const step = useCallback(
    <T,>(run: () => T): T => {
      undoManager.stopCapturing();
      const before = undoManager.undoStack.at(-1);
      const result = run();
      undoManager.stopCapturing();
      const made = undoManager.undoStack.at(-1);
      if (!made || made === before) return result;
      made.meta.set(STEP, writes.current);
      // Photos can be ready only after you've gone to another leaf.
      if (!closed.current) last.current = { undo: takeBack };
      return result;
    },
    [undoManager, takeBack, writes]
  );

  // As one change that undo knows of, whatever it is made of.
  const stepInNotes = useCallback(
    (run: () => void) => step(() => store.transactUI(run)),
    [step, store]
  );

  const archiveCard = useCallback(
    (id: string) => {
      if (!store.getItem(leafId, id)) return;
      step(() => store.archiveCards(leafId, [id]));
      setSelection(null);
    },
    [store, leafId, step]
  );

  const photosIn = (ids: string[]) =>
    ids
      .map((id) => store.getItem(leafId, id))
      .filter((item) => item !== undefined)
      .filter((item) => !isTextItem(item));
  const archiveSection = (ids: string[]) => {
    step(() => store.archiveCards(leafId, ids));
    setSelection(null);
  };
  // The text of these notes, or the photo if that is all there is: the
  // clipboard takes no more than one.
  const copySection = (ids: string[]) => {
    const text = store.notesText(leafId, ids);
    const photos = photosIn(ids).filter((item) => !isFileItem(item));
    if (!text && photos.length !== 1) {
      // Nothing to copy, or photos, which copy one at a time.
      return flash(ids, 'no');
    }
    if (!text) return copyPhoto(photos[0]);
    // The text, without the photos: only what was copied is lit.
    const copied = ids.filter((id) => {
      const item = store.getItem(leafId, id);
      return item !== undefined && isTextItem(item);
    });
    copyText(text).then(
      () => flash(copied),
      (error) => console.warn('mitsume: could not copy the text', error)
    );
  };
  const savePhoto = useCallback(
    (item: ImageItem) =>
      void saveOriginal(item).catch((error) =>
        console.warn('mitsume: could not save the original', error)
      ),
    []
  );
  const copyPhoto = useCallback(
    (photo: ImageItem) =>
      void copyImage(photo).then(
        () => flash([photo.id]),
        (error) => console.warn('mitsume: could not copy the image', error)
      ),
    []
  );
  const copyCard = (item: CanvasItem) => {
    if (!isTextItem(item) && !isFileItem(item)) return copyPhoto(item);
    const link = isTextItem(item) ? soleLink(item.text) : null;
    const text = isTextItem(item) ? (link ?? item.text) : item.name;
    copyText(text).then(
      () => flash([item.id]),
      (error) => console.warn('mitsume: could not copy the text', error)
    );
  };
  useCardKeys(() => (selectedId && store.getItem(leafId, selectedId)) || null, {
    onCopy: copyCard,
    onSave: savePhoto,
  });

  // What the bar and a right-click offer for a photo or file.
  const deeds = useMemo(
    () => ({
      copy: copyPhoto,
      share: canShare ? shareOrSay : undefined,
      save: savePhoto,
      archive: archiveCard,
    }),
    [copyPhoto, savePhoto, archiveCard]
  );
  const actionsOf = useCallback(
    (id: string | null) => {
      const item = id === null ? undefined : store.getItem(leafId, id);
      return item && !isTextItem(item) ? actionsFor(item, deeds) : null;
    },
    [store, leafId, deeds]
  );
  useEffect(() => {
    onActions(actionsOf(selectedId));
    return () => onActions(null);
  }, [onActions, actionsOf, selectedId]);
  const [menu, setMenu] = useState<
    (PhotoMenuAt & { actions: PhotoAction[] }) | null
  >(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  usePhotoMenu((at) => {
    const actions = actionsOf(at.id);
    if (!actions) return false;
    selectIn(at.half, at.id);
    setMenu({ ...at, actions });
    return true;
  });
  useSelectAll({
    all: all?.half ?? null,
    current: () =>
      !showCanvas ? 'notes' : !showNotes ? 'canvas' : lastIn.current,
    onSelect: (half) => {
      if (!half) return setAll(null);
      const ids =
        half === 'notes'
          ? store.sectionOf(leafId, lastNote.current)
          : store.chunkOrder(leafId);
      if (ids.length === 0) return;
      lastIn.current = half;
      setSelection(null);
      setAll({ half, ids });
    },
    onDelete: () => {
      if (all?.half === 'notes') archiveSection(all.ids);
      else step(() => store.archiveCards(leafId, store.chunkOrder(leafId)));
      setAll(null);
    },
    onCopy: () => copySection(all?.ids ?? []),
    onCut: (half) => {
      const ids = all?.ids ?? [];
      const text = store.notesText(leafId, ids);
      // Every card of the canvas is more than you'd cut; photos can't be.
      if (half === 'canvas' || !text) return flash(ids, 'no');
      copyText(text).then(
        () => {
          archiveSection(ids);
          setAll(null);
        },
        (error) => console.warn('mitsume: could not copy the text', error)
      );
    },
  });

  // Photos the canvas should show you, until it has.
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const revealed = useCallback(() => setReveal(null), []);

  /** Where photos or files added now will go: after this note. */
  const photosAfter = useCallback(
    (after: string | null | undefined, select = false): PlacePhotos =>
      (images) => {
        // The leaf can be deleted while they're being made ready.
        if (!store.leaves.has(leafId)) return;
        const ids = step(() => store.addPhotos(leafId, after, images));
        if (select && ids.length === 1) selectOnCanvas(ids[0]);
        setReveal({ ids, go: false });
      },
    [store, leafId, step, selectOnCanvas]
  );
  // Added with no field to type in: after the block selected in the notes,
  // or on the canvas, whose photos go at the end of the notes.
  usePhotoSpot(
    useCallback(
      () =>
        selection?.in === 'notes'
          ? photosAfter(selection.id)
          : photosAfter(undefined, true),
      [selection, photosAfter]
    )
  );

  // SPIKE: what a `/crocs` line asks pictures of, and where one goes.
  const [asking, setAsking] = useState<{
    words: string;
    place: PlacePhotos;
  } | null>(null);
  const findPictures = useCallback((words: string, place: PlacePhotos) => {
    if (Platform.OS !== 'web') Keyboard.dismiss();
    setAsking({ words, place });
  }, []);

  const addLinks = useCallback(
    (id: string | null, caret: number, links: string[]) =>
      step(() => store.addLinks(leafId, id, caret, links)),
    [store, leafId, step]
  );

  // The note whose card was last double-clicked; `at` makes a repeat count.
  const [spotlight, setSpotlight] = useState<Spotlight | null>(goTo);
  const [taken, setTaken] = useState(goTo);
  if (goTo && goTo !== taken) {
    setTaken(goTo);
    setSpotlight(goTo);
  }
  useEffect(() => {
    if (goTo) onArrived();
  }, [goTo, onArrived]);
  const spotlightNote = useCallback(
    (id: string) => setSpotlight({ id, at: Date.now() }),
    []
  );
  const readOn = useCallback(
    (id: string) => {
      onView('notes');
      spotlightNote(id);
    },
    [onView, spotlightNote]
  );
  const openSection = useCallback(
    (id: string) => {
      onView('notes');
      setSpotlight({ id, at: Date.now(), section: true });
    },
    [onView]
  );
  const showInNotes = useCallback(
    (id: string) => {
      undoManager.stopCapturing();
      store.showInNotes(leafId, id);
      undoManager.stopCapturing();
      spotlightNote(id);
    },
    [store, leafId, undoManager, spotlightNote]
  );

  // The photo shown over the whole screen, where only one half shows.
  const [viewing, setViewing] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);
  const openPhoto = (id: string) => {
    if (showCanvas) return showOnCanvas(id);
    Keyboard.dismiss();
    setViewing(id);
  };

  // The one that brought you from there to the canvas.
  const [cameFrom, setCameFrom] = useState<string | null>(null);
  const showOnCanvas = (id: string) => {
    setReveal({ ids: [id], go: true });
    if (showCanvas) return;
    setCameFrom(id);
    onView('canvas');
  };
  const goBack = () => {
    if (cameFrom) spotlightNote(cameFrom);
    setCameFrom(null);
    setReveal(null);
    onView('notes');
  };

  return (
    <>
      {/* Behind the canvas the notes stay as they are: coming back to them
          is at once, and where you were. */}
      <View
        nativeID={NOTES_ID}
        style={[styles.notepad, !showNotes && styles.behind]}
      >
        <Notepad
          leafId={leafId}
          hidden={!showNotes}
          store={store}
          selectedId={selectedId}
          keysHere={selection?.in === 'notes'}
          selectedSection={all?.half === 'notes' ? all.ids : null}
          onSelect={selectInNotes}
          onEnter={enterNote}
          onArchive={archiveCard}
          onStep={stepInNotes}
          onUndo={takeBack}
          undo={leaf}
          photosAfter={photosAfter}
          onFindPictures={findPictures}
          onAddLinks={addLinks}
          onCopySection={copySection}
          onCopyPhoto={copyPhoto}
          onArchiveSection={archiveSection}
          onShowPhoto={openPhoto}
          photosOnCanvas={showCanvas}
          spotlight={spotlight}
        />
      </View>
      {showNotes && showCanvas && (
        <View style={[styles.divider, { backgroundColor: theme.border }]} />
      )}
      {showCanvas && (
        <View style={styles.canvas}>
          <CanvasView
            canvasId={leafId}
            store={store}
            undoManager={undoManager}
            selectedId={selectedId}
            allSelected={all?.half === 'canvas'}
            onSelect={selectOnCanvas}
            onArchive={archiveCard}
            photosAfter={photosAfter}
            reveal={reveal}
            onRevealed={revealed}
            onShowInNotes={showInNotes}
            autoFit={autoFit}
            onSpotlight={spotlightNote}
            onReadOn={readOn}
            onOpenSection={openSection}
            tidying={tidying}
            onTidy={({ everything }, room) => {
              step(() => store.tidy(leafId, everything, room));
              onTidied();
            }}
          />
          {cameFrom && !showNotes && <BackToNotes onPress={goBack} />}
        </View>
      )}
      {viewing && !showCanvas && (
        <PhotoViewer
          leafId={leafId}
          store={store}
          id={viewing}
          onCanvas={(id) => {
            closeViewer();
            showOnCanvas(id);
          }}
          onCopy={copyPhoto}
          onShare={canShare ? shareOrSay : undefined}
          onSave={savePhoto}
          onArchive={archiveCard}
          onClose={closeViewer}
        />
      )}
      {asking && (
        <SearchOver onClose={() => setAsking(null)}>
          {(room) => (
            <PicturePicker
              room={room}
              words={asking.words}
              onPick={(picture) => {
                asking.place([picture]);
                setAsking(null);
              }}
            />
          )}
        </SearchOver>
      )}
      {menu && (
        <PhotoMenu
          x={menu.x}
          y={menu.y}
          actions={menu.actions}
          onClose={closeMenu}
        />
      )}
    </>
  );
}

const shareOrSay = (item: ImageItem) =>
  void sharePhoto(item).catch((error) =>
    console.warn('mitsume: could not share', error)
  );

function BackToNotes({ onPress }: { onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.back,
        { top: Spacing.three + insets.top, borderColor: theme.border },
      ]}
    >
      <Tap onPress={onPress} hitSlop={Spacing.two} style={styles.backLabel}>
        <ThemedText type="small">← Back to notes</ThemedText>
      </Tap>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  notepad: {
    flex: 4,
  },
  // Laid out as ever, so that it keeps its place, but not seen or pressed.
  behind: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0,
    pointerEvents: 'none',
    ...Platform.select({ web: { visibility: 'hidden' }, default: {} }),
  },
  // More than a hairline: it parts the two halves of the app.
  divider: {
    width: DIVIDER,
  },
  canvas: {
    flex: 6,
  },
  back: {
    position: 'absolute',
    left: Spacing.three,
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  backLabel: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
