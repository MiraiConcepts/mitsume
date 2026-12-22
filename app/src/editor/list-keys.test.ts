import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';

import { deleteForward, enter, pastedInto, tab } from './list-keys';

import type { StateCommand } from '@codemirror/state';

/** What a key makes of a note, `|` the caret; null when it leaves it be. */
function after(run: StateCommand, marked: string): string | null {
  const caret = marked.indexOf('|');
  let state = EditorState.create({
    doc: marked.replace('|', ''),
    selection: EditorSelection.cursor(caret),
    extensions: [markdown({ base: markdownLanguage })],
  });
  const did = run({
    state,
    dispatch: (tr) => {
      state = tr.state;
    },
  });
  if (!did) return null;
  const text = state.doc.toString();
  const { head } = state.selection.main;
  return `${text.slice(0, head)}|${text.slice(head)}`;
}

describe('enter', () => {
  it('goes on with a list, and ends it from an empty item at once', () => {
    expect(after(enter, '- a|')).toBe('- a\n- |');
    expect(after(enter, '- a\n- |')).toBe('- a\n|');
    expect(after(enter, '1. a\n2. |')).toBe('1. a\n|');
    expect(after(enter, '- [ ] a\n- [ ] |')).toBe('- [ ] a\n|');
    expect(after(enter, '- a\n  - |')).toBe('- a\n- |');
  });

  it('leaves a whole item above when pressed at the start of one', () => {
    expect(after(enter, '- [ ] |eggs')).toBe('- [ ] \n- [ ] |eggs');
    expect(after(enter, '- |eggs')).toBe('- \n- |eggs');
    expect(after(enter, '1. |a\n2. b')).toBe('1. \n2. |a\n3. b');
  });

  it('numbers what follows anew', () => {
    expect(after(enter, '1. a|\n2. b')).toBe('1. a\n2. |\n3. b');
  });
});

describe('tab', () => {
  it('nests an item under the one above, with what is under it', () => {
    expect(after(tab(1), '- a\n- b|\n  - c\n- d')).toBe(
      '- a\n  - b|\n    - c\n- d'
    );
    expect(after(tab(1), '1. a\n2. b|\n3. c')).toBe('1. a\n   1. b|\n2. c');
    expect(after(tab(1), '- [ ] a\n- [ ] |')).toBe('- [ ] a\n  - [ ] |');
  });

  it('takes one out again', () => {
    expect(after(tab(-1), '- a\n  - b|')).toBe('- a\n- b|');
    expect(after(tab(-1), '1. a\n   1. b|\n2. c')).toBe('1. a\n2. b|\n3. c');
  });

  it('keeps the caret where nothing can move, and is no list key elsewhere', () => {
    expect(after(tab(1), '- a|')).toBe('- a|');
    expect(after(tab(1), 'words|')).toBeNull();
    expect(after(tab(1), '```\n- a\n- b|\n```')).toBeNull();
  });
});

describe('deleteForward', () => {
  it('joins the next item without its signs', () => {
    expect(after(deleteForward, '- [ ] a|\n- [ ] b')).toBe('- [ ] a|b');
    expect(after(deleteForward, 'a|\n# b')).toBe('a|b');
    expect(after(deleteForward, '|\n- b')).toBeNull();
    expect(after(deleteForward, 'a|\nb')).toBeNull();
  });
});

describe('pastedInto', () => {
  it('drops the first sign when the item has one', () => {
    expect(pastedInto('- [ ] ', '- [ ] x\n- [ ] y')).toBe('x\n- [ ] y');
    expect(pastedInto('- ', '- x')).toBe('x');
    expect(pastedInto('- a', '- x')).toBe('- x');
    expect(pastedInto('', '- x')).toBe('- x');
  });
});
