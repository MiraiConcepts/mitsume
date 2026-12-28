// Key predates leaves; kept so the last-open leaf survives the rename.
const KEY = 'mitsume-notes:active-canvas';

export function loadActiveLeaf(): string | null {
  try {
    // Also runs during the static export, where there is none.
    return typeof localStorage === 'undefined'
      ? null
      : localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveActiveLeaf(leafId: string): void {
  try {
    localStorage.setItem(KEY, leafId);
  } catch {
    // best-effort
  }
}
