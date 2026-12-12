import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { requestDurableStorage } from '@/notes/blob-cache';
import { deleteLeafWithBlobs } from '@/notes/delete-item';
import { openNotes } from '@/notes/doc';
import { startUploader } from '@/notes/uploader';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import {
  forgetCamera,
  loadActiveLeaf,
  loadLeafView,
  saveActiveLeaf,
  saveLeafView,
} from '@/notes/viewport-memory';

import { CanvasView } from './canvas-view';
import { DeleteLeafDialog } from './delete-leaf-dialog';
import { EditorHubContext, createEditorHub } from './editor-hub';
import { IconPicker } from './icon-picker';
import { LeafBar } from './leaf-bar';
import { Notepad } from './notepad';
import { ShortcutBar } from './shortcut-bar';

import type { Spotlight } from './notepad';

import type { LeafIconName } from '@/constants/icon-paths';
import type { NotesHandle } from '@/notes/doc';
import type { LeafView } from '@/notes/viewport-memory';

/**
 * Below this width a leaf shows one half at a time — its notes or its canvas.
 * Tap the open leaf in the rail to flip; each leaf remembers its own.
 */
const SPLIT_MIN_WIDTH = 768;

/**
 * The whole app: opens the doc (local cache + sync), seeds the first leaf,
 * then renders the rail and the open leaf — its notepad on the left, its
 * canvas on the right. Rendering is gated on the local cache load so the
 * first paint never flashes an empty leaf.
 */
