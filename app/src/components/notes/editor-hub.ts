import { createContext, useContext } from 'react';

import { breakAt, toggleBoxes } from '@/notes/text-edit';

import { applyEdit } from './apply-edit';

import type { PasteScope, PlacePhotos } from './use-paste';
import type { Selection } from '@/notes/text-edit';
import type { TextInput } from 'react-native';

/** A note being shown in a text field, in the notes or on its card. */
export type NoteEditor = {
  text: () => string;
  selection: () => Selection;
  change: (text: string) => void;
};

/** Says where photos added now will go; null when that isn't its to say. */
export type PhotoSpot = () => PlacePhotos | null;

export type EditorHub = ReturnType<typeof createEditorHub>;

/**
 * Connects the keyboard shortcuts to whichever field you are typing in:
 * every note field registers itself and says when it gains or loses focus.
 */
export function createEditorHub() {
  const editors = new Map<TextInput, NoteEditor>();
  let active: TextInput | null = null;
  // Where to begin when no note has the caret, and what to do once one has.
  let start: (() => void) | null = null;
  let waiting: (() => void) | null = null;
  // Who says where photos go: for a note being typed in, and otherwise.
  const spots: Record<PasteScope, Set<PhotoSpot>> = {
    text: new Set(),
    page: new Set(),
  };
  const blurred = (field: TextInput) => {
    if (active === field) active = null;
  };

  return {
    register: (field: TextInput, editor: NoteEditor) => {
      editors.set(field, editor);
      return () => {
        editors.delete(field);
        blurred(field);
      };
    },
    focused: (field: TextInput) => {
      active = field;
      const next = waiting;
      waiting = null;
      // Once the field knows where its caret is.
      if (next) setTimeout(next, 50);
    },
    startWith: (focus: () => void) => {
      start = focus;
      return () => {
        start = null;
      };
    },
    /** Does something to the note you're in, or to the end of the notes. */
    press: (action: () => void) => {
      if (active) return action();
      waiting = start && action;
      start?.();
    },
    blurred,
    /** Whether a note is being typed in, so shortcuts have somewhere to go. */
    typing: () => active !== null,

    addSpot: (scope: PasteScope, spot: PhotoSpot) => {
      spots[scope].add(spot);
      return () => void spots[scope].delete(spot);
    },
    /** Where photos added now will go: by the note you're in, or the end. */
    photoSpot: (): PlacePhotos | null => {
      for (const spot of [...(active ? spots.text : []), ...spots.page]) {
        const place = spot();
        if (place) return place;
      }
      return null;
    },

    toggleBox: () => {
      const editor = active && editors.get(active);
      if (!active || !editor) return;
      const text = editor.text();
      const next = toggleBoxes(text, editor.selection());
      applyEdit(active, text, next, editor.change);
    },
    /** The rest of the note after the caret moves to a new card. */
    insertBreak: () => {
      const editor = active && editors.get(active);
      if (!editor) return;
      editor.change(breakAt(editor.text(), editor.selection()));
    },
  };
}

export const EditorHubContext = createContext<EditorHub | null>(null);

export function useEditorHub(): EditorHub {
  const hub = useContext(EditorHubContext);
  if (!hub) throw new Error('useEditorHub needs an EditorHubContext');
  return hub;
}
