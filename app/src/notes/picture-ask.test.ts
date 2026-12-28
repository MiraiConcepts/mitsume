import { askAt, askEntered, askOf, withoutAsk } from './picture-ask';

describe('asking for pictures', () => {
  it('is a line with only a slash and words', () => {
    expect(askOf('/crocs')).toBe('crocs');
    expect(askOf('/red crocs ')).toBe('red crocs');
    for (const line of ['crocs', 'and/or', '/', '/ crocs', '/usr/bin', '//x'])
      expect(askOf(line)).toBeNull();
  });

  it('counts only with the caret at the end of the line', () => {
    expect(askAt('a\n/crocs\nb', 8)).toBe('crocs');
    expect(askAt('a\n/crocs\nb', 5)).toBeNull();
    expect(askAt('a\n/crocs\nb', 10)).toBeNull();
    expect(askAt('', 0)).toBeNull();
  });

  it('is found once Enter is in the text', () => {
    expect(askEntered('/crocs\n', 6)).toBe('crocs');
    expect(askEntered('/crocs\n\nb', 7)).toBe('crocs');
    expect(askEntered('a\n', 1)).toBeNull();
  });

  it('goes when a picture takes its place', () => {
    expect(withoutAsk('/crocs', 'crocs')).toEqual({ text: '', at: 0 });
    expect(withoutAsk('/crocs\n', 'crocs')).toEqual({ text: '', at: 0 });
    expect(withoutAsk('a\n/crocs\nb', 'crocs')).toEqual({
      text: 'a\nb',
      at: 2,
    });
    expect(withoutAsk('a\n/crocs', 'crocs')).toEqual({ text: 'a', at: 1 });
    expect(withoutAsk('a', 'crocs')).toBeNull();
  });
});
