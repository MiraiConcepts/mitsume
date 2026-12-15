import type { Size } from './canvas-math';

/**
 * Photos laid out in columns of one width, each going to the shortest column
 * so far: the ones first in order are at the top, left to right.
 */
export const masonry = <T>(
  photos: readonly T[],
  columns: number,
  sizeOf: (photo: T) => Size
): T[][] => {
  const layout = Array.from({ length: columns }, () => [] as T[]);
  const heights = layout.map(() => 0);
  for (const photo of photos) {
    const column = heights.indexOf(Math.min(...heights));
    const { w, h } = sizeOf(photo);
    layout[column].push(photo);
    heights[column] += h / w;
  }
  return layout;
};
