import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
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
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { leaveFocus } from '@/hooks/use-modal-focus';
import { loadActiveLeaf, saveActiveLeaf } from '@/notes/active-leaf';
import { requestDurableStorage } from '@/notes/blob-cache';
import { primeBlobs } from '@/notes/blob-source';
import { deleteLeafWithBlobs } from '@/notes/delete-item';
import { openNotes } from '@/notes/doc';
import { ingestDocument } from '@/notes/ingest';
import { keepBlobs } from '@/notes/keep-blobs';
import { startUploader } from '@/notes/uploader';
import { useOffline } from '@/notes/use-offline';
import { useSharedIn } from '@/notes/use-shared-in';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import { forgetCamera } from '@/notes/viewport-memory';

import { attachPending } from './attach';
import { ArchiveScreen } from './archive-screen';
import { EditorHubContext, createEditorHub } from './editor-hub';
import { IconPicker } from './icon-picker';
import { LeafBar, STEP } from './leaf-bar';
import { LeafMenu } from './leaf-menu';
import { OfflineStrip, STRIP } from './offline-strip';
import { OpenLeaf } from './open-leaf';
import { placeReady } from './place-ready';
import { RailPopover } from './rail-popover';
import { SearchOver } from './search-over';
import { SearchPanel } from './search-panel';
import { SettingsScreen } from './settings-screen';
import { SharedScreen } from './shared-screen';
import { ShortcutBar } from './shortcut-bar';
import { useSearchKey } from './use-shortcuts';

import type { NotesHandle } from '@/notes/doc';
import type { Tidying } from './canvas-view';
import type { Page } from './leaf-bar';
import type { PhotoAction } from './photo-actions';
import type { LeafView } from './view-switch';

/**
 * Below this width a leaf shows one half at a time — its notes or its canvas.
 * The switch in the bottom bar flips it. A leaf always opens on its notes.
 */
