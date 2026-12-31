import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';

import { fieldOf } from '@/editor/field';
import { linkAt } from '@/notes/links';
import { letterOf, modalOpen } from '@/utils/keys';

import type { EditorHub } from './editor-hub';
import type { PhotoAction } from './photo-actions';

const isMac =
  typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);

/** No mouse, so most likely no ⌘ or Ctrl key either (a phone's browser). */
const isTouch =
  typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches;

/** On a computer all of the ways to add open the same window for files. */
export const HAS_CAMERA = isTouch;

/** What the legend shows: the keys, or on a phone what to type. */
export const SHORTCUT_LABELS: {
  box: string;
  break: string;
  search?: string;
  add?: string;
} = isTouch
  ? { box: '[] space', break: '---' }
  : isMac
    ? { box: '⌘ K', break: '⌘ Enter', search: '⌘ F', add: '⌘ O' }
    : { box: 'Ctrl K', break: 'Ctrl Enter', search: 'Ctrl F', add: 'Ctrl O' };

/**
 * mod+F opens the app's search, wherever the caret is, in place of the
 * browser's: that one looks through the open leaf only, and not all of that.
 * `onSearch` must be referentially stable.
 */
export function useSearchKey(onSearch: () => void): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (!mod || e.shiftKey || e.altKey || letterOf(e) !== 'f') return;
      e.preventDefault();
      e.stopPropagation();
      onSearch();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onSearch]);
}

/** The same for what you can do to a photo. */
export const ACTION_KEYS: Partial<Record<PhotoAction['keys'], string>> = isTouch
  ? {}
  : isMac
    ? { copy: '⌘ C', save: '⌘ S' }
    : { copy: 'Ctrl C', save: 'Ctrl S' };

/**
 * mod+K and mod+Enter while typing in a note. Caught on the way down, so the
 * field never sees the key, nor does the browser (mod+K is its search). Ctrl
 * is left alone on a Mac, where ctrl+K deletes to the end of the line.
 * mod+click on a link in a note opens it; a plain click places the caret.
 * mod+O adds photos or files, typing or not, in place of the browser's own
 * opening of a file.
 */
export function useShortcuts(hub: EditorHub, onAdd: () => void): void {
  const add = useRef(onAdd);
  useEffect(() => {
    add.current = onAdd;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (!mod || e.shiftKey || e.altKey) return;
      if (letterOf(e) === 'o') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && !modalOpen()) add.current();
        return;
      }
      if (!hub.typing()) return;
      const run =
        letterOf(e) === 'k'
          ? hub.toggleBox
          : e.key === 'Enter'
            ? hub.insertBreak
            : null;
      if (!run) return;
      e.preventDefault();
      e.stopPropagation();
      // Holding the keys down is still one press.
      if (!e.repeat) run();
    };
    const onClick = (e: MouseEvent) => {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const field = mod && hub.typing() ? fieldOf(e.target) : null;
      if (!field) return;
      // The click has put the caret where it landed.
      const url = linkAt(field.value, field.selectionStart);
      if (url) void Linking.openURL(url);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('click', onClick);
    };
  }, [hub]);
}
