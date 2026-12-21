import { findIn, wordsOf } from './search';

describe('wordsOf', () => {
  it('splits, lowers and drops repeats', () => {
    expect(wordsOf('  Rice  cooker rice ')).toEqual(['rice', 'cooker']);
    expect(wordsOf('   ')).toEqual([]);
  });
});

describe('findIn', () => {
  it('finds a word in any case, with where it is', () => {
    expect(findIn('Brown Rice, 2 kg', ['rice'])).toEqual([
      { line: 'Brown Rice, 2 kg', spans: [[6, 10]] },
    ]);
  });

  it('wants every word, in any order, on any line', () => {
    const text = 'buy rice\nand a cooker\nnothing here';
    expect(findIn(text, ['cooker', 'rice']).map((f) => f.line)).toEqual([
      'buy rice',
      'and a cooker',
    ]);
    expect(findIn(text, ['rice', 'bread'])).toEqual([]);
  });

  it('finds nothing with no words', () => {
    expect(findIn('rice', [])).toEqual([]);
  });

  it('joins words that overlap into one span', () => {
    expect(findIn('ricecooker', ['rice', 'cecook'])[0].spans).toEqual([[0, 8]]);
  });

  it('lists no more than three lines of a note', () => {
    expect(findIn('a1\na2\na3\na4', ['a'])).toHaveLength(3);
  });

  it('cuts a long line so the word is seen', () => {
    const text = `${'word '.repeat(20)}needle after`;
    const [{ line, spans }] = findIn(text, ['needle']);
    expect(line.startsWith('…')).toBe(true);
    expect(line.slice(spans[0][0], spans[0][1])).toBe('needle');
  });

  it('trims the line it shows', () => {
    expect(findIn('   - rice', ['rice'])).toEqual([
      { line: '- rice', spans: [[2, 6]] },
    ]);
  });
});
