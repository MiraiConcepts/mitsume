import {
  DISPLAY_MAX_BYTES,
  DISPLAY_MAX_EDGE,
  isAnimated,
  renditionPlan,
} from './ingest-plan';

describe('renditionPlan', () => {
  it('passes small images through untouched', () => {
    expect(renditionPlan(800, 600, 'image/png', 100_000, false)).toEqual({
      reencode: false,
    });
  });

  it('re-encodes oversized dimensions, capped to the max edge', () => {
    const plan = renditionPlan(4096, 2048, 'image/png', 100_000, false);
    expect(plan).toEqual({ reencode: true, w: DISPLAY_MAX_EDGE, h: 1024 });
  });

  it('re-encodes heavy files even when dimensions fit', () => {
    const plan = renditionPlan(
      1000,
      1000,
      'image/png',
      DISPLAY_MAX_BYTES + 1,
      false
    );
    // dimensions already fit → scale 1, but bytes force a WebP re-encode
    expect(plan).toEqual({ reencode: true, w: 1000, h: 1000 });
  });

  it('re-encodes what browsers cannot show, however small', () => {
    expect(renditionPlan(800, 600, 'image/heic', 100_000, false)).toEqual({
      reencode: true,
      w: 800,
      h: 600,
    });
  });

  it('never re-encodes what moves (it would flatten)', () => {
    expect(renditionPlan(5000, 5000, 'image/gif', 10_000_000, true)).toEqual({
      reencode: false,
    });
  });

  it('preserves aspect ratio and never emits zero dimensions', () => {
    const plan = renditionPlan(10_000, 3, 'image/png', 100_000, false);
    if (!plan.reencode) throw new Error('expected re-encode');
    expect(plan.w).toBe(DISPLAY_MAX_EDGE);
    expect(plan.h).toBeGreaterThanOrEqual(1);
  });
});

describe('isAnimated', () => {
  const bytes = (...parts: (string | number[])[]) =>
    Uint8Array.from(
      parts.flatMap((part) =>
        typeof part === 'string'
          ? [...part].map((letter) => letter.charCodeAt(0))
          : part
      )
    );
  const size = [0, 0, 0, 0];
  const png = [0x89, ...bytes('PNG'), 13, 10, 26, 10];

  it('knows a GIF, and a WebP by its flag', () => {
    expect(isAnimated(bytes('GIF89a'))).toBe(true);
    const webp = (flags: number) =>
      bytes('RIFF', size, 'WEBPVP8X', [10, 0, 0, 0], [flags, 0, 0, 0]);
    expect(isAnimated(webp(2))).toBe(true);
    expect(isAnimated(webp(16))).toBe(false);
    expect(isAnimated(bytes('RIFF', size, 'WEBPVP8 ', size))).toBe(false);
  });

  it('knows a PNG by the chunk before its image', () => {
    const chunk = (name: string) => bytes(size, name, size);
    const of = (...names: string[]) =>
      bytes(png, ...names.map((name) => [...chunk(name)]));
    expect(isAnimated(of('gAMA', 'acTL', 'IDAT'))).toBe(true);
    expect(isAnimated(of('gAMA', 'IDAT', 'acTL'))).toBe(false);
  });

  it('is false for the rest, and for next to nothing', () => {
    expect(isAnimated(bytes([0xff, 0xd8, 0xff]))).toBe(false);
    expect(isAnimated(bytes(png))).toBe(false);
    expect(isAnimated(new Uint8Array())).toBe(false);
  });
});
