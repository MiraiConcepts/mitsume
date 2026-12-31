import {
  defaultKeymap,
  history,
  historyKeymap,
  redo,
  undo,
  undoDepth,
} from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import {
  deleteMarkupBackward,
  markdown,
  markdownLanguage,
} from '@codemirror/lang-markdown';
import {
  Annotation,
  Compartment,
  EditorState,
  Prec,
  Transaction,
} from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';

import { TASK_VIEW, TaskDoneBody, TaskOpenBody } from '@/constants/icon-paths';
import { AccentColor, theme } from '@/constants/theme';
import { diffEdit } from '@/notes/text-edit';

import { deleteForward, enter, pastedInto, tab } from './list-keys';
import { look } from './look';
import { historyFrom, Times } from './past';

import type { Writing } from '@/notes/leaf-undo';
import type { Selection, TextState } from '@/notes/text-edit';
import type { Extension } from '@codemirror/state';
import type { KeyBinding } from '@codemirror/view';
import type { Past } from './past';

/** An icon of constants/icon-paths as a background: a task's box, as on a card. */
const picture = (body: string, color: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${TASK_VIEW}">${body.replace(/currentColor/g, color)}</svg>`
  )}")`;

export type NoteEditorOptions = {
  parent: HTMLElement;
  doc: string;
  /** There is room left of the text, for the bar along a quote. */
  margin: boolean;
  /** What an editor of this note before it could undo: goes on from there. */
  past: Past | null;
  /** The leaf's clock, for `writing`. */
  now: () => number;
  on: {
    /** You changed the text; not when it was shown another (see `show`). */
    change: (text: string) => void;
    caret: (at: Selection) => void;
    focus: () => void;
    blur: () => void;
    /** Before the editor does anything with a key; prevent it to keep it. */
    key: (event: KeyboardEvent) => void;
  };
};

/** What can change while an editor is there. */
export type Tuning = {
  /** Only text: for an address, which is no Markdown. */
  plain: boolean;
  crossOut: boolean;
  placeholder: string | undefined;
};

export type NoteEditor = {
  view: EditorView;
  /** The note is this now, from elsewhere: the caret keeps its place. */
  show: (text: string) => void;
  /**
   * It is another note's from here on, which reads this: what was undoable
   * was the note's before it, and would come back in the wrong one.
   */
  restart: (text: string) => void;
  /** Whether anything typed in it is left to undo. */
  canUndo: () => boolean;
  /** Its undo, for the leaf to use from outside. */
  writing: Writing;
  /** For the next editor of this note; null with nothing to undo. */
  past: () => Past | null;
  /** As if typed: it can be undone, and is told as a change. */
  edit: (next: TextState) => void;
  tune: (tuning: Tuning) => void;
};

const TYPED_BOX = /^(\s*)(?:[-*+]\s+)?\[ ?\]$/;
const BOX = /^(\s*)[-*+] \[[ xX]\] /;

/** The caret, if that is all there is: not a selection. */
const caretOf = (view: EditorView): number | null => {
  const { main, ranges } = view.state.selection;
  return ranges.length === 1 && main.empty ? main.head : null;
};

const keys: KeyBinding[] = [
  {
    // Right after a task's box: the box goes, the words stay.
    key: 'Backspace',
    run: (view) => {
      const head = caretOf(view);
      if (head === null) return false;
      const line = view.state.doc.lineAt(head);
      const box = BOX.exec(line.text);
      if (!box || head !== line.from + box[0].length) return false;
      view.dispatch({ changes: { from: line.from + box[1].length, to: head } });
      return true;
    },
  },
  {
    // A quote goes on only if you say so: its next line starts plain, as
    // lines here always have. (Lists do go on.)
    key: 'Enter',
    run: (view) => {
      const head = caretOf(view);
      if (head === null) return false;
      // Also on a line that Markdown still counts to the quote above it.
      let node = syntaxTree(view.state).resolveInner(head, -1);
      while (node.name !== 'Blockquote' && node.parent) node = node.parent;
      if (node.name !== 'Blockquote') return false;
      view.dispatch({
        changes: { from: head, insert: '\n' },
        selection: { anchor: head + 1 },
        scrollIntoView: true,
        userEvent: 'input',
      });
      return true;
    },
  },
  { key: 'Enter', run: enter },
  { key: 'Tab', run: tab(1), shift: tab(-1) },
  { key: 'Delete', run: deleteForward },
  { key: 'Backspace', run: deleteMarkupBackward },
];

