import type { NoteEditor } from './note-editor';
import type { TextState } from '@/notes/text-edit';

const fields = new WeakMap<Element, NoteField>();

/**
 * A note's editor as the notes know a text field: where its caret is, and how
 * to focus it. It is there from the first render on, before its editor, so
 * that it can be handed out as the field's ref.
 */
export class NoteField {
  editor: NoteEditor | null = null;

  attach(editor: NoteEditor | null) {
    this.editor = editor;
    if (editor) fields.set(editor.view.dom, this);
  }

  get view() {
    return this.editor?.view ?? null;
  }

  get value(): string {
    return this.view?.state.doc.toString() ?? '';
  }

  get selectionStart(): number {
    return this.view?.state.selection.main.from ?? 0;
  }

  get selectionEnd(): number {
    return this.view?.state.selection.main.to ?? 0;
  }

  setSelectionRange(start: number, end = start) {
    const { view } = this;
    if (!view) return;
    const most = view.state.doc.length;
    view.dispatch({
      selection: { anchor: Math.min(start, most), head: Math.min(end, most) },
      scrollIntoView: view.hasFocus,
    });
  }

  select() {
    this.setSelectionRange(0, this.value.length);
  }

  focus() {
    this.view?.focus();
  }

  blur() {
    this.view?.contentDOM.blur();
  }

  isFocused(): boolean {
    return this.view?.hasFocus ?? false;
  }

  edit(next: TextState) {
    this.editor?.edit(next);
  }
}

/** The field a key, press or paste was in, if it was in one. */
export const fieldOf = (target: EventTarget | null): NoteField | null => {
  const editor =
    target instanceof Element ? target.closest('.cm-editor') : null;
  return (editor && fields.get(editor)) ?? null;
};
