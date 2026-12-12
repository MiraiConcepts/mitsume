import type { EditorHub } from './editor-hub';

/** Keyboard shortcuts are web-only; native types them out instead. */
export function useShortcuts(_hub: EditorHub): void {}

/** What the legend shows: here, what to type. */
export const SHORTCUT_LABELS = { box: '[] space', break: '---' };
