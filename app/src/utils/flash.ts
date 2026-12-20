import { useSyncExternalStore } from 'react';

/** It was done (copied), or it can't be. */
export type FlashKind = 'done' | 'no';
export type Flashed = { at: number; kind: FlashKind };

/** Long enough for the flash to have faded: then it is forgotten. */
const KEPT_MS = 1000;

const flashed = new Map<string, Flashed>();
const listeners = new Map<string, Set<() => void>>();
let count = 0;

/**
 * Says, on the things themselves, that something was done to them: each is
 * lit for a moment where it is drawn (see Flash). In place of words.
 */
export function flash(ids: readonly string[], kind: FlashKind = 'done'): void {
  const mark = { at: (count += 1), kind };
  for (const id of ids) {
    flashed.set(id, mark);
    listeners.get(id)?.forEach((listener) => listener());
  }
  setTimeout(() => {
    for (const id of ids) {
      if (flashed.get(id) !== mark) continue;
      flashed.delete(id);
      listeners.get(id)?.forEach((listener) => listener());
    }
  }, KEPT_MS);
}

/** The flash this thing is in now, if any: a new object for each one. */
export function useFlash(id: string): Flashed | null {
  return useSyncExternalStore(
    (listener) => {
      const all = listeners.get(id) ?? new Set();
      listeners.set(id, all);
      all.add(listener);
      return () => {
        all.delete(listener);
        if (all.size === 0) listeners.delete(id);
      };
    },
    () => flashed.get(id) ?? null,
    () => null
  );
}