const pasting = EditorView.clipboardInputFilter.of((text, state) => {
  const { from } = state.selection.main;
  const line = state.doc.lineAt(from);
  return pastedInto(line.text.slice(0, from - line.from), text);
});

/** `[]` and a space, at the start of a line, is a task. */
const typedBox = EditorView.inputHandler.of((view, from, to, typed) => {
  if (typed !== ' ' || from !== to) return false;
  const line = view.state.doc.lineAt(from);
  const box = TYPED_BOX.exec(line.text.slice(0, from - line.from));
  if (!box) return false;
  const start = line.from + box[1].length;
  view.dispatch({
    changes: { from: start, to: from, insert: '- [ ] ' },
    selection: { anchor: start + 6 },
  });
  return true;
});

/** How far a quote's bar is from its words. */
const BAR = 12;

// Size, line height and color are the field's own, set where it is put.
const base = EditorView.theme({
  '&': { color: 'inherit', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font)',
    lineHeight: 'inherit',
    overflow: 'visible',
  },
  '.cm-content': { padding: 0, caretColor: theme.text },
  '.cm-line': { padding: 0, position: 'relative' },
  '.cm-placeholder': { color: theme.textSecondary },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'rgb(91 157 255 / 40%)',
  },
});

const looks = EditorView.theme({
  '.cm-h': { fontWeight: 700, color: AccentColor },
  '.cm-h1': { fontSize: '1.5em', lineHeight: '1.5' },
  '.cm-h2': { fontSize: '1.3em', lineHeight: '1.5' },
  '.cm-h3': { fontSize: '1.15em', lineHeight: '1.5' },
  '.cm-sign': { color: '#6E6C7A', fontWeight: 400 },
  '.cm-strong': { fontWeight: 700 },
  '.cm-em': { fontStyle: 'italic' },
  '.cm-strike': { textDecoration: 'line-through' },
  '.cm-code': {
    backgroundColor: theme.backgroundSelected,
    borderRadius: '2px',
  },
  '.cm-link': { color: theme.link, textDecoration: 'underline' },
  '.cm-done': { color: theme.textSecondary, textDecoration: 'line-through' },
  '.cm-bullet': { color: theme.textSecondary },
  '.cm-box': {
    display: 'inline-block',
    width: '1.1em',
    height: '1.1em',
    marginRight: '0.55em',
    verticalAlign: '-0.2em',
    backgroundImage: picture(TaskOpenBody, AccentColor),
    cursor: 'pointer',
  },
  '.cm-box-on': {
    backgroundImage: picture(TaskDoneBody, AccentColor),
  },
});

// In the margin, where it moves no words; or, with none, before them.
const barInMargin = EditorView.theme({
  '.cm-content': { paddingLeft: `${BAR}px`, marginLeft: `${-BAR}px` },
  '.cm-quote::before': {
    content: '""',
    position: 'absolute',
    left: `${-BAR}px`,
    top: 0,
    bottom: 0,
    width: '3px',
    backgroundColor: AccentColor,
  },
});
const barInLine = EditorView.theme({
  '.cm-quote': {
    borderLeft: `3px solid ${AccentColor}`,
    paddingLeft: `${BAR}px`,
  },
});

/** Marks what `show` writes, which is no typing of yours. */
const shown = Annotation.define<boolean>();

