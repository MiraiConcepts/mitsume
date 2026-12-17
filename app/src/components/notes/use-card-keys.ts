import type { CanvasItem, ImageItem } from '@/notes/types';

export type CardKeys = {
  onCopy: (item: CanvasItem) => void;
  onSave: (item: ImageItem) => void;
};

/** Native twin of use-card-keys.web.ts: no hardware keyboard in V1. */
export function useCardKeys(
  _selected: () => CanvasItem | null,
  _keys: CardKeys
): void {}
