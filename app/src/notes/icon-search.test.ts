import { searchIcons } from './icon-search';

describe('searchIcons', () => {
  it('has them all until you type', () => {
    expect(searchIcons('')).toHaveLength(90);
    expect(searchIcons('  ')).toHaveLength(90);
  });

  it('finds one by its name first, then by what it is for', () => {
    expect(searchIcons('Ca')[0]).toBe('cart');
    expect(searchIcons('cat')[0]).toBe('cat');
    expect(searchIcons('money')).toEqual(['wallet', 'cash']);
    expect(searchIcons('3d')).toEqual(['printer']);
  });

  it('narrows with every word', () => {
    expect(searchIcons('pet pup')).toEqual(['dog']);
    expect(searchIcons('zzz')).toEqual([]);
  });
});
