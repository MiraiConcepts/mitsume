/** Before the stored name of an icon that is one of more-icons.ts. */
const MORE = 'ph:';

export const moreName = (name: string): string => MORE + name;

/** Its name there, or null for one of the app's own. */
export const nameInMore = (stored: string): string | null =>
  stored.startsWith(MORE) ? stored.slice(MORE.length) : null;

/** What to call a leaf, by its icon. */
export const iconLabel = (stored: string): string =>
  (nameInMore(stored) ?? stored).replace(/-/g, ' ');
