import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
} from '@codemirror/view';

import type { EditorState, Range } from '@codemirror/state';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';

/** A task's `- [ ]`, with room to write after it. */
const TASK = /^(\s*)([-*+] \[([ xX])\])(?= )/;

/** A box to tick, in place of a task's `- [ ]`. */
class BoxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    /** What the task is, for whoever can't see the box beside it. */
    readonly label: string
  ) {
    super();
  }

  eq(other: BoxWidget) {
    return other.checked === this.checked && other.label === this.label;
  }

  toDOM(view: EditorView) {
    const box = document.createElement('span');
    box.className = this.checked ? 'cm-box cm-box-on' : 'cm-box';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', String(this.checked));
    box.setAttribute('aria-label', this.label || 'Task');
    // On the way down, so that the caret stays where it is.
    box.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(box));
      const at = line.text.indexOf('[');
      if (at < 0) return;
      view.dispatch({
        changes: {
          from: line.from + at + 1,
          to: line.from + at + 2,
          insert: this.checked ? ' ' : 'x',
        },
      });
    });
    return box;
  }
}

/** A list's dot, in place of its `-`. */
class BulletWidget extends WidgetType {
  eq() {
    return true;
  }

  toDOM() {
    const dot = document.createElement('span');
    dot.className = 'cm-bullet';
    dot.textContent = '•';
    return dot;
  }
}

/** A line reads the way its own words do. */
const OWN_WAY = Decoration.line({ attributes: { dir: 'auto' } });

export type Looks = {
  all: Range<Decoration>[];
  /** What stands in for signs: the caret steps over it. */
  atomic: Range<Decoration>[];
};

/**
 * How a note looks: its Markdown formatted, and the signs of it hidden on
 * every line but those the caret or a selection is in (none, when you aren't
 * `focused` in it). Pure, from the syntax tree; the text is never changed.
 */
export function lookOf(
  state: EditorState,
  focused: boolean,
  visible: readonly { from: number; to: number }[],
  crossOut = true
): Looks {
  const { doc } = state;
  const all: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const active = new Set<number>();
  if (focused)
    for (const range of state.selection.ranges) {
      const last = doc.lineAt(range.to).number;
      for (let n = doc.lineAt(range.from).number; n <= last; n++) active.add(n);
    }
  const isActive = (pos: number) => active.has(doc.lineAt(pos).number);
  const hide = (from: number, to: number, widget?: WidgetType) => {
    if (from >= to) return;
    const range = Decoration.replace(widget ? { widget } : {}).range(from, to);
    all.push(range);
    atomic.push(range);
  };
  const mark = (from: number, to: number, name: string) => {
    if (from < to) all.push(Decoration.mark({ class: name }).range(from, to));
  };
  const line = (pos: number, name: string) =>
    all.push(Decoration.line({ class: name }).range(doc.lineAt(pos).from));
  /** A sign: faint where you are, to be edited; gone elsewhere. */
  const sign = (from: number, to: number) =>
    isActive(from) ? mark(from, to, 'cm-sign') : hide(from, to);
  const withSpace = (to: number) =>
    state.sliceDoc(to, to + 1) === ' ' ? to + 1 : to;

  for (const { from, to } of visible)
    // Parsed as far as is in sight, if that takes no time to speak of.
    (ensureSyntaxTree(state, to, 50) ?? syntaxTree(state)).iterate({
      from,
      to,
      enter: (node) => {
        const heading = /^ATXHeading([1-6])$/.exec(node.name);
        if (heading) {
          line(node.from, `cm-h cm-h${Math.min(3, Number(heading[1]))}`);
          return;
        }
        const parent = node.node.parent;
        switch (node.name) {
          case 'HeaderMark':
            if (
              parent?.name.startsWith('ATXHeading') &&
              parent.from === node.from
            )
              sign(node.from, withSpace(node.to));
            else mark(node.from, node.to, 'cm-sign');
            return;
          case 'QuoteMark':
            // By the line, as on a card: one that follows a quote without a
            // sign of its own is not drawn as part of it.
            line(node.from, 'cm-quote');
            sign(node.from, withSpace(node.to));
            return;
          case 'TaskMarker': {
            const at = doc.lineAt(node.from);
            const task = TASK.exec(at.text);
            if (!task) return;
            const checked = task[3] !== ' ';
            // With the space after it, so that a line through the words of
            // one that is done starts at the words.
            hide(
              at.from + task[1].length,
              at.from + task[0].length + 1,
              new BoxWidget(checked, at.text.slice(task[0].length).trim())
            );
            if (checked && crossOut) line(at.from, 'cm-done');
            return;
          }
          case 'ListMark':
            // A task's is under its box.
            if (TASK.test(doc.lineAt(node.from).text)) return;
            if (parent?.parent?.name !== 'BulletList' || isActive(node.from))
              mark(node.from, node.to, 'cm-sign');
            else hide(node.from, node.to, new BulletWidget());
            return;
          case 'Emphasis':
            mark(node.from, node.to, 'cm-em');
            return;
          case 'StrongEmphasis':
            mark(node.from, node.to, 'cm-strong');
            return;
          case 'Strikethrough':
            mark(node.from, node.to, 'cm-strike');
            return;
          case 'InlineCode':
            mark(node.from, node.to, 'cm-code');
            return;
          case 'EmphasisMark':
          case 'StrikethroughMark':
            sign(node.from, node.to);
            return;
          case 'CodeMark':
            if (parent?.name === 'InlineCode') sign(node.from, node.to);
            return;
          case 'Link': {
            const marks = node.node.getChildren('LinkMark');
            if (marks.length < 2) return;
            const [open, close] = marks;
            mark(open.to, close.from, 'cm-link');
            // `[`, and `](address)`.
            sign(open.from, open.to);
            sign(close.from, node.to);
            return false;
          }
          case 'URL':
            mark(node.from, node.to, 'cm-link');
            return;
          default:
        }
      },
    });
  return { all, atomic };
}

/** Draws a note as lookOf says, and anew whenever that can have changed. */
export const look = (crossOut = true) =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      atomic: DecorationSet = Decoration.none;

      constructor(view: EditorView) {
        this.draw(view);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          update.focusChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        )
          this.draw(update.view);
      }

      draw(view: EditorView) {
        const { all, atomic } = lookOf(
          view.state,
          view.hasFocus,
          view.visibleRanges,
          crossOut
        );
        for (const { from, to } of view.visibleRanges)
          for (let at = from; at <= to; ) {
            const line = view.state.doc.lineAt(at);
            all.push(OWN_WAY.range(line.from));
            at = line.to + 1;
          }
        this.decorations = Decoration.set(all, true);
        this.atomic = Decoration.set(atomic, true);
      }
    },
    {
      decorations: (plugin) => plugin.decorations,
      provide: (plugin) =>
        EditorView.atomicRanges.of(
          (view) => view.plugin(plugin)?.atomic ?? Decoration.none
        ),
    }
  );