/**
 * An editor for one note, on web: its Markdown, formatted as you write (see
 * look). It is told what the note is and says what you make of it; whose note
 * it is, and where that is kept, is not its to know.
 */
export function createNoteEditor({
  parent,
  doc,
  margin,
  past: before,
  now,
  on,
}: NoteEditorOptions): NoteEditor {
  const tuned = new Compartment();
  const past = new Compartment();
  const times = new Times(now, before?.done, before?.undone);
  // A note can become a link's address, and back, while you write it: the
  // editor stays, caret and all, and only this changes.
  const tuning = ({
    plain,
    crossOut,
    placeholder: words,
  }: Tuning): Extension => [
    plain
      ? []
      : [
          Prec.high(keymap.of(keys)),
          typedBox,
          pasting,
          // Its own keys stay out: ours above say which of them, and how.
          markdown({ base: markdownLanguage, addKeymap: false }),
          look(crossOut),
          looks,
          margin ? barInMargin : barInLine,
        ],
    words ? placeholder(words) : [],
  ];
  const view = new EditorView({
    parent,
    state: EditorState.create({
      // With a past, the text that was of: the note's own is shown next.
      doc: before?.doc ?? doc,
      selection: before?.selection,
      extensions: [
        Prec.highest(
          EditorView.domEventHandlers({
            keydown: (event) => {
              on.key(event);
              return event.defaultPrevented;
            },
            // As they happen: the editor itself says so a moment later, by
            // when the next field's focus could have come before this
            // one's blur.
            focus: () => {
              on.focus();
              return false;
            },
            blur: () => {
              on.blur();
              return false;
            },
          })
        ),
        tuned.of(
          tuning({ plain: true, crossOut: true, placeholder: undefined })
        ),
        base,
        past.of(historyFrom(before)),
        keymap.of([...historyKeymap, ...defaultKeymap]),
        EditorView.lineWrapping,
        // Each line by its own words (see look): Hebrew from the right.
        EditorView.perLineTextDirection.of(true),
        EditorView.contentAttributes.of({
          spellcheck: 'true',
          autocorrect: 'on',
          autocapitalize: 'sentences',
        }),
        EditorView.updateListener.of((update) => {
          const yours = !update.transactions.some((tr) => tr.annotation(shown));
          if (update.docChanged && yours) {
            times.changed(update.startState, update.state);
            on.change(update.state.doc.toString());
          }
          if (update.docChanged || update.selectionSet) {
            const { from, to } = update.state.selection.main;
            on.caret({ start: from, end: to });
          }
        }),
      ],
    }),
  });
  const changeTo = (text: string) => {
    const { index, removed, inserted } = diffEdit(
      view.state.doc.toString(),
      text
    );
    return { from: index, to: index + removed, insert: inserted };
  };
  const show = (text: string) => {
    if (text === view.state.doc.toString()) return;
    view.dispatch({
      changes: changeTo(text),
      annotations: [shown.of(true), Transaction.addToHistory.of(false)],
    });
  };
  if (before) show(doc);
  return {
    view,
    show,
    writing: {
      lastDone: () => times.lastDone(view.state),
      lastUndone: () => times.lastUndone(view.state),
      undo: () => undo(view),
      redo: () => redo(view),
    },
    past: () => times.past(view.state),
    restart: (text) => {
      show(text);
      // Taken out and put in again, it is empty.
      view.dispatch({ effects: past.reconfigure([]) });
      view.dispatch({ effects: past.reconfigure(history()) });
      times.clear();
    },
    canUndo: () => undoDepth(view.state) > 0,
    edit: (next) =>
      view.dispatch({
        changes: changeTo(next.text),
        selection: { anchor: next.start, head: next.end },
        userEvent: 'input',
      }),
    tune: (next) => view.dispatch({ effects: tuned.reconfigure(tuning(next)) }),
  };
}
