import { File, Paths } from 'expo-file-system';

/** The leaf last open on this device, to open on next time. Not synced. */

const file = () => new File(Paths.document, 'active-leaf.txt');

export function loadActiveLeaf(): string | null {
  try {
    return file().exists ? file().textSync() : null;
  } catch {
    return null;
  }
}

export function saveActiveLeaf(leafId: string): void {
  try {
    file().write(leafId);
  } catch {
    // best-effort
  }
}
