import { aboutFile, fileFields, safeName } from './files';

import type { FileItem } from './types';

const about = (name: string, size: number) =>
  aboutFile(fileFields('hash', name, undefined, size) as FileItem);

describe('files', () => {
  it('says what a file is and how big', () => {
    expect(about('report.final.pdf', 2_345_678)).toBe('PDF · 2.3 MB');
    expect(about('notes.txt', 999)).toBe('TXT · 999 B');
    expect(about('data.csv', 999_600)).toBe('CSV · 1.0 MB');
  });

  it('leaves the type out when the name does not say', () => {
    expect(about('Makefile', 12_000)).toBe('12 KB');
    expect(about('.gitignore', 10)).toBe('10 B');
  });

  it('makes a name safe to save under, keeping its ending', () => {
    expect(safeName('a/b:c?.pdf')).toBe('a_b_c_.pdf');
    const long = safeName(`${'x'.repeat(300)}.pdf`);
    expect(long.length).toBe(100);
    expect(long.endsWith('.pdf')).toBe(true);
  });
});
