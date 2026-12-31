/** One rail slot, a button and the gap below it, and the button by itself. */
export const RAIL_BUTTON = 40;
export const RAIL_GAP = 8;
export const RAIL_STEP = RAIL_BUTTON + RAIL_GAP;
/** What the line under the pinned leaves takes up: itself and its gap. */
const LINE = RAIL_GAP + 1;

/**
 * Where a leaf dragged `dy` down the rail goes: its place among all of them
 * once it is there, and whether it is a pinned one then. That goes by which
 * side of the line its middle is on; with no pinned ones there is no line.
 */
export function dropAt(
  leaves: readonly { pinned: boolean }[],
  from: number,
  dy: number
): { index: number; pinned: boolean } {
  const heads = leaves.filter((leaf) => leaf.pinned).length;
  const was = leaves[from].pinned;
  const topOf = (i: number) =>
    i * RAIL_STEP + (heads > 0 && i >= heads ? LINE : 0);
  const top = topOf(from) + dy;
  const middle = top + RAIL_BUTTON / 2;
  const pinned = heads > 0 && middle < heads * RAIL_STEP;
  if (pinned === was) {
    const [first, last] = was ? [0, heads - 1] : [heads, leaves.length - 1];
    const index = from + Math.round(dy / RAIL_STEP);
    return { index: Math.max(first, Math.min(last, index)), pinned };
  }
  // Among the others: after each whose middle it is past.
  const [start, end] = pinned ? [0, heads] : [heads, leaves.length];
  let passed = 0;
  for (let i = start; i < end; i += 1)
    if (topOf(i) + RAIL_BUTTON / 2 < middle) passed += 1;
  return { index: (pinned ? 0 : heads - 1) + passed, pinned };
}
