import { useCallback, useEffect, useMemo, useState } from 'react';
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
  saveActiveLeaf,
} from '@/notes/viewport-memory';

import { attachPending } from './attach';
import { EditorHubContext, createEditorHub } from './editor-hub';
import { IconPicker } from './icon-picker';
import { LeafBar, RAIL, STEP } from './leaf-bar';
import { LeafMenu } from './leaf-menu';
import { OpenLeaf } from './open-leaf';
import { RailPopover } from './rail-popover';
import { SettingsScreen } from './settings-screen';
import { ShortcutBar } from './shortcut-bar';

import type { LeafIconName } from '@/constants/icon-paths';
import type { NotesHandle } from '@/notes/doc';
import type { Tidying } from './canvas-view';
import type { LeafView } from './view-switch';

/**
 * Below this width a leaf shows one half at a time — its notes or its canvas.
 * The switch in the bottom bar flips it. A leaf always opens on its notes.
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
  // Going to the canvas sends the keyboard away: make no room for it from then
  // on, or the canvas would open short and jump once it had gone.
  const keyboardNow = useKeyboardHeight();
  const [leaving, setLeaving] = useState(false);
  if (leaving && keyboardNow === 0) setLeaving(false);
  const keyboard = leaving ? 0 : keyboardNow;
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
  const [settings, setSettings] = useState(false);
  const closeSettings = useCallback(() => setSettings(false), []);

  const selectLeaf = useCallback((id: string) => {
    setSettings(false);
    setChosenId(id);
    setFlipped(null);
    saveActiveLeaf(id);
  }, []);
  const showView = useCallback(
    (view: LeafView) => {
      setFlipped(view === 'canvas' ? (activeId ?? null) : null);
      setLeaving(view === 'canvas' && keyboardNow > 0);
      if (view === 'canvas') Keyboard.dismiss();
    },
    [activeId, keyboardNow]
  );
  const addLeaf = (icon: LeafIconName) => {
    closePicker();
    selectLeaf(store.createLeaf(icon));
  };
  const deleteLeaf = (id: string) => {
    closeMenu();
    if (leaves.length === 1) return;
    // Open a neighbour first, so the leaf's views unmount before it goes.
    if (id === activeId) {
      const index = leaves.findIndex((leaf) => leaf.id === id);
      selectLeaf((leaves[index + 1] ?? leaves[index - 1]).id);
    }
    forgetCamera(id);
    void deleteLeafWithBlobs(store, id);
  };
  // Asked for in a leaf's menu, for its canvas to do where you see it.
  const [tidying, setTidying] = useState<Tidying | null>(null);
  const tidied = useCallback(() => setTidying(null), []);
  const tidyLeaf = (id: string, everything: boolean) => {
    closeMenu();
    if (id !== activeId || settings) selectLeaf(id);
    if (narrow) {
      setFlipped(id);
      setLeaving(keyboardNow > 0);
      Keyboard.dismiss();
    }
    setTidying({ leafId: id, everything });
  };
  const moveLeaf = useCallback(
    (id: string, toIndex: number) => store.moveLeaf(id, toIndex),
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
        <EditorHubContext value={hub}>
          <SafeAreaInsetsContext value={settings ? insets : aboveBar}>
            <View style={styles.leaf}>
              <LeafBar
                leaves={leaves}
                activeId={settings ? null : activeId}
                adding={pickerAt !== null}
                onSelect={selectLeaf}
                onAdd={setPickerAt}
                menuId={menu?.id ?? null}
                onMenu={openMenu}
                onMove={moveLeaf}
                settings={settings}
                onSettings={() => setSettings(!settings)}
              />
              {settings ? (
                <SettingsScreen handle={handle} onClose={closeSettings} />
              ) : (
                <OpenLeaf
                  key={activeId}
                  leafId={activeId}
                  store={store}
                  showNotes={showNotes}
                  showCanvas={showCanvas}
                  autoFit={!narrow}
                  onView={showView}
                  tidying={tidying?.leafId === activeId ? tidying : null}
                  onTidied={tidied}
                />
              )}
              <ToastHost
                // Over the notes alone it would cover the latest ones, which
                // are at the bottom; the top is the free end.
                {...(showCanvas && !settings
                  ? { bottom: TOAST_BOTTOM }
                  : {
                      top: Spacing.three + insets.top,
                      left: RAIL,
                    })}
                right={Spacing.three + insets.right}
              />
              {pickerAt !== null && (
                <RailPopover at={pickerAt} onClose={closePicker}>
                  {(room) => <IconPicker room={room} onPick={addLeaf} />}
                </RailPopover>
              )}
              {menu && menuIndex >= 0 && (
                <RailPopover at={menu.at} onClose={closeMenu}>
                  {(room) => (
                    <LeafMenu
                      leaf={leaves[menuIndex]}
                      index={menuIndex}
                      count={leaves.length}
                      room={room}
                      contents={() => store.countCards(menu.id)}
                      onIcon={(icon) => {
                        closeMenu();
                        store.setLeafIcon(menu.id, icon);
                      }}
                      onMove={(to) => {
                        store.moveLeaf(menu.id, to);
                        // Stays open, beside it, to move it on.
                        openMenu(menu.id, menu.at + (to - menuIndex) * STEP);
                      }}
                      onTidy={(everything) => tidyLeaf(menu.id, everything)}
                      onDelete={() => deleteLeaf(menu.id)}
                      onClose={closeMenu}
                    />
                  )}
                </RailPopover>
              )}
            </View>
          </SafeAreaInsetsContext>
        </EditorHubContext>
        {!settings && (
          <ShortcutBar
            hub={hub}
            keyboard={keyboard > 0}
            switcher={narrow ? { view, onView: showView } : undefined}
          />
        )}
      </View>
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
