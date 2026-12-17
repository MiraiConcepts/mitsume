import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'settings.json');

export const loadSaved = (): string | null => {
  try {
    return file().exists ? file().textSync() : null;
  } catch {
    return null;
  }
};

export const saveText = (text: string): void => file().write(text);
