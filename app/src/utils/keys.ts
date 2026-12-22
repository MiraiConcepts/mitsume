/**
 * Whether a key belongs to a word still being composed (Japanese, Chinese,
 * accents): Esc, Enter and the arrows are then the input method's own.
 * Safari says so only by the key's old number.
 */
export const isComposing = (e: unknown): boolean => {
  const key = e as Partial<KeyboardEvent>;
  return key.isComposing === true || key.keyCode === 229;
};

/**
 * The letter of a shortcut, by the Latin one on the key where the keyboard
 * writes others (Cyrillic, Greek, Hebrew). Any other key is as it is, in
 * lower case.
 */
export const letterOf = (e: { key: string; code?: string }): string => {
  const { key, code = '' } = e;
  const other = key.length === 1 && key > '\u007F' && /^Key[A-Z]$/.test(code);
  return (other ? code[3] : key).toLowerCase();
};

/** A menu, the search or the like is open (web), and has all keys. */
export const modalOpen = (): boolean =>
  document.querySelector('[aria-modal="true"]') !== null;
