/** What happened, in a few words, and something to do about it if there is. */
export type Toast = {
  icon: 'check' | 'alert' | 'archive';
  message: string;
  action?: { label: 'Undo' | 'Save'; onPress: () => void };
};

/** Each one shown is a new object, so the same message twice shows twice. */
type Shown = Toast & { id: number };

let shown: Shown | null = null;
let count = 0;
const listeners = new Set<() => void>();

const set = (next: Shown | null) => {
  shown = next;
  listeners.forEach((listener) => listener());
};

/**
 * Shows a toast over the app (see ToastHost), in place of any already there.
 * Call it from anywhere, for a result you can't otherwise see. Returns a
 * function that takes this toast away early, and only this one.
 */
export function showToast(toast: Toast): () => void {
  const id = (count += 1);
  set({ ...toast, id });
  return () => {
    if (shown?.id === id) set(null);
  };
}

export const dismissToast = () => set(null);

export const currentToast = (): Shown | null => shown;

export function subscribeToToast(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
