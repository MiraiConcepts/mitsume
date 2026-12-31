import {
  assistChange,
  breakAt,
  continueList,
  diffEdit,
  expandBox,
  outsideBox,
  readBoxes,
  rebase,
  removeBlankHead,
  removeBox,
  showBoxes,
  taskLines,
  textStart,
  toggleBoxes,
} from './text-edit';

import type { TextState } from './text-edit';

/** `|` marks the caret, or each end of a selection. */
const at = (marked: string): TextState => {
  const start = marked.indexOf('|');
  const last = marked.lastIndexOf('|');
  return {
    text: marked.replaceAll('|', ''),
    start,
    end: last === start ? start : last - 1,
  };
};
const show = (s: TextState | null): string | null =>
  s &&
  (s.start === s.end
    ? `${s.text.slice(0, s.start)}|${s.text.slice(s.start)}`
    : `${s.text.slice(0, s.start)}|${s.text.slice(s.start, s.end)}|${s.text.slice(s.end)}`);

/** Applying an edit is the inverse of computing one — every case must round-trip. */
const apply = (prev: string, edit: ReturnType<typeof diffEdit>): string =>
  prev.slice(0, edit.index) +
  edit.inserted +
  prev.slice(edit.index + edit.removed);

describe('diffEdit', () => {
  it('reports a pure insertion at the caret', () => {
    expect(diffEdit('abc', 'abXc')).toEqual({
      index: 2,
      removed: 0,
      inserted: 'X',
    });
  });

  it('reports a pure deletion', () => {
    expect(diffEdit('abc', 'ac')).toEqual({
      index: 1,
      removed: 1,
      inserted: '',
    });
  });

  it('never cuts an emoji in half', () => {
    // Each pair shares a half: the first two the front one, the last the back.
    const cases = [
      ['😀😁', '😁'],
      ['😀', '😁'],
      ['😁', '😀😁'],
      ['👍🏽', '👍🏿'],
      ['🇫🇷🇩🇪', '🇩🇪'],
      ['a😀b', 'a🈀b'],
    ];
    for (const [prev, next] of cases) {
      const edit = diffEdit(prev, next);
      expect(apply(prev, edit)).toBe(next);
      const { index, removed, inserted } = edit;
      for (const part of [
        prev.slice(0, index),
        prev.slice(index, index + removed),
        inserted,
      ])
        expect(part.isWellFormed()).toBe(true);
    }
  });

  it('handles typing into and clearing an empty note', () => {
    expect(diffEdit('', 'hello')).toEqual({
      index: 0,
      removed: 0,
      inserted: 'hello',
    });
    expect(diffEdit('hello', '')).toEqual({
      index: 0,
      removed: 5,
      inserted: '',
    });
  });

  it('never overlaps the prefix and the suffix on repeated characters', () => {
    // The bug this guards: an unbounded suffix scan matches the same 'a'
    // twice, giving removed = -1 and a Y.Text delete of negative length.
    expect(diffEdit('aa', 'aaa')).toEqual({
      index: 2,
      removed: 0,
      inserted: 'a',
    });
    expect(diffEdit('aaa', 'aa')).toEqual({
      index: 2,
      removed: 1,
      inserted: '',
    });
  });

  it('collapses an unrelated rewrite into one span', () => {
    expect(diffEdit('ab', 'ba')).toEqual({
      index: 0,
      removed: 2,
      inserted: 'ba',
    });
  });

  it('reports nothing to do for an unchanged body', () => {
    expect(diffEdit('same', 'same')).toEqual({
      index: 4,
      removed: 0,
      inserted: '',
    });
  });

  it('round-trips every case back to the new value', () => {
    const cases: [string, string][] = [
      ['', ''],
      ['', 'x'],
      ['x', ''],
      ['abc', 'abXc'],
      ['abc', 'ac'],
      ['aa', 'aaa'],
      ['aaa', 'aa'],
      ['ab', 'ba'],
      ['the quick fox', 'the quick brown fox'],
      ['line one\nline two', 'line one\nline 2'],
      ['note', 'note'],
      ['🙂 hi', '🙂 hey'],
    ];
    for (const [prev, next] of cases)
      expect(apply(prev, diffEdit(prev, next))).toBe(next);
  });
});

