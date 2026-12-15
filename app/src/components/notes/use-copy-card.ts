import type { CanvasItem } from '@/notes/types';

/** Native twin of use-copy-card.web.ts: no hardware keyboard in V1. */
export function useCopyCard(_selected: () => CanvasItem | null): void {}
