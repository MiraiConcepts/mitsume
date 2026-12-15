import { createRowKeys } from './row-keys';

describe('createRowKeys', () => {
  it('gives the empty field to the first note typed in it', () => {
    const rows = createRowKeys();
    const key = rows.tailKey(undefined);
    expect(rows.read(key, 'f')).toEqual({ id: null, text: 'f' });
    rows.becomes('a');
    expect(rows.keyOf('a')).toBe(key);
    expect(rows.read(key, 'fi')).toEqual({ id: 'a', text: 'fi' });
    expect(rows.tailKey('a')).not.toBe(key);
  });

  it('goes on after a break in the same field', () => {
    const rows = createRowKeys();
    rows.handOver('a', 'b', ['one', 'one\n---']);
    expect(rows.keyOf('b')).toBe('a');
    expect(rows.keyOf('a')).not.toBe('a');
    expect(rows.read(rows.keyOf('a'), 'one!')).toEqual({
      id: 'a',
      text: 'one!',
    });
    // Typed before the field was cleared.
    expect(rows.read('a', 'one\n---t')).toEqual({ id: 'b', text: 't' });
    // And once it has been.
    expect(rows.read('a', 'tw')).toEqual({ id: 'b', text: 'tw' });
    expect(rows.read('a', 'one')).toEqual({ id: 'b', text: 'one' });
  });
});
