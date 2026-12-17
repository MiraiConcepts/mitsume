/** What an export is called: the day's, by the clock on the wall. */
export const fileName = (): string => {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `mitsume-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.md`;
};
