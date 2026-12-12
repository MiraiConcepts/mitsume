import { createContext, useContext } from 'react';

import { breakAt, toggleBoxes } from '@/notes/text-edit';

import { applyEdit } from './apply-edit';

import type { Selection } from '@/notes/text-edit';
import type { TextInput } from 'react-native';

/** A note being shown in a text field, in the notes or on its card. */
export type NoteEditor = {
  text: () => string;
  selection: () => Selection;
  change: (text: string) => void;
};

export type EditorHub = ReturnType<typeof createEditorHub>;

/**
 * Connects the keyboard shortcuts to whichever field you are typing in:
 * every note field registers itself and says when it gains or loses focus.
 */
export function createEditorHub() {
  const editors = new Map<TextInput, NoteEditor>();
  let active: TextInput | null = null;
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
    },
    blurred,
    /** Whether a note is being typed in, so shortcuts have somewhere to go. */
    typing: () => active !== null,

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
      const next = breakAt(editor.text(), editor.selection());
      if (next !== null) editor.change(next);
    },
  };
}

export const EditorHubContext = createContext<EditorHub | null>(null);

export function useEditorHub(): EditorHub {
  const hub = useContext(EditorHubContext);
  if (!hub) throw new Error('useEditorHub needs an EditorHubContext');
  return hub;
}
