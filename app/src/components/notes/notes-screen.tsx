import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';

import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ToastHost } from '@/components/toast-host';
import { Spacing } from '@/constants/theme';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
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

import { attachPending } from './attach';
import { DeleteLeafDialog } from './delete-leaf-dialog';
import { EditorHubContext, createEditorHub } from './editor-hub';
import { IconPicker } from './icon-picker';
import { LeafBar, RAIL } from './leaf-bar';
import { OpenLeaf } from './open-leaf';
import { ShortcutBar } from './shortcut-bar';

import type { LeafIconName } from '@/constants/icon-paths';
import type { NotesHandle } from '@/notes/doc';
import type { LeafView } from '@/notes/viewport-memory';

/**
 * Below this width a leaf shows one half at a time — its notes or its canvas.
 * The switch in the bottom bar flips it, as does tapping the open leaf in the
 * rail; each leaf remembers its own.
 */
const SPLIT_MIN_WIDTH = 768;
/** Toasts sit just above the canvas's zoom control. */
const TOAST_BOTTOM = 60;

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
  const insets = useSafeAreaInsets();
  // Everything above the shortcut bar is clear of the bottom edge already.
  const aboveBar = useMemo(() => ({ ...insets, bottom: 0 }), [insets]);
  const [hub] = useState(createEditorHub);
  useEffect(() => void attachPending(hub), [hub]);
  const { width } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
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
  // Beside the +, this far down; null while closed.
  const [pickerAt, setPickerAt] = useState<number | null>(null);
  const closePicker = useCallback(() => setPickerAt(null), []);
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
    closePicker();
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
          seen. Padded by hand: KeyboardAvoidingView could keep its padding
          after the keyboard had gone. */}
      <View
        style={[
          styles.root,
          Platform.OS === 'android' && { paddingBottom: keyboard },
        ]}
      >
        <EditorHubContext value={hub}>
          <SafeAreaInsetsContext value={aboveBar}>
            <View style={styles.leaf}>
              <LeafBar
                leaves={leaves}
                activeId={activeId}
                adding={pickerAt !== null}
                onSelect={tapLeaf}
                onAdd={setPickerAt}
                onDelete={askDelete}
                onMove={moveLeaf}
              />
              <OpenLeaf
                key={activeId}
                leafId={activeId}
                store={store}
                showNotes={showNotes}
                showCanvas={showCanvas}
                autoFit={!narrow}
                onView={showView}
              />
              <ToastHost
                // Over the notes alone it would cover the latest ones, which
                // are at the bottom; the top is the free end.
                {...(showCanvas
                  ? { bottom: TOAST_BOTTOM }
                  : {
                      top: Spacing.three + insets.top,
                      left: RAIL,
                    })}
                right={Spacing.three + insets.right}
              />
              {pickerAt !== null && (
                <IconPicker
                  at={pickerAt}
                  onPick={addLeaf}
                  onClose={closePicker}
                />
              )}
            </View>
          </SafeAreaInsetsContext>
        </EditorHubContext>
        <ShortcutBar
          hub={hub}
          keyboard={keyboard > 0}
          switcher={narrow ? { view, onView: showView } : undefined}
        />
      </View>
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
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
});
