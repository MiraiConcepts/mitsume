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

  it('finds more of them only once you type, after its own', () => {
    const more = {
      'cat-tree': ['<path/>', 'climb'],
      castle: ['<path/>', 'cat fort'],
    } as Parameters<typeof searchIcons>[1];
    expect(searchIcons('', more)).toHaveLength(90);
    const found = searchIcons('cat', more);
    expect(found[0]).toBe('cat');
    expect(found.slice(-2)).toEqual(['ph:cat-tree', 'ph:castle']);
    expect(searchIcons('fort', more)).toEqual(['ph:castle']);
  });

  it('finds what is nearest to everyday words', () => {
    const more = require('../../assets/more-icons.json');
    for (const [word, name] of [
      ['girl', 'ph:gender-female'],
      ['family', 'ph:users-three'],
      ['burger', 'ph:hamburger'],
      ['wedding', 'heart'],
    ])
      expect(searchIcons(word, more)).toContain(name);
  });

  it('has names and drawings for all of them', () => {
    const more = require('../../assets/more-icons.json');
    const names = Object.keys(more);
    expect(names.length).toBeGreaterThan(700);
    for (const name of names) {
      expect(more[name][0]).toMatch(/^<(g|path) /);
      expect(searchIcons(name.replace(/-/g, ' '), more)).toContain(
        `ph:${name}`
      );
    }
  });
});
