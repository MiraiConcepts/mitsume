import {
  CLOSEST,
  WHOLE,
  fitPhoto,
  keepOnScreen,
  swipeTo,
  zoomPhotoAt,
} from './photo-zoom';

const screen = { w: 400, h: 800 };
const wide = fitPhoto({ w: 2000, h: 1000 }, screen);

describe('photo zoom', () => {
  it('fits all of a photo', () => {
    expect(wide).toEqual({ w: 400, h: 200 });
    expect(fitPhoto({ w: 100, h: 400 }, screen)).toEqual({ w: 200, h: 800 });
  });

  it('keeps what is under the fingers there', () => {
    const at = { x: 300, y: 400 };
    const near = zoomPhotoAt(WHOLE, 2, at, wide, screen);
    // 100 right of the middle: twice as far from it, so the photo moves back.
    expect(near).toEqual({ scale: 2, x: -100, y: 0 });
    expect(zoomPhotoAt(near, 0.1, at, wide, screen)).toEqual(WHOLE);
    expect(zoomPhotoAt(WHOLE, 99, at, wide, screen).scale).toBe(CLOSEST);
  });

  it('never shows past an edge', () => {
    const far = { scale: 3, x: 9999, y: -9999 };
    expect(keepOnScreen(far, wide, screen)).toEqual({ scale: 3, x: 400, y: 0 });
  });

  it('swipes one at a time, and only when meant', () => {
    expect(swipeTo(1, 5, -150, 0, 400)).toBe(2);
    expect(swipeTo(1, 5, 150, 0, 400)).toBe(0);
    expect(swipeTo(1, 5, -40, 0, 400)).toBe(1);
    expect(swipeTo(1, 5, -40, -900, 400)).toBe(2);
    expect(swipeTo(1, 5, -150, 900, 400)).toBe(1);
    expect(swipeTo(4, 5, -300, 0, 400)).toBe(4);
  });
});
