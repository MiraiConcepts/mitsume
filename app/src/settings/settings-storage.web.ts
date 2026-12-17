const KEY = 'mitsume-settings';

export const loadSaved = (): string | null => {
  try {
    // Also runs during the static export, where there is none.
    return typeof localStorage === 'undefined'
      ? null
      : localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const saveText = (text: string): void => localStorage.setItem(KEY, text);
