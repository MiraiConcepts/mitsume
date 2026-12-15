import { masonry } from './masonry';

const size = (h: number) => ({ w: 100, h });

describe('masonry', () => {
  it('fills the first row in order, then the shortest column', () => {
    const layout = masonry([300, 100, 200, 50, 50], 3, size);
    expect(layout).toEqual([[300], [100, 50, 50], [200]]);
  });

  it('keeps its columns when there are too few photos to fill them', () => {
    expect(masonry([100], 3, size)).toEqual([[100], [], []]);
  });
});