export function NotesScreen() {
  const [handle, setHandle] = useState<NotesHandle | null>(null);
  useEffect(() => {
    let live = true;
    const h = openNotes();
    const syncedOrTimeout = Promise.race([
      h.synced,
      // Offline fallback: don't block first paint forever on an unreachable
      // server — after the grace period, seed locally and merge later.
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    void Promise.all([h.ready, syncedOrTimeout]).then(() => {
      if (!live) return;
      // Only AFTER the server had its chance to deliver existing leaves. If
      // it delivers them later after all, the spare blank one goes again.
      const seeded = h.store.ensureDefaultLeaf();
      if (seeded) void h.synced.then(() => h.store.dropBlankSeed(seeded));
      h.store.migrateNotepads();
      requestDurableStorage();
      startUploader();
      setHandle(h);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!handle) {
    return (
      <ThemedView style={styles.loading}>
        <ThemedText type="small" themeColor="textSecondary">
          Loading notes…
        </ThemedText>
      </ThemedView>
    );
  }
  return <NotesReady handle={handle} />;
}

function NotesReady({ handle }: { handle: NotesHandle }) {
  const { store } = handle;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Everything above the shortcut bar is clear of the bottom edge already.
  const aboveBar = useMemo(() => ({ ...insets, bottom: 0 }), [insets]);
  const [hub] = useState(createEditorHub);
  const { width } = useWindowDimensions();
  const narrow = width < SPLIT_MIN_WIDTH;
  // Snapshot subscribes this component to leaf changes (from this device or
  // a remote peer); the store keeps the single sorting rule.
  const snapshot = useYSnapshot<unknown>(store.leaves);
  const leaves = useMemo(
    () => store.listLeaves(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot IS the store's change signal
    [store, snapshot]
  );

  // Two devices each deleting a different one of the last two leaves can
  // merge into none; seed a fresh first leaf rather than show nothing.
  useEffect(() => {
    if (leaves.length === 0) store.ensureDefaultLeaf();
  }, [leaves.length, store]);

  const [chosenId, setChosenId] = useState(() => loadActiveLeaf());
  // The chosen leaf can vanish under us (deleted here or on another device);
  // fall back to the first one rather than render a leaf that's gone.
  const activeId =
    leaves.find((leaf) => leaf.id === chosenId)?.id ?? leaves[0]?.id;
  const [pickerOpen, setPickerOpen] = useState(false);
  // The note whose card was last double-clicked; `at` makes a repeat count.
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const spotlightNote = useCallback(
    (id: string) => setSpotlight({ id, at: Date.now() }),
    []
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Loaded lazily per leaf; the state only exists to re-render on a flip.
  const [views, setViews] = useState<Record<string, LeafView>>({});
  const viewOf = useCallback(
    (id: string) => views[id] ?? loadLeafView(id),
    [views]
  );

  const selectLeaf = useCallback((id: string) => {
    setChosenId(id);
    saveActiveLeaf(id);
  }, []);
  const showView = useCallback(
    (view: LeafView) => {
      if (!activeId) return;
      saveLeafView(activeId, view);
      setViews((prev) => ({ ...prev, [activeId]: view }));
    },
    [activeId]
  );
  const tapLeaf = useCallback(
    (id: string) => {
      if (!narrow || id !== activeId) return selectLeaf(id);
      showView(viewOf(id) === 'notes' ? 'canvas' : 'notes');
    },
    [narrow, activeId, selectLeaf, showView, viewOf]
  );
  const addLeaf = (icon: LeafIconName) => {
    setPickerOpen(false);
    selectLeaf(store.createLeaf(icon));
  };
  // The last leaf can't be deleted, so there is nothing to ask about.
  const askDelete = useCallback(
    (id: string) => {
      if (store.leaves.size > 1) setDeletingId(id);
    },
    [store]
  );
  const confirmDelete = () => {
    if (!deletingId) return;
    setDeletingId(null);
    // Open a neighbour first, so the leaf's views unmount before it goes.
    if (deletingId === activeId) {
      const index = leaves.findIndex((leaf) => leaf.id === deletingId);
      selectLeaf((leaves[index + 1] ?? leaves[index - 1]).id);
    }
    forgetCamera(deletingId);
    void deleteLeafWithBlobs(store, deletingId);
  };
  const moveLeaf = useCallback(
    (id: string, toIndex: number) => store.moveLeaf(id, toIndex),
    [store]
  );

  if (!activeId) return null;
  const view = viewOf(activeId);
  const showNotes = !narrow || view === 'notes';
  const showCanvas = !narrow || view === 'canvas';
  return (
    <ThemedView style={styles.root}>
      {/* Edge to edge, Android no longer resizes the window for the keyboard:
          lift everything above it so the line you type, and the bar, stay
          seen. */}
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'android' ? 'padding' : undefined}
      >
        <EditorHubContext value={hub}>
          <SafeAreaInsetsContext value={aboveBar}>
            <View style={styles.leaf}>
              <LeafBar
                leaves={leaves}
                activeId={activeId}
                viewOf={narrow ? viewOf : undefined}
                onView={showView}
                onSelect={tapLeaf}
                onAdd={() => setPickerOpen(true)}
                onDelete={askDelete}
                onMove={moveLeaf}
              />
              {showNotes && (
                <View style={styles.notepad}>
                  <Notepad
                    key={activeId}
                    leafId={activeId}
                    store={store}
                    spotlight={spotlight}
                  />
                </View>
              )}
              {showNotes && showCanvas && (
                <View
                  style={[
                    styles.divider,
                    { backgroundColor: theme.backgroundSelected },
                  ]}
                />
              )}
              {showCanvas && (
                <View style={styles.canvas}>
                  <CanvasView
                    key={activeId}
                    canvasId={activeId}
                    store={store}
                    autoFit={!narrow}
                    onSpotlight={spotlightNote}
                  />
                </View>
              )}
            </View>
          </SafeAreaInsetsContext>
        </EditorHubContext>
        <ShortcutBar hub={hub} />
      </KeyboardAvoidingView>
      <IconPicker
        visible={pickerOpen}
        onPick={addLeaf}
        onClose={() => setPickerOpen(false)}
      />
      <DeleteLeafDialog
        visible={deletingId !== null}
        onConfirm={confirmDelete}
        onClose={() => setDeletingId(null)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  leaf: {
    flex: 1,
    flexDirection: 'row',
  },
  notepad: {
    flex: 4,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
  },
  canvas: {
    flex: 6,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
});
