import * as Y from 'yjs';

import { loadDoc } from './doc-file';

import type { Slot } from './doc-file';

type MemorySlot = Slot & { bytes: Uint8Array | null };
const memorySlot = (): MemorySlot => ({
  bytes: null,
  read() {
    return this.bytes;
  },
  write(bytes) {
    this.bytes = bytes;
  },
});
const slotPair = (): [MemorySlot, MemorySlot] => [memorySlot(), memorySlot()];

const textAfterLoad = (slots: [Slot, Slot]): string => {
  const doc = new Y.Doc();
  loadDoc(doc, slots);
  return doc.getText('note').toString();
};

describe('loadDoc', () => {
  it('starts empty when nothing was saved', () => {
    expect(textAfterLoad(slotPair())).toBe('');
  });

  it('brings back the latest save, deletions included', () => {
    const slots = slotPair();
    const doc = new Y.Doc();
    const save = loadDoc(doc, slots);
    const note = doc.getText('note');
    for (const word of ['one ', 'two ', 'three ']) {
      note.insert(note.length, word);
      save();
    }
    note.delete(0, 4);
    save();
    expect(textAfterLoad(slots)).toBe('two three ');
  });

  it('keeps the save before one that was cut short', () => {
    const slots = slotPair();
    const doc = new Y.Doc();
    const save = loadDoc(doc, slots);
    doc.getText('note').insert(0, 'kept');
    save();
    doc.getText('note').insert(4, ' and lost');
    save();
    for (const end of [0, 3, 10, slots[1].bytes!.length - 1])
      expect(
        textAfterLoad([
          slots[0],
          { ...memorySlot(), bytes: slots[1].bytes!.slice(0, end) } as Slot,
        ])
      ).toBe('kept');
  });

  it('replaces the older or damaged file first after a restart', () => {
    const slots = slotPair();
    const doc = new Y.Doc();
    const save = loadDoc(doc, slots);
    doc.getText('note').insert(0, 'a');
    save();
    save();
    save(); // newest is slot 0 again
    const newest = slots[0].bytes;
    loadDoc(new Y.Doc(), slots)();
    expect(slots[0].bytes).toBe(newest);

    slots[0].bytes = new Uint8Array([1, 2]);
    const good = slots[1].bytes;
    loadDoc(new Y.Doc(), slots)();
    expect(slots[1].bytes).toBe(good);
  });

  it('tries the same file again after a failed write', () => {
    const slots = slotPair();
    const doc = new Y.Doc();
    const save = loadDoc(doc, slots);
    doc.getText('note').insert(0, 'a');
    save();
    const good = slots[0].bytes;
    const write = slots[1].write;
    slots[1].write = () => {
      throw new Error('disk full');
    };
    expect(save).toThrow('disk full');
    slots[1].write = write;
    save();
    expect(slots[0].bytes).toBe(good);
    expect(slots[1].bytes).not.toBeNull();
  });
});
