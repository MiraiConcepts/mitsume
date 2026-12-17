import { savedName } from './photo-name';

import type { ImageItem } from './types';

const photo = (originalMime: string, name?: string) =>
  ({ originalMime, originalHash: 'abcdef0123456789', name }) as ImageItem;

describe('savedName', () => {
  it('gives a photo a name with the ending of its kind', () => {
    expect(savedName(photo('image/jpeg'))).toBe('photo-abcdef01.jpg');
    expect(savedName(photo('image/gif'))).toBe('photo-abcdef01.gif');
    expect(savedName(photo('image/heic'))).toBe('photo-abcdef01.heic');
    expect(savedName(photo('application/octet-stream'))).toBe('photo-abcdef01');
  });

  it('keeps the name of a file', () => {
    expect(savedName(photo('application/pdf', 'a/b.pdf'))).toBe('a_b.pdf');
  });
});
