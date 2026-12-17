import { useEffect, useRef } from 'react';

import { NOTES_ID } from './use-select-all.web';

import type { PhotoMenuAt } from './use-photo-menu';

export type { PhotoMenuAt };

/** Marks a card or photo as the one with this id, for usePhotoMenu. */
export const cardMark = (id: string): object => ({ dataSet: { card: id } });

/**
 * A right-click on something marked with `cardMark`. `open` says whether
 * there is a menu for it; if not, the browser's own shows.
 */
export function usePhotoMenu(open: (at: PhotoMenuAt) => boolean): void {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const marked =
        e.target instanceof Element &&
        e.target.closest<HTMLElement>('[data-card]');
      const id = marked && marked.dataset.card;
      if (!id) return;
      const half = marked.closest(`#${NOTES_ID}`) ? 'notes' : 'canvas';
      if (latest.current({ id, half, x: e.clientX, y: e.clientY }))
        e.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);
}
