import { useEffect, useSyncExternalStore } from 'react';

/** By its name in Phosphor: the SVG body, and words it can be found by. */
export type MoreIcons = Record<string, [body: string, words: string]>;

/**
 * Icons for leaves beyond the ones the picker shows (constants/icon-paths):
 * found only by searching. Most leaves have none of them, so on the web they
 * are a file of their own, loaded when first needed.
 */
let icons: MoreIcons | null = null;
let failed = false;
let loading = false;
const listeners = new Set<() => void>();

function load(): void {
  if (icons || loading) return;
  loading = true;
  import('../../assets/more-icons.json')
    .then((loaded) => {
      icons = loaded.default as unknown as MoreIcons;
      failed = false;
    })
    .catch(() => {
      // Offline, before it was ever here: asked for again by the next to need it.
      failed = true;
    })
    .finally(() => {
      loading = false;
      listeners.forEach((listener) => listener());
    });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const now = () => icons ?? (failed ? 'failed' : 'loading');

/** Them, once something `wanted` them. */
export function useMoreIcons(
  wanted: boolean
): MoreIcons | 'loading' | 'failed' {
  const state = useSyncExternalStore(subscribe, now, () => 'loading' as const);
  useEffect(() => {
    if (wanted) load();
  }, [wanted]);
  return state;
}
