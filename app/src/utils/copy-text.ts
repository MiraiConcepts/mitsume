import { setStringAsync } from 'expo-clipboard';

export const copyText = async (text: string): Promise<void> => {
  await setStringAsync(text);
};