describe('toggleBoxes', () => {
  const toggle = (marked: string) => {
    const s = at(marked);
    return show(toggleBoxes(s.text, s));
  };

  it('boxes the caret line and keeps the caret in the same word', () => {
    expect(toggle('a\nmi|lk\nb')).toBe('a\n- [ ] mi|lk\nb');
    expect(toggle('|')).toBe('- [ ] |');
    expect(toggle('|milk')).toBe('- [ ] |milk');
  });

  it('takes the box off again, ticked or not', () => {
    expect(toggle('- [ ] mi|lk')).toBe('mi|lk');
    expect(toggle('  - [x] milk|')).toBe('  milk|');
    expect(toggle('- [ ] |')).toBe('|');
  });

  it('replaces a bullet or number and keeps the indent', () => {
    expect(toggle('  - milk|')).toBe('  - [ ] milk|');
    expect(toggle('2. milk|')).toBe('- [ ] milk|');
  });

  it('boxes every selected line, skipping blanks and finished boxes', () => {
    expect(toggle('|a\n\n- [x] b\nc|')).toBe('- [ ] |a\n\n- [x] b\n- [ ] c|');
    expect(toggle('- [ ] |a\n- [x] b|')).toBe('|a\nb|');
  });

  it('leaves out a line the selection only touches the start of', () => {
    expect(toggle('|a\n|b')).toBe('- [ ] |a\n|b');
  });
});

describe('breakAt', () => {
  const brk = (marked: string) => {
    const s = at(marked);
    return breakAt(s.text, s);
  };

  it('takes the blank lines on either side with it', () => {
    expect(brk('one\n\n|')).toBe('one\n---\n');
    expect(brk('one\n \n|\n\ntwo')).toBe('one\n---\ntwo');
  });

  it('puts the break at the caret, taking the newline from each side', () => {
    expect(brk('one|')).toBe('one\n---\n');
    expect(brk('one|two')).toBe('one\n---\ntwo');
    expect(brk('one\n|two')).toBe('one\n---\ntwo');
    expect(brk('one|\ntwo')).toBe('one\n---\ntwo');
    expect(brk('|one')).toBe('---\none');
  });

  it('comes after a block of code, never in it', () => {
    expect(brk('```\na|\n```\nb')).toBe('```\na\n```\n---\nb');
    expect(brk('```\na|')).toBe('```\na\n```\n---\n');
  });

  it('is all there is in a blank note', () => {
    expect(brk('|')).toBe('---\n');
    expect(brk('\n|')).toBe('---\n');
  });
});

describe('rebase', () => {
  it('is what was typed when nothing else changed', () => {
    expect(rebase('ab', 'abc', 'ab')).toBe('abc');
  });
  it('keeps what came in from elsewhere meanwhile', () => {
    expect(rebase('one\ntwo', 'one\ntwo!', 'zero\none\ntwo')).toBe(
      'zero\none\ntwo!'
    );
    expect(rebase('one\ntwo', 'one!\ntwo', 'one\ntwo\nthree')).toBe(
      'one!\ntwo\nthree'
    );
    expect(rebase('hello', 'hell', 'hello there')).toBe('hell there');
  });
  it('does not bring back what was deleted elsewhere', () => {
    expect(rebase('hello', 'hello!', 'he')).toBe('he!');
    expect(rebase('hello', 'helXlo', '')).toBe('X');
  });
});

describe('continueList', () => {
  it('takes a number too long for a list as text', () => {
    expect(continueList('9876543210) call', 16)).toBeNull();
    expect(continueList('999999999. a', 12)?.text).toBe(
      '999999999. a\n1000000000. '
    );
  });

  const enter = (marked: string) => {
    const s = at(marked);
    return show(continueList(s.text, s.start));
  };

  it('starts the next item with the same marker', () => {
    expect(enter('- [x] milk|')).toBe('- [x] milk\n- [ ] |');
    expect(enter('  * milk|')).toBe('  * milk\n  * |');
    expect(enter('9. milk|')).toBe('9. milk\n10. |');
    expect(enter('- mi|lk\n- b')).toBe('- mi\n- |lk\n- b');
  });

  it('ends the list on an empty item', () => {
    expect(enter('- [ ] a\n- [ ] |')).toBe('- [ ] a\n|');
    expect(enter('- |')).toBe('|');
  });

  it('leaves plain lines, and a caret inside the marker, alone', () => {
    expect(enter('milk|')).toBeNull();
    expect(enter('|- milk')).toBeNull();
  });
});

describe('expandBox', () => {
  const space = (marked: string) => {
    const s = at(marked);
    return show(expandBox(s.text, s.start));
  };

  it('turns [] at the start of a line into a box', () => {
    expect(space('a\n[]|')).toBe('a\n- [ ] |');
    expect(space('- []|milk')).toBe('- [ ] |milk');
  });

  it('ignores brackets further along the line', () => {
    expect(space('see []|')).toBeNull();
  });
});

