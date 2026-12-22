import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { ChangeSet } from '@codemirror/state';

import type { ChangeSpec, EditorState, StateCommand } from '@codemirror/state';
import type { SyntaxNode, Tree } from '@lezer/common';

/** What a list line has before its words, up to a caret right after it. */
const ITEM_START = /^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?$/;
const NUMBERED_TASK = /^\s*\d{1,9}[.)]\s+\[[ xX]\]\s+/;
const MARKER = /^(?:[-*+]|(\d{1,9})[.)])[ \t]*/;

// An empty item ends the list, the second one too (by default that one gets
// a blank line above it first).
const goOn = insertNewlineContinueMarkupCommand({ nonTightLists: false });

/** Enter in a list: the next item, or out of the list from an empty one. */
export const enter: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const head = line.text.slice(0, main.head - line.from);
  const rest = line.text.slice(head.length);
  const numbered = NUMBERED_TASK.exec(line.text);
  const inWords = numbered !== null && head.length >= numbered[0].length;
  // Markdown's own rule knows no numbered tasks: with the box out of the way
  // an empty one is an empty item like any other.
  if (inWords && !line.text.slice(numbered[0].length).trim()) {
    dispatch(
      state.update({
        changes: { from: line.from, to: line.to },
        scrollIntoView: true,
        userEvent: 'input',
      })
    );
    return true;
  }
  return goOn({
    state,
    dispatch: (tr) => {
      let { changes } = tr;
      let at = tr.newSelection.main.head;
      const add = (from: number, insert: string) => {
        changes = changes.compose(
          ChangeSet.of({ from, insert }, changes.newLength)
        );
        at += insert.length;
      };
      if (tr.newDoc.lines > state.doc.lines) {
        // It drops the spaces before the caret. Those after a sign or a box
        // are part of it: without them it is no longer one.
        if (rest.trim() && ITEM_START.test(head))
          add(line.from + head.trimEnd().length, /\s*$/.exec(head)![0]);
        if (inWords) add(at, '[ ] ');
      }
      dispatch(
        state.update({
          changes,
          selection: { anchor: at },
          scrollIntoView: true,
          userEvent: 'input',
        })
      );
    },
  });
};

const treeOf = (state: EditorState): Tree =>
  ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state);

const above = (node: SyntaxNode | null, name: string): SyntaxNode | null => {
  let at = node;
  while (at && at.name !== name) at = at.parent;
  return at;
};

/** The list item a line is in, if it is in one. */
const itemAt = (state: EditorState, pos: number): SyntaxNode | null => {
  const line = state.doc.lineAt(pos);
  const start = line.from + /^\s*/.exec(line.text)![0].length;
  const node = treeOf(state).resolveInner(Math.min(start, line.to), 1);
  return (
    above(node, 'ListItem') ??
    above(treeOf(state).resolveInner(line.to, -1), 'ListItem')
  );
};

/** Numbers a list on from its first item, or from `first`. */
const numbers = (
  state: EditorState,
  list: SyntaxNode | null,
  first?: number
): ChangeSpec[] => {
  if (list?.name !== 'OrderedList') return [];
  const changes: ChangeSpec[] = [];
  let next = first;
  for (const item of list.getChildren('ListItem')) {
    const [, was] = MARKER.exec(state.sliceDoc(item.from, item.to)) ?? [];
    if (was === undefined) continue;
    next ??= Number(was);
    if (Number(was) !== next)
      changes.push({
        from: item.from,
        to: item.from + was.length,
        insert: String(next),
      });
    next += 1;
  }
  return changes;
};

/**
 * Tab (1) puts a list item, with all that is under it, under the one above
 * it, and Shift+Tab (-1) takes it out again. Where it can't go further it
 * stays, and so does the caret. Not in a list, the key is not for it.
 */
export const tab =
  (by: 1 | -1): StateCommand =>
  ({ state, dispatch }) => {
    const { doc, selection } = state;
    const { main } = selection;
    const item = itemAt(state, main.from);
    if (!item) return false;
    const line = doc.lineAt(item.from);
    const now = item.from - line.from;
    const list = item.parent;
    const beside = by === 1 ? item.prevSibling : (list?.parent ?? null);
    // In a quote the spaces would go before its sign.
    if (beside?.name !== 'ListItem' || line.text.slice(0, now).trim())
      return true;
    let column = beside.from - doc.lineAt(beside.from).from;
    if (by === 1) {
      const sign = MARKER.exec(state.sliceDoc(beside.from, beside.to))![0];
      const spaces = sign.length - sign.trimEnd().length;
      column += sign.trimEnd().length + Math.min(4, Math.max(1, spaces));
    }
    const until = itemAt(state, main.to)?.to ?? main.to;
    const last = doc.lineAt(Math.max(item.to, until)).number;
    const moves: ChangeSpec[] = [];
    for (let n = line.number; n <= last; n += 1) {
      const each = doc.line(n);
      if (!each.text.trim()) continue;
      const blank = /^\s*/.exec(each.text)![0].length;
      if (by === 1)
        moves.push({
          from: each.from + Math.min(blank, now),
          insert: ' '.repeat(Math.max(0, column - now)),
        });
      else
        moves.push({
          from: each.from,
          to: each.from + Math.min(blank, Math.max(0, now - column)),
        });
    }
    let changes = state.changes(moves);
    // The lists it left and came to count on.
    const moved = state.update({ changes }).state;
    const there = itemAt(moved, changes.mapPos(item.from, 1));
    if (there) {
      const own = there.parent;
      const leads = own?.getChild('ListItem')?.from === there.from;
      const under = there.getChild('OrderedList');
      const counted = [
        ...numbers(moved, own, leads && by === 1 ? 1 : undefined),
        ...(by === 1
          ? numbers(moved, own?.parent?.parent ?? null)
          : numbers(moved, under, 1)),
      ];
      changes = changes.compose(moved.changes(counted));
    }
    dispatch(
      state.update({
        changes,
        selection: selection.map(changes, 1),
        scrollIntoView: true,
        userEvent: by === 1 ? 'input.indent' : 'delete.dedent',
      })
    );
    return true;
  };

const SIGNS =
  /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+|>\s?)/;

/**
 * Delete at the end of a line brings the next one up without its signs: in
 * the middle of a line they would be nothing but text.
 */
export const deleteForward: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (!main.empty || main.head !== line.to || !line.text.trim()) return false;
  if (line.number === state.doc.lines) return false;
  const next = state.doc.line(line.number + 1);
  const signs = SIGNS.exec(next.text)?.[0];
  if (!signs) return false;
  // Only what Markdown takes for one: not "10. May", nor in a block of code.
  const start = next.from + /^\s*/.exec(next.text)![0].length;
  const sign = treeOf(state).resolveInner(start, 1).name;
  if (!['ListMark', 'HeaderMark', 'QuoteMark'].includes(sign)) return false;
  dispatch(
    state.update({
      changes: { from: line.to, to: next.from + signs.length },
      scrollIntoView: true,
      userEvent: 'delete.forward',
    })
  );
  return true;
};

const PASTED = /^\s*(?:[-*+]|\d{1,9}[.)])[ \t]+(\[[ xX]\][ \t]+)?/;

/**
 * What a paste puts in, with `before` left of the caret in its line: right
 * after an item's own sign the first one pasted would be a second.
 */
export function pastedInto(before: string, pasted: string): string {
  const signs = PASTED.exec(pasted);
  if (!signs || !ITEM_START.test(before)) return pasted;
  const box = before.includes('[') ? '' : (signs[1] ?? '');
  return box + pasted.slice(signs[0].length);
}
