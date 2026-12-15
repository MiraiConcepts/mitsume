import { createNoteId } from '@/utils/note-id';

/**
 * React keys for the rows of the notes, and whose text each row's field is
 * writing. A row usually goes by its chunk's id, but a text field must
 * outlive the chunk it was drawn for: the empty field at the end becomes the
 * note its first letter makes, and the field a break was typed in goes on
 * with the note after the break. A fresh field would need the focus moved to
 * it, and on Android letters typed meanwhile are lost. Whoever takes over a
 * field takes over its key.
 *
 * Typing can also outrun the drawing there: more letters arrive before the
 * field has been told that it has changed hands. So what a field says is
 * looked up here by its key, not by the chunk it was last drawn for.
 */
export function createRowKeys() {
  const keys = new Map<string, string>();
  const owners = new Map<string, string>();
  // What a field still has in front of its new note's text.
  const left = new Map<string, string[]>();
  let tail = createNoteId();
  const keyOf = (id: string) => keys.get(id) ?? id;
  const give = (key: string, id: string) => {
    keys.set(id, key);
    owners.set(key, id);
  };
  return {
    keyOf,
    /** The empty field's; `_after`, the row above it, only says it may be new. */
    tailKey: (_after: string | undefined) => tail,
    /** The empty field is this chunk's now; the next one is another. */
    becomes: (id: string) => {
      give(tail, id);
      tail = createNoteId();
    },
    /**
     * `to` goes on in the field of `from`, which gets a new one. The field
     * may still say any of `before` ahead of what is typed for `to`.
     */
    handOver: (from: string, to: string, before: string[]) => {
      if (from === to) return;
      const key = keyOf(from);
      give(key, to);
      give(createNoteId(), from);
      left.set(
        key,
        before.filter(Boolean).sort((a, b) => b.length - a.length)
      );
    },
    /** Whose text it is that a field now reads `text`; null: nobody's yet. */
    read: (key: string, text: string): { id: string | null; text: string } => {
      const id = owners.get(key) ?? (key === tail ? null : key);
      const before = left.get(key)?.find((part) => text.startsWith(part));
      if (before !== undefined) return { id, text: text.slice(before.length) };
      left.delete(key);
      return { id, text };
    },
  };
}