const SPLIT_MIN_WIDTH = 768;
/** The most the search's card takes beside the rail. */
const SEARCH_WIDTH = 440;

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
    // Photos stored here show from the first frame. If they can't be read, the
    // notes open all the same.
    const primed = h.ready
      .then(() => primeBlobs(h.store.blobsInUse().shown))
      .catch(() => {});
    // With leaves on this device there is nothing to wait for: what the server
    // has comes in as they are shown.
    const known = primed.then(() =>
      h.store.listLeaves().length > 0 ? undefined : syncedOrTimeout
    );
    void known.then(() => {
      if (!live) return;
      // With none here, only AFTER the server had its chance to deliver them.
      // If it does so later after all, the spare blank one goes again.
      const seeded = h.store.ensureDefaultLeaf();
      if (seeded) void h.synced.then(() => h.store.dropBlankSeed(seeded));
      void syncedOrTimeout.then(() => h.store.migrateNotepads());
      requestDurableStorage();
      startUploader();
      keepBlobs(h);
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
  const { store, provider, synced } = handle;
  const edges = useSafeAreaInsets();
  const offline = useOffline(handle);
  // The strip is clear of the top edge for all that is under it.
  const strip = offline === null ? 0 : STRIP + edges.top;
  const insets = useMemo(
    () => (strip > 0 ? { ...edges, top: 0 } : edges),
    [edges, strip]
  );
  // The rail is clear of the left edge for all that is beside it, and the bar
  // of the bottom one for all that is above it.
  // The strip stands on the black band below, which already takes the room of
  // Android's navigation.
  const besideRail = useMemo(
    () => ({ ...insets, left: 0, bottom: 0 }),
    [insets]
  );
  const aboveBar = useMemo(() => ({ ...besideRail, bottom: 0 }), [besideRail]);
  const [hub] = useState(createEditorHub);
  useEffect(() => void attachPending(hub), [hub]);
  const { width } = useWindowDimensions();
  // Going to the canvas sends the keyboard away: make no room for it from then
  // on, or the canvas would open short and jump once it had gone.
  const keyboardNow = useKeyboardHeight();
  const [leaving, setLeaving] = useState(false);
  if (leaving && keyboardNow === 0) setLeaving(false);
  const keyboard = leaving ? 0 : keyboardNow;
  const narrow = width < SPLIT_MIN_WIDTH;
  // The bottom edge is the system's: a band of its own under everything,
  // which the keyboard covers when it is up (see below).
  const besideKeyboard = useMemo(() => ({ ...insets, bottom: 0 }), [insets]);
  // Snapshot subscribes this component to leaf changes (from this device or
  // a remote peer); the store keeps the single sorting rule.
  const snapshot = useYSnapshot<unknown>(store.leaves);
  const leaves = useMemo(
    () => store.listLeaves(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot IS the store's change signal
    [store, snapshot]
  );

  // What a temporal leaf has had long enough goes to the archive: once the
  // server has said what was written elsewhere, then hourly. Never while it
  // can't be asked: a section that looks old here can have been written in on
  // another device, and those words would be lost.
  useEffect(() => {
    let live = true;
    const clear = () => {
      if (live && (!provider || provider.isSynced)) store.clearOld();
    };
    void synced.then(clear);
    const hourly = setInterval(clear, 3_600_000);
    return () => {
      live = false;
      clearInterval(hourly);
    };
  }, [store, provider, synced]);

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
  // Likewise the menu of a leaf, which can go while it is open.
  const [menu, setMenu] = useState<{ id: string; at: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = useCallback(
    (id: string, at: number) => setMenu({ id, at }),
    []
  );
  const menuIndex = leaves.findIndex((leaf) => leaf.id === menu?.id);

  // Every leaf opens on its notes, so the canvas is only shown for as long as
  // you stay in the one you flipped.
  const [flipped, setFlipped] = useState<string | null>(null);
  const view: LeafView = activeId && flipped === activeId ? 'canvas' : 'notes';

  // In place of the open leaf, and of the bar for writing in it.
  const [page, setPage] = useState<Page | null>(null);
  const closePage = useCallback(() => setPage(null), []);

  // The search, until a line is picked or it is left: on a narrow screen
  // beside the rail's magnifier, on a wide one over the middle, from the bar
  // at the foot or its key. What was looked for is kept for the next time.
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  // In place of a menu that is open, not over it.
  const startSearch = useCallback(() => {
    setMenu(null);
    setPickerAt(null);
    setSearching(true);
  }, []);
  const stopSearch = useCallback(() => setSearching(false), []);
  useSearchKey(startSearch);
  // The note a found line is in, for the leaf to open at.
  const [goTo, setGoTo] = useState<{
    leafId: string;
    id: string;
    at: number;
  } | null>(null);
  const arrived = useCallback(() => setGoTo(null), []);

  const selectLeaf = useCallback((id: string) => {
    setPage(null);
    setSearching(false);
    setChosenId(id);
    setFlipped(null);
    saveActiveLeaf(id);
  }, []);
  const openFound = (leafId: string, id: string) => {
    leaveFocus();
    selectLeaf(leafId);
    setGoTo({ leafId, id, at: Date.now() });
  };
  // Shared to mitsume from another app, and waiting for a leaf to go to.
  const { files: sharedIn, done: sharedDone } = useSharedIn();
  const receiving = sharedIn.length > 0;
  const receive = (id: string) => {
    sharedDone();
    selectLeaf(id);
    const files = sharedIn.map((file) => ({ ...file, lastModified: 0 }));
    void placeReady(
      (images) => {
        if (!store.leaves.has(id)) return;
        store.addPhotos(id, undefined, images);
      },
      files,
      ingestDocument
    );
  };
  const showView = useCallback(
    (view: LeafView) => {
      setFlipped(view === 'canvas' ? (activeId ?? null) : null);
      setLeaving(view === 'canvas' && keyboardNow > 0);
      if (view === 'canvas') Keyboard.dismiss();
    },
    [activeId, keyboardNow]
  );
  // Pressed in the bar with a page open: that closes, and once the leaf is
  // back in its place it is done there.
  const waiting = useRef<(() => void) | null>(null);
  const use = (action: () => void) => {
    if (receiving) return;
    if (!page) return action();
    waiting.current = action;
    setPage(null);
  };
  useEffect(() => {
    const action = waiting.current;
    if (page || !action) return;
    waiting.current = null;
    action();
  }, [page]);
  /** Also from a page in its place. */
  const viewLeaf = (next: LeafView) => {
    if (receiving) return;
    setPage(null);
    showView(next);
  };
  const addLeaf = (icon: string) => {
    closePicker();
    selectLeaf(store.createLeaf(icon));
  };
  const archiveLeaf = (id: string) => {
    closeMenu();
    if (leaves.length === 1) return;
    // Open a neighbour first, so the leaf's views unmount before it goes.
    if (id === activeId) {
      const index = leaves.findIndex((leaf) => leaf.id === id);
      selectLeaf((leaves[index + 1] ?? leaves[index - 1]).id);
    }
    const { notes, photos, files } = store.countCards(id);
    if (notes + photos + files === 0) {
      forgetCamera(id);
      void deleteLeafWithBlobs(store, id);
      return;
    }
    store.archiveLeaf(id);
  };
  // For the photo or file selected in the open leaf.
  const [actions, setActions] = useState<PhotoAction[] | null>(null);
  // Asked for in a leaf's menu, for its canvas to do where you see it.
  const [tidying, setTidying] = useState<Tidying | null>(null);
  const tidied = useCallback(() => setTidying(null), []);
  const tidyLeaf = (id: string, everything: boolean) => {
    closeMenu();
    if (id !== activeId || page) selectLeaf(id);
    if (narrow) {
      setFlipped(id);
      setLeaving(keyboardNow > 0);
      Keyboard.dismiss();
    }
    setTidying({ leafId: id, everything });
  };
  const moveLeaf = useCallback(
    (id: string, toIndex: number, pinned: boolean) =>
      store.moveLeaf(id, toIndex, pinned),
    [store]
  );

  if (!activeId) return null;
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
        {offline !== null && <OfflineStrip waiting={offline} />}
        <EditorHubContext value={hub}>
          <SafeAreaInsetsContext value={besideKeyboard}>
            <View style={styles.leaf}>
              <LeafBar
                leaves={leaves}
                activeId={page || receiving ? null : activeId}
                adding={pickerAt !== null}
                onSelect={receiving ? receive : selectLeaf}
                onAdd={setPickerAt}
                menuId={menu?.id ?? null}
                onMenu={openMenu}
                onMove={moveLeaf}
                page={page}
                onPage={(next) => setPage(next === page ? null : next)}
                searching={searching}
                onSearch={narrow ? startSearch : undefined}
              />
              <View style={styles.beside}>
                <SafeAreaInsetsContext value={aboveBar}>
                  <View style={styles.leaf}>
                    {receiving ? (
                      <SharedScreen
                        count={sharedIn.length}
                        leaves={leaves}
                        onPick={receive}
                        onClose={sharedDone}
                      />
                    ) : page === 'settings' ? (
                      <SettingsScreen handle={handle} onClose={closePage} />
                    ) : page === 'archive' ? (
                      <ArchiveScreen
                        store={store}
                        fallbackId={activeId}
                        onClose={closePage}
                      />
                    ) : (
                      <OpenLeaf
                        key={activeId}
                        goTo={goTo?.leafId === activeId ? goTo : null}
                        onArrived={arrived}
                        leafId={activeId}
                        store={store}
                        showNotes={showNotes}
                        showCanvas={showCanvas}
                        autoFit={!narrow}
                        onView={showView}
                        tidying={tidying?.leafId === activeId ? tidying : null}
                        onTidied={tidied}
                        onActions={setActions}
                      />
                    )}
                  </View>
                </SafeAreaInsetsContext>
                <SafeAreaInsetsContext value={besideRail}>
                  <ShortcutBar
                    hub={hub}
                    keyboard={keyboard > 0}
                    actions={actions}
                    onUse={use}
                    switcher={narrow ? { view, onView: viewLeaf } : undefined}
                    onSearch={narrow || receiving ? undefined : startSearch}
                  />
                </SafeAreaInsetsContext>
              </View>
              {searching && !receiving && narrow && (
                // Level with the magnifier, at the rail's head.
                <RailPopover at={0} dim onClose={stopSearch}>
                  {(room) => (
                    <SearchPanel
                      room={{
                        ...room,
                        width: Math.min(SEARCH_WIDTH, room.width),
                      }}
                      store={store}
                      query={query}
                      onQuery={setQuery}
                      onOpen={openFound}
                    />
                  )}
                </RailPopover>
              )}
              {searching && !receiving && !narrow && (
                <SearchOver onClose={stopSearch}>
                  {(room) => (
                    <SearchPanel
                      room={room}
                      large
                      store={store}
                      query={query}
                      onQuery={setQuery}
                      onOpen={openFound}
                    />
                  )}
                </SearchOver>
              )}
              {pickerAt !== null && (
                <RailPopover at={pickerAt - strip} onClose={closePicker}>
                  {(room) => <IconPicker room={room} onPick={addLeaf} />}
                </RailPopover>
              )}
              {menu && menuIndex >= 0 && (
                <RailPopover at={menu.at - strip} onClose={closeMenu}>
                  {(room) => (
                    <LeafMenu
                      leaf={leaves[menuIndex]}
                      index={menuIndex}
                      first={leaves.findIndex(
                        (leaf) => leaf.pinned === leaves[menuIndex].pinned
                      )}
                      last={leaves.findLastIndex(
                        (leaf) => leaf.pinned === leaves[menuIndex].pinned
                      )}
                      count={leaves.length}
                      room={room}
                      contents={() => store.countCards(menu.id)}
                      sized={() => store.hasSized(menu.id)}
                      onIcon={(icon) => {
                        closeMenu();
                        store.setLeafIcon(menu.id, icon);
                      }}
                      onPin={(pinned) => {
                        closeMenu();
                        store.pinLeaf(menu.id, pinned);
                      }}
                      onTemporal={(temporal) => {
                        closeMenu();
                        store.setLeafTemporal(menu.id, temporal);
                      }}
                      onMove={(to) => {
                        store.moveLeaf(menu.id, to);
                        // Stays open, beside it, to move it on.
                        openMenu(menu.id, menu.at + (to - menuIndex) * STEP);
                      }}
                      onTidy={(everything) => tidyLeaf(menu.id, everything)}
                      onArchive={() => archiveLeaf(menu.id)}
                    />
                  )}
                </RailPopover>
              )}
            </View>
          </SafeAreaInsetsContext>
        </EditorHubContext>
        {/* Where Android's navigation is: black, as part of the phone and
            not of the app. */}
        {keyboard === 0 && insets.bottom > 0 && (
          <View style={[styles.navigation, { height: insets.bottom }]} />
        )}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  navigation: {
    backgroundColor: '#000000',
  },
  root: {
    flex: 1,
  },
  leaf: {
    flex: 1,
    flexDirection: 'row',
  },
  beside: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
});
