import { easeOut } from './ease-out';

describe('easeOut', () => {
  it('goes from 0 to 1, slower and slower', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(0.5)).toBeCloseTo(0.875);
    expect(easeOut(1)).toBe(1);
  });

  it('stays at the start before it', () => {
    expect(easeOut(-0.05)).toBe(0);
  });
});