describe('assistChange', () => {
  it('spots an Enter or Space in a whole-value change', () => {
    expect(show(assistChange('- a', '- a\n', 3))).toBe('- a\n- |');
    expect(show(assistChange('[]', '[] ', null))).toBe('- [ ] |');
  });

  it('uses the caret when the line break sits next to another', () => {
    expect(show(assistChange('- a\n- b', '- a\n\n- b', 3))).toBe(
      '- a\n- |\n- b'
    );
  });

  it('leaves other typing and deletions alone', () => {
    expect(assistChange('- a', '- ab', 3)).toBeNull();
    expect(assistChange('- a\n', '- a', 4)).toBeNull();
  });
});

describe('removeBlankHead', () => {
  const backspace = (marked: string) => {
    const s = at(marked);
    return show(removeBlankHead(s.text, s.start));
  };

  it('takes one blank first line off', () => {
    expect(backspace('|\n- [ ] mat')).toBe('|- [ ] mat');
    expect(backspace('|\n\nmat')).toBe('|\nmat');
    expect(backspace('|  \nmat')).toBe('|mat');
  });

  it('leaves anything else alone', () => {
    expect(backspace('|mat\n')).toBeNull();
    expect(backspace('a\n|\nmat')).toBeNull();
    expect(backspace('|')).toBeNull();
  });
});

describe('removeBox', () => {
  const backspace = (marked: string) => {
    const s = at(marked);
    return show(removeBox(s.text, s.start));
  };

  it('takes the box off right after it', () => {
    expect(backspace('a\n- [ ] |milk')).toBe('a\n|milk');
    expect(backspace('  - [x] |')).toBe('  |');
  });

  it('is a plain Backspace anywhere else', () => {
    expect(backspace('- [ ] m|ilk')).toBeNull();
    expect(backspace('- |milk')).toBeNull();
  });

  it('is spotted in a whole-value change', () => {
    expect(show(assistChange('a\n- [ ] ', 'a\n- [ ]', 8))).toBe('a\n|');
  });
});

describe('outsideBox', () => {
  const text = 'a\n- [ ] b';

  it('puts a caret that lands in a box after it', () => {
    expect(outsideBox(text, 0, 2)).toBe(8);
    expect(outsideBox(text, 9, 5)).toBe(8);
  });

  it('steps back out to the end of the line above', () => {
    expect(outsideBox(text, 8, 7)).toBe(1);
    expect(outsideBox('- [ ] b', 6, 5)).toBe(6);
  });

  it('leaves any other caret', () => {
    expect(outsideBox(text, 0, 1)).toBe(1);
    expect(outsideBox(text, 8, 9)).toBe(9);
  });
});

describe('taskLines', () => {
  it('goes down to the last task', () => {
    expect(taskLines('a\n  - [x] b\nc')).toEqual([
      { line: 'a', task: null },
      {
        line: '  - [x] b',
        task: { indent: '  ', marker: '- [x]', checked: true, label: 'b' },
      },
    ]);
    expect(taskLines('a\n- b')).toEqual([]);
  });

  it('knows where the writing starts', () => {
    expect(textStart('- [ ] b')).toBe(6);
    expect(textStart('b')).toBe(0);
  });
});

describe('boxes in a field', () => {
  const note = 'a\n- [ ] b\n  * [X] c\n- [ ]\n- d';

  it('leaves them blank, each as long as what it stands for', () => {
    const shown = showBoxes(note);
    expect(shown).toHaveLength(note.length);
    expect(shown).toMatch(/^a\n\s{6}b\n\s{8}c\n- \[ \]\n- d$/);
    expect(showBoxes(shown)).toBe(shown);
  });

  it('makes a ticked one of the same spaces', () => {
    const sorted = (text: string) => [...showBoxes(text)].sort().join('');
    expect(sorted('- [x] b')).toBe(sorted('- [ ] b'));
    expect(showBoxes('- [x] b')).not.toBe(showBoxes('- [ ] b'));
  });

  it('keeps every box as it was through typing', () => {
    const shown = showBoxes(note);
    for (let i = 0; i <= note.length; i += 1)
      expect(readBoxes(note, `${shown.slice(0, i)}q${shown.slice(i)}`)).toBe(
        `${note.slice(0, i)}q${note.slice(i)}`
      );
  });

  it('reads ticking, and boxes that come in or go', () => {
    const open = '- [ ] b\n- [ ] c';
    const ticked = '- [ ] b\n- [x] c';
    expect(readBoxes(open, showBoxes(ticked))).toBe(ticked);
    expect(readBoxes(ticked, showBoxes(open))).toBe(open);
    expect(readBoxes('', showBoxes(ticked))).toBe(ticked);
    expect(readBoxes(ticked, '')).toBe('');
    expect(readBoxes('a', '- [ ] a')).toBe('- [ ] a');
  });
});
