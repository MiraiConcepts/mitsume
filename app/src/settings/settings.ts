import { useSyncExternalStore } from 'react';

import { DEFAULTS, readSettings } from './read-settings';
import { loadSaved, saveText } from './settings-storage';

import type { Settings } from './read-settings';

let current = readSettings(loadSaved());
const listeners = new Set<() => void>();

export function setSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  try {
    saveText(JSON.stringify(current));
  } catch (error) {
    // It still holds until the app is closed.
    console.warn('mitsume: settings not saved', error);
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useSettings = (): Settings =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULTS
  );
