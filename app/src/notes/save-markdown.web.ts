import { fileName } from './export-name';

/** Downloads the notes as a file. */
export async function saveMarkdown(text: string): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName();
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
