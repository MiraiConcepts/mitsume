import type { RefObject } from 'react';

/** Native twin of use-undo-last.web.ts: no hardware keyboard in V1. */
export function useUndoLast(
  _last: RefObject<{ undo: () => void } | null>
): void {}

export function wroteNote(): void {}
