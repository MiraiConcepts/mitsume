import type { EditorHub } from './editor-hub';
import type { PhotoAction } from './photo-actions';

/** Keyboard shortcuts are web-only; native types them out instead. */
export function useShortcuts(_hub: EditorHub): void {}

/** What the legend shows: here, what to type. */
export const SHORTCUT_LABELS = { box: '[] space', break: '---' };

/** None: what you can do to a photo is there as buttons. */
export const ACTION_KEYS: Partial<Record<PhotoAction['keys'], string>> = {};
