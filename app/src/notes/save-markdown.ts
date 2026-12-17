import { File } from 'expo-file-system';
import { ResultCode, startActivityAsync } from 'expo-intent-launcher';

import { fileName } from './export-name';

/**
 * Asks where to save the notes, in Android's own screen for that, and writes
 * them there. Resolves to false if you leave it.
 */
export async function saveMarkdown(text: string): Promise<boolean> {
  const { resultCode, data } = await startActivityAsync(
    'android.intent.action.CREATE_DOCUMENT',
    {
      category: 'android.intent.category.OPENABLE',
      type: 'text/markdown',
      extra: { 'android.intent.extra.TITLE': fileName() },
    }
  );
  if (resultCode !== ResultCode.Success || !data) return false;
  new File(data).write(text);
  return true;
}
