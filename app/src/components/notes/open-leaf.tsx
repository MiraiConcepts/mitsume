import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import {
  deleteCardsWithBlobs,
  deleteItemWithBlobs,
  deleteNotesWithBlobs,
  restoreBlobs,
} from '@/notes/delete-item';
import { copyImage } from '@/notes/copy-image';
import { isFileItem, isTextItem } from '@/notes/types';
import { copyText } from '@/utils/copy-text';
import { showToast } from '@/utils/toast';

import { CanvasView } from './canvas-view';
import { Notepad } from './notepad';
import { PhotoViewer } from './photo-viewer';
import { useCopyCard } from './use-copy-card';
import { NOTES_ID, useSelectAll } from './use-select-all';
import { usePhotoSpot } from './use-photo-spot';
import { useUndoLast } from './use-undo-last';

import type { Reveal, Tidying } from './canvas-view';
import type { Spotlight } from './notepad';
import type { PlacePhotos } from './use-paste';
import type { Half } from './use-select-all';
import type { Toast } from '@/utils/toast';

import type { NotesStore } from '@/notes/store';
import type { ImageItem, IngestedImage } from '@/notes/types';
import type * as Y from 'yjs';

/**
 * The selected card, shared by both halves, and the half it was selected in:
 * that one's keys apply (the arrows walk the notes, say).
 */
type Selection = {
  id: string;
  in: 'notes' | 'canvas';
};

/**
 * An open leaf: its notes, its canvas or both, and what the two share — the
 * selection, adding photos, deleting a card, and undoing those. Mount with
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

  // Undo/redo of canvas steps, deletes from either half included.
  const [undoManager] = useState<Y.UndoManager>(() =>
    store.createUndoManager(leafId)
  );
  useEffect(() => () => undoManager.destroy(), [undoManager]);

  useEffect(() => {
    const restore = () => void restoreBlobs(store);
    undoManager.on('stack-item-popped', restore);
    return () => undoManager.off('stack-item-popped', restore);
  }, [undoManager, store]);

  // Undo takes back the latest step, so a step can offer it only until there
  // is another, or until the leaf closes.
  const last = useRef<{ dismiss: () => void; undo: () => void } | null>(null);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    const outdated = () => {
      last.current?.dismiss();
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
  useUndoLast(last);

  /** Does one undoable step and says so, with Undo at hand. */
  const step = useCallback(
    <T,>(toast: Omit<Toast, 'action'>, run: () => T): T => {
      undoManager.stopCapturing();
      const result = run();
      undoManager.stopCapturing();
      // Photos can be ready only after you've gone to another leaf.
      if (closed.current) {
        showToast(toast);
        return result;
      }
      const undo = () => void undoManager.undo();
      last.current = {
        undo,
        dismiss: showToast({
          ...toast,
          action: { label: 'Undo', onPress: undo },
        }),
      };
      return result;
    },
    [undoManager]
  );

  const deleteCard = useCallback(
    (id: string) => {
      const item = store.getItem(leafId, id);
      if (!item) return;
      const what = isTextItem(item)
        ? 'Card'
        : isFileItem(item)
          ? 'File'
          : 'Photo';
      step(
        { icon: 'trash', message: `${what} deleted` },
        () => void deleteItemWithBlobs(store, leafId, id)
      );
      setSelection(null);
    },
    [store, leafId, step]
  );

  const photosIn = (ids: string[]) =>
    ids
      .map((id) => store.getItem(leafId, id))
      .filter((item) => item !== undefined)
      .filter((item) => !isTextItem(item));
  const deleteSection = (ids: string[]) => {
    step(
      { icon: 'trash', message: 'Section deleted' },
      () => void deleteNotesWithBlobs(store, leafId, ids)
    );
    setSelection(null);
  };
  // The text of these notes, or the photo if that is all there is: the
  // clipboard takes no more than one.
  const copySection = (ids: string[]) => {
    const text = store.notesText(leafId, ids);
    const photos = photosIn(ids).filter((item) => !isFileItem(item));
    if (!text && photos.length !== 1) {
      const message = photos.length
        ? 'Photos copy one at a time: click one, then copy'
        : 'Nothing to copy';
      return void showToast({ icon: 'alert', message });
    }
    const message = !text
      ? 'Image copied'
      : photos.length
        ? 'Text copied, without the photos'
        : 'Text copied';
    (text ? copyText(text) : copyImage(photos[0])).then(
      () => showToast({ icon: 'check', message }),
      () => showToast({ icon: 'alert', message: 'Couldn’t copy it' })
    );
  };
  const copyPhoto = (photo: ImageItem) =>
    void copyImage(photo).then(
      () => showToast({ icon: 'check', message: 'Image copied' }),
      () => showToast({ icon: 'alert', message: 'Couldn’t copy it' })
    );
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
      if (all?.half === 'notes') deleteSection(all.ids);
      else
        step(
          { icon: 'trash', message: 'All cards deleted' },
          () => void deleteCardsWithBlobs(store, leafId)
        );
      setAll(null);
    },
    onCopy: () => copySection(all?.ids ?? []),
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
        const ids = step(
          {
            icon: 'check',
            message: added(images),
          },
          () => store.addPhotos(leafId, after, images)
        );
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

  const addLink = useCallback(
    (id: string | null, caret: number, link: string) =>
      step({ icon: 'check', message: 'Link added' }, () =>
        store.addLink(leafId, id, caret, link)
      ),
    [store, leafId, step]
  );

  useCopyCard(
    useCallback(
      () => (selectedId && store.getItem(leafId, selectedId)) || null,
      [store, leafId, selectedId]
    )
  );

  // The note whose card was last double-clicked; `at` makes a repeat count.
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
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
      if (!showNotes)
        showToast({ icon: 'check', message: 'Back in your notes' });
    },
    [store, leafId, undoManager, showNotes, spotlightNote]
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
      {showNotes && (
        <View nativeID={NOTES_ID} style={styles.notepad}>
          <Notepad
            leafId={leafId}
            store={store}
            selectedId={selectedId}
            keysHere={selection?.in === 'notes'}
            selectedSection={all?.half === 'notes' ? all.ids : null}
            onSelect={selectInNotes}
            onEnter={enterNote}
            onDelete={deleteCard}
            photosAfter={photosAfter}
            onAddLink={addLink}
            onCopySection={copySection}
            onDeleteSection={deleteSection}
            onShowPhoto={openPhoto}
            photosOnCanvas={showCanvas}
            spotlight={spotlight}
          />
        </View>
      )}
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
            onDelete={deleteCard}
            photosAfter={photosAfter}
            reveal={reveal}
            onRevealed={revealed}
            onShowInNotes={showInNotes}
            autoFit={autoFit}
            onSpotlight={spotlightNote}
            onReadOn={readOn}
            onOpenSection={openSection}
            tidying={tidying}
            onTidy={({ everything }) => {
              const message = everything ? 'Everything tidied' : 'Tidied';
              step({ icon: 'check', message }, () =>
                store.tidy(leafId, everything)
              );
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
          onDelete={deleteCard}
          onClose={closeViewer}
        />
      )}
    </>
  );
}

/** Says what was added: photos, files or some of each. */
function added(images: readonly IngestedImage[]): string {
  const files = images.filter(({ name }) => name !== undefined).length;
  const what = files === 0 ? 'photo' : files === images.length ? 'file' : null;
  if (!what) return `${images.length} things added`;
  return images.length === 1
    ? `${what === 'photo' ? 'Photo' : 'File'} added`
    : `${images.length} ${what}s added`;
}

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
  divider: {
    width: StyleSheet.hairlineWidth,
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
