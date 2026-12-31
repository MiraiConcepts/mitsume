import type { RefObject } from 'react';

/** Native twin of use-undo-last.web.ts: no hardware keyboard in V1. */
export function useUndoLast(
  _last: RefObject<{ undo: () => void } | null>,
  _older: () => boolean,
  _newer: () => boolean,
  _writes: RefObject<number>
): void {}

export function wroteNote(): void {}
