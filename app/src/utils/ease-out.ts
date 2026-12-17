/**
 * Fast first, then gently to a stop: Reanimated's `Easing.out(Easing.cubic)`,
 * but never from before the start. An animation's first frame can be a moment
 * earlier than its beginning, and that easing then takes it the wrong way: a
 * zoom in began by going out.
 */
export const easeOut = (progress: number): number => {
  'worklet';
  const left = 1 - Math.max(0, progress);
  return 1 - left * left * left;
};
