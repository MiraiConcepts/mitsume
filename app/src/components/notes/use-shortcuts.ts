import type { EditorHub } from './editor-hub';
import type { PhotoAction } from './photo-actions';

/** Keyboard shortcuts are web-only; native types them out instead. */
export function useShortcuts(_hub: EditorHub, _onAdd: () => void): void {}

/** Whether taking a photo, picking one and attaching a file are different. */
export const HAS_CAMERA = true;

/** What the legend shows: here, what to type. */
export const SHORTCUT_LABELS: {
  box: string;
  break: string;
  search?: string;
  add?: string;
} = { box: '[] space', break: '---' };

/** The search has no key here. */
export function useSearchKey(_onSearch: () => void): void {}

/** None: what you can do to a photo is there as buttons. */
export const ACTION_KEYS: Partial<Record<PhotoAction['keys'], string>> = {};
