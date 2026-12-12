import * as Y from 'yjs';

/** One of the two files the doc is saved in. */
export type Slot = {
  /** Null when there is nothing saved. */
  read: () => Uint8Array | null;
  write: (bytes: Uint8Array) => void;
};

/** Each file starts with the number of its save (uint32), then the doc. */
const HEADER = 4;

type Saved = { save: number; update: Uint8Array };

/** A slot's contents, or null when it is empty, cut short or unreadable. */
function open(slot: Slot): Saved | null {
  try {
    const bytes = slot.read();
    if (!bytes || bytes.length <= HEADER) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, HEADER);
    const update = bytes.slice(HEADER);
    // Tried on a throwaway doc first, so a damaged file can't half-apply.
    const scratch = new Y.Doc();
    Y.applyUpdate(scratch, update);
    scratch.destroy();
    return { save: view.getUint32(0), update };
  } catch {
    return null;
  }
}

/**
 * Loads a doc saved by the returned function, which saves it again. Saves
 * take turns between two files, always replacing the older one: if the app
 * is killed mid-write, the save before it is still whole. Loading merges
 * both, which is safe because the newer one contains the older.
 */
export function loadDoc(doc: Y.Doc, slots: [Slot, Slot]): () => void {
  const saved = slots.map(open);
  for (const entry of saved) if (entry) Y.applyUpdate(doc, entry.update);

  const numbers = saved.map((entry) => entry?.save ?? 0);
  let save = Math.max(...numbers);
  let next = numbers[0] <= numbers[1] ? 0 : 1;
  return () => {
    const update = Y.encodeStateAsUpdate(doc);
    const bytes = new Uint8Array(HEADER + update.length);
    new DataView(bytes.buffer).setUint32(0, save + 1);
    bytes.set(update, HEADER);
    slots[next].write(bytes);
    // Only now: a write that threw is tried again in the same slot.
    save += 1;
    next = 1 - next;
  };
}
